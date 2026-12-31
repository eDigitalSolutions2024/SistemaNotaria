// Backend/routes/expedienteDigital.js
// Expediente digital. La RAÍZ es el Cliente (turno): todos sus trámites
// (Escrituras y Protocolitos) y las personas (ClienteGeneral) cuelgan de él.
// Cada documento guarda clienteId + (opcional) trámite + (opcional) persona,
// de modo que lo escaneado desde el módulo de Expedientes aparece en el modal
// de Estatus de la Escritura y viceversa. Se monta con `auth` en
// /api/expediente-digital.
//
//   Por cliente (módulo Expedientes):
//     GET  /clientes?q=                      buscador (solo clientes con trámite)
//     GET  /cliente/:clienteId               expediente completo
//     POST /cliente/:clienteId               sube un lote
//     GET  /cliente/:clienteId/archivo/:id   ver/descargar
//     POST /cliente/:clienteId/archivo/:id/anular
//   Por trámite (modal de Estatus; ?tipo=Protocolito, por defecto Escritura):
//     GET  /:control · POST /:control · GET /:control/archivo/:id · POST /:control/archivo/:id/anular
const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const multer = require('multer');
const Compareciente = require('../models/Compareciente');
const Presupuesto = require('../models/Presupuesto');

const Escritura = require('../models/Escritura');
const Protocolito = require('../models/Protocolito');
const Cliente = require('../models/Cliente');
const Abogado = require('../models/Abogado');
const { equipoDe } = require('../utils/equipo');
const ClienteGeneral = require('../models/ClienteGeneral');
const ExpedienteDocumento = require('../models/ExpedienteDocumento');
const comparecientes = require('../utils/compareciente');
const Beneficiario = require('../models/Beneficiario');
const { pendientesRiesgo, gradoDe } = require('../utils/riesgoCliente');
const { registrar } = require('../utils/bitacora');
const { camposFaltantes, checklistDocumentos, pendientesBC, requiereBC, documentosBC, nombreBC, esMoral } = require('../utils/expedienteIdentificacion');
const { reglaBasica, esContratoPrivado } = require('../utils/documentosTramite');
const { revisionPendiente } = require('../utils/historialExpediente');
const { puedeEditarExpediente } = require('../utils/accesoExpediente');
const { movimientosDeCliente } = require('../utils/movimientosExpediente');
const AlertaCliente = require('../models/AlertaCliente');
const { norm: normLista, cargarPersonas } = require('../utils/consolidado');
const { ACTIVIDADES_PLD } = require('../pld/umbrales');

const DIR = path.join(__dirname, '..', 'ExpedientesDigitales');
const MAX_BYTES = 30 * 1024 * 1024; // 30 MB por archivo
const MAX_ARCHIVOS = 20;            // por lote

const CATEGORIAS = [
  'Escrituras (antecedente)', 'Identificación', 'Foto del cliente', 'CURP', 'Acta de nacimiento',
  'Acta de matrimonio', 'Acta de defunción', 'Const. Sit. Fiscal', 'Contrato de fideicomiso', 'Documento migratorio', 'Plano y avalúo', 'Zonificación',
  'Predial', 'Agua', 'Luz', 'Poder', 'Constancias judiciales', 'Subdivisión',
  'Oficial', 'Comprobante de domicilio', 'Acta constitutiva',
  'Constancia Beneficiario Controlador', 'Soporte Beneficiario Controlador',
  'Cuestionario de identificación', 'Consulta en listas', 'Verificación Secretaría de Economía', 'Documentos de familiares o vinculados', 'Otros',
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: MAX_ARCHIVOS },
});

/* ───────────────────────────── utilidades ───────────────────────────── */

// Tipo real por firma de bytes (no se confía en nombre ni mimetype del cliente).
function detectarTipo(buf) {
  if (!buf || buf.length < 12) return null;
  const h4 = buf.slice(0, 4).toString('ascii');
  if (h4 === '%PDF') return { mime: 'application/pdf', ext: 'pdf' };
  if (buf[0] === 0x89 && h4.slice(1) === 'PNG') return { mime: 'image/png', ext: 'png' };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (h4 === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  if ((buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
      (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)) {
    return { mime: 'image/tiff', ext: 'tiff' };
  }
  return null;
}

// Usuario REAL (el del token). Sirve para atribuir quién subió/anuló.
function getUserReal(req) {
  const u = req.user || {};
  return {
    id: u.id != null ? Number(u.id) : null,
    nombre: u.nombre || '',
    role: String(u.role || u.rol || '').toUpperCase(),
  };
}

// Usuario EFECTIVO para los permisos: el real, o (solo si el token es ADMIN y
// manda ?verComo=<id>) el usuario que el administrador quiere ver.
function getUser(req) {
  if (req.actor) return req.actor;
  const u = req.user || {};
  return {
    id: u.id != null ? Number(u.id) : null,
    nombre: u.nombre || '',
    role: String(u.role || u.rol || '').toUpperCase(),
  };
}

const DIAC = new RegExp('[̀-ͯ]', 'g');
const norm = (s) => String(s || '').normalize('NFD').replace(DIAC, '').toLowerCase().trim();
const escapeRegex = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const numOrNull = (v) => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const nombreRegex = (nombre) => new RegExp(`^${escapeRegex(String(nombre).trim())}$`, 'i');

// Solo el administrador ve todos los expedientes; cada abogado/asistente, solo lo suyo.
const veTodo = (user) => user.role === 'ADMIN';

// Abogado/asistente: coincidencia por nombre con el abogado del trámite
// (mismo criterio que Escrituras, Protocolito y Custodia).
// "Propio" incluye al equipo (abogado ⇄ sus asistentes).
const miembros = (user) => (user.equipo && user.equipo.length ? user.equipo : [{ id: user.id, nombre: user.nombre }]);
function esPropio(user, abogadoTramite) {
  if (!['ABOGADO', 'ASISTENTE'].includes(user.role)) return false;
  const t = norm(abogadoTramite);
  return miembros(user).some((m) => { const u = norm(m.nombre); return !!u && t.includes(u); });
}
const esMiCliente = (user, c) => miembros(user).some((m) => m.id != null && (c.abogado_asignado === m.id || c.abogado_preferido === m.id));

// Los documentos anteriores a esta versión no tienen tramiteTipo → Escritura.
const filtroTipo = (tipo) => (tipo === 'Protocolito' ? { tramiteTipo: 'Protocolito' } : { tramiteTipo: { $ne: 'Protocolito' } });

// Si hay UN solo cliente con ese nombre, lo devolvemos (los trámites viejos de
// Protocolito solo guardaron el nombre). Con homónimos no se adivina.
async function clientePorNombreUnico(nombre) {
  if (!nombre || nombre === '—') return null;
  const hits = await Cliente.find({ nombre: nombreRegex(nombre) }).select('_id').limit(2).lean();
  return hits.length === 1 ? hits[0]._id : null;
}

const dto = (d) => ({
  id: d._id,
  clienteId: d.clienteId ?? null,
  tramiteTipo: d.control == null ? null : (d.tramiteTipo || 'Escritura'),
  control: d.control ?? null,
  general: d.control == null,
  personaId: d.personaId || '',
  persona: d.personaNombre || '',
  lote: d.lote,
  loteNota: d.loteNota,
  categoria: d.categoria,
  nombre: d.nombreOriginal,
  mime: d.mime,
  bytes: d.bytes,
  subidoPor: d.subidoPorNombre,
  fecha: d.createdAt,
  anulado: d.anulado,
  anuladoPor: d.anuladoPorNombre,
  anuladoMotivo: d.anuladoMotivo,
  anuladoAt: d.anuladoAt,
});

function agruparLotes(docs) {
  const lotes = new Map();
  for (const d of docs) {
    if (!lotes.has(d.lote)) {
      lotes.set(d.lote, { lote: d.lote, nota: d.loteNota, fecha: d.createdAt, subidoPor: d.subidoPorNombre, documentos: [] });
    }
    lotes.get(d.lote).documentos.push(dto(d));
  }
  return [...lotes.values()];
}

function cobertura(docs) {
  const c = {};
  for (const d of docs) if (!d.anulado) c[d.categoria] = (c[d.categoria] || 0) + 1;
  return c;
}

const rutaDoc = (d) => path.join(DIR, d.carpeta || String(d.control), path.basename(d.archivo));

const subida = (req, res, next) => {
  upload.array('archivos', MAX_ARCHIVOS)(req, res, (err) => {
    if (!err) return next();
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Cada archivo debe pesar máximo 30 MB'
      : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE' ? `Máximo ${MAX_ARCHIVOS} archivos por escaneo`
        : 'No se pudieron procesar los archivos';
    res.status(400).json({ ok: false, msg });
  });
};

const parseJSONArray = (v) => {
  try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
};

/* Valida, escribe a disco e inserta un lote. `destinos[i]` = { tramiteTipo, control, personaId, personaNombre }. */
async function guardarLote(req, res, { clienteId, carpeta, destinos, categorias, entidad, entidadId, etiqueta }) {
  const escritos = [];
  try {
    const user = getUserReal(req);
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ ok: false, msg: 'Selecciona al menos un archivo' });
    const nota = String(req.body?.nota || '').trim().slice(0, 300);

    const validos = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const tipo = detectarTipo(f.buffer);
      if (!tipo) {
        return res.status(400).json({ ok: false, msg: `"${f.originalname}" no es un PDF o imagen válida (PDF, JPG, PNG, WEBP, TIFF)` });
      }
      validos.push({ f, tipo, cat: CATEGORIAS.includes(categorias[i]) ? categorias[i] : 'Otros', dest: destinos[i] || destinos[0] || {} });
    }

    fs.mkdirSync(path.join(DIR, carpeta), { recursive: true });
    const lote = crypto.randomUUID();
    const docs = [];
    for (const { f, tipo, cat, dest } of validos) {
      const archivo = `${crypto.randomUUID()}.${tipo.ext}`;
      const ruta = path.join(DIR, carpeta, archivo);
      fs.writeFileSync(ruta, f.buffer);
      escritos.push(ruta);
      // multer entrega originalname en latin1; lo recuperamos a UTF-8
      const nombre = Buffer.from(f.originalname, 'latin1').toString('utf8').slice(0, 200);
      docs.push({
        clienteId, carpeta,
        tramiteTipo: dest.tramiteTipo || 'Escritura',
        control: dest.control ?? null,
        personaId: dest.personaId || '', personaNombre: dest.personaNombre || '',
        lote, loteNota: nota, categoria: cat,
        nombreOriginal: nombre, archivo, mime: tipo.mime, bytes: f.size,
        sha256: crypto.createHash('sha256').update(f.buffer).digest('hex'),
        subidoPorId: user.id, subidoPorNombre: user.nombre,
      });
    }
    const creados = await ExpedienteDocumento.insertMany(docs);

    await registrar(req, {
      accion: 'DIGITALIZAR_EXPEDIENTE',
      entidad, entidadId,
      detalle: `${etiqueta}: ${creados.length} documento(s) digitalizado(s) — ${creados.map((d) => d.nombreOriginal).join(', ').slice(0, 300)}`,
    });
    return res.status(201).json({ ok: true, lote, subidos: creados.length });
  } catch (e) {
    escritos.forEach((r) => { try { fs.unlinkSync(r); } catch { /* noop */ } });
    return res.status(500).json({ ok: false, msg: 'Error guardando documentos', detalle: e.message });
  }
}

function enviarArchivo(req, res, d) {
  const ruta = rutaDoc(d);
  if (!fs.existsSync(ruta)) return res.status(410).json({ ok: false, msg: 'El archivo ya no está en el servidor' });
  res.setHeader('Content-Type', d.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const disp = req.query.descargar === '1' ? 'attachment' : 'inline';
  res.setHeader('Content-Disposition', `${disp}; filename*=UTF-8''${encodeURIComponent(d.nombreOriginal)}`);
  return fs.createReadStream(ruta).pipe(res);
}

/* ───────────────────────── acceso y "ver como" ───────────────────────── */

// Recepción y demás roles no tienen acceso a expedientes digitales.
router.use(async (req, res, next) => {
  try {
    const real = getUserReal(req);
    if (!['ADMIN', 'ABOGADO', 'ASISTENTE'].includes(real.role)) {
      return res.status(403).json({ ok: false, msg: 'Tu rol no tiene acceso a los expedientes digitales' });
    }
    const verComo = numOrNull(req.query.verComo);
    // Solo el ADMIN real puede ver como otro usuario; cualquier otro lo ignora.
    let actor = { ...real };
    if (real.role === 'ADMIN' && verComo != null) {
      const a = await Abogado.findById(verComo).select('nombre role').lean();
      if (!a) return res.status(404).json({ ok: false, msg: 'Usuario no encontrado' });
      actor = { id: Number(a._id), nombre: a.nombre || '', role: String(a.role || '').toUpperCase(), simulado: true };
    }
    // Equipo: el abogado jefe y todos sus asistentes se ven entre sí.
    if (['ABOGADO', 'ASISTENTE'].includes(actor.role) && actor.id != null) {
      const eq = await equipoDe(actor.id);
      actor.equipo = eq.miembros.length ? eq.miembros : [{ id: actor.id, nombre: actor.nombre }];
    }
    req.actor = actor;
    next();
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Error validando acceso', detalle: e.message });
  }
});

/* GET /usuarios — solo ADMIN: abogados/asistentes para la vista "ver como" */
router.get('/usuarios', async (req, res) => {
  if (getUserReal(req).role !== 'ADMIN') return res.status(403).json({ ok: false, msg: 'Solo el administrador' });
  const us = await Abogado.find({ role: { $in: ['ABOGADO', 'ASISTENTE'] } }).select('nombre role').sort({ nombre: 1 }).lean();
  res.json({ ok: true, usuarios: us.map((u) => ({ id: u._id, nombre: u.nombre, role: u.role })) });
});

/* ────────────────────── contexto: CLIENTE (raíz) ────────────────────── */

const esServicioTramite = (c) => norm(c?.servicio) === 'tramite';

async function tramitesDeCliente(cliente) {
  const id = cliente._id;
  const unico = (await Cliente.countDocuments({ nombre: nombreRegex(cliente.nombre) })) === 1;
  const [escrituras, protocolitos] = await Promise.all([
    // Muchas escrituras (importadas/antiguas) guardaron el NOMBRE en vez del número de cliente.
    Escritura.find({ $or: [{ clienteId: id }, { cliente: String(id) }, ...(unico ? [{ cliente: nombreRegex(cliente.nombre) }] : [])] })
      .select('numeroControl tipoTramite fecha abogado').sort({ numeroControl: -1 }).lean(),
    Protocolito.find({
      $or: [{ clienteId: id }, ...(unico ? [{ clienteId: null, cliente: nombreRegex(cliente.nombre) }] : [])],
    }).select('numeroTramite tipoTramite fecha abogado').sort({ numeroTramite: -1 }).lean(),
  ]);
  return [
    ...escrituras.map((e) => ({ tipo: 'Escritura', control: e.numeroControl, tramite: e.tipoTramite, fecha: e.fecha, abogado: e.abogado })),
    ...protocolitos.map((p) => ({ tipo: 'Protocolito', control: p.numeroTramite, tramite: p.tipoTramite, fecha: p.fecha, abogado: p.abogado })),
  ];
}

// Sincroniza documentos viejos (sin clienteId) con el cliente dueño del trámite.
async function rellenarClienteId(clienteId, tramites) {
  for (const tipo of ['Escritura', 'Protocolito']) {
    const controles = tramites.filter((t) => t.tipo === tipo).map((t) => t.control);
    if (!controles.length) continue;
    // El trámite también queda anclado al cliente (por id, o por nombre único) para siempre.
    if (tipo === 'Escritura') await Escritura.updateMany({ numeroControl: { $in: controles }, clienteId: null }, { $set: { clienteId } });
    else await Protocolito.updateMany({ numeroTramite: { $in: controles }, clienteId: null }, { $set: { clienteId } });
    await ExpedienteDocumento.updateMany(
      { clienteId: null, control: { $in: controles }, ...filtroTipo(tipo) },
      { $set: { clienteId } }
    );
  }
}

function puedeVerCliente(user, cliente, tramites) {
  if (veTodo(user)) return true;
  if (!['ABOGADO', 'ASISTENTE'].includes(user.role)) return false;
  if (esMiCliente(user, cliente)) return true;
  return tramites.some((t) => esPropio(user, t.abogado));
}

async function cargarClienteAutorizado(req, res) {
  const clienteId = numOrNull(req.params.clienteId);
  if (clienteId == null) { res.status(400).json({ ok: false, msg: 'Cliente inválido' }); return null; }
  const cliente = await Cliente.findById(clienteId).lean();
  if (!cliente) { res.status(404).json({ ok: false, msg: 'Cliente no encontrado' }); return null; }
  const tramites = await tramitesDeCliente(cliente);
  // Tiene expediente quien viene a Trámite (aunque aún no tome número) o ya tiene escritura/protocolito.
  // Asesoría y Presupuesto no.
  if (!esServicioTramite(cliente) && !tramites.length) {
    res.status(404).json({ ok: false, msg: 'Este cliente no es de Trámite ni tiene escritura/protocolito' });
    return null;
  }
  const user = getUser(req);
  if (!puedeVerCliente(user, cliente, tramites)) {
    res.status(403).json({ ok: false, msg: 'No tienes acceso al expediente de este cliente' });
    return null;
  }
  await rellenarClienteId(clienteId, tramites);
  return { cliente, clienteId, tramites, user };
}

/* GET /clientes?q= — clientes de Trámite (aunque aún no tomen número) o con escritura/protocolito */
router.get('/tipos-acto', (_req, res) => res.json({
  tipos: [...ACTIVIDADES_PLD.map((a) => ({ id: a.id, nombre: a.nombre })), { id: 'OTROS', nombre: 'Otros actos (no vulnerables)' }],
}));

router.get('/clientes', async (req, res) => {
  try {
    const user = getUser(req);
    const q = String(req.query.q || '').trim().slice(0, 80);
    let filtro;
    let idsRecientes = null; // sin búsqueda: trámites recién capturados
    let nombresRecientes = [];
    if (!q) {
      const [es, ps] = await Promise.all([
        Escritura.find().sort({ createdAt: -1 }).limit(80).select('cliente clienteId').lean(),
        Protocolito.find().sort({ createdAt: -1 }).limit(80).select('clienteId cliente').lean(),
      ]);
      const ids = [...new Set([...es.map((e) => e.clienteId ?? numOrNull(e.cliente)), ...ps.map((p) => p.clienteId)].filter((x) => x != null))];
      const nombresRec = [...new Set([...es.map((e) => e.cliente), ...ps.map((p) => p.cliente)].filter((n) => n && n !== '—' && numOrNull(n) == null))];
      filtro = { servicio: /^tr[aá]mite$/i };
      idsRecientes = ids;
      nombresRecientes = nombresRec;
    } else if (/^\d+$/.test(q)) {
      filtro = { _id: Number(q) };
    } else {
      filtro = { nombre: new RegExp(escapeRegex(q), 'i') };
    }
    // Fracc. I, c: también se consulta por tipo de acto y por monto del acto
    const acto = String(req.query.acto || '');
    const desde = Number(req.query.montoDesde) || 0;
    const hasta = Number(req.query.montoHasta) || 0;
    if (acto || desde || hasta) {
      const { personas } = await cargarPersonas();
      const ids = new Set();
      for (const p of personas) {
        for (const a of p.actos) {
          if (a.cancelado) continue;
          if (acto && (acto === 'OTROS' ? a.inciso : a.inciso !== acto)) continue;
          if ((desde || hasta) && (!a.monto || a.monto < desde || (hasta && a.monto > hasta))) continue;
          for (const id of a.clienteId != null ? [a.clienteId] : p.clienteIds) ids.add(Number(id));
        }
      }
      const porActo = { _id: { $in: [...ids] } };
      filtro = q ? { $and: [filtro, porActo] } : porActo;
      idsRecientes = null;
    }
    let candidatos = await Cliente.find(filtro).sort(idsRecientes ? { hora_llegada: -1 } : { _id: -1 }).limit(acto || desde || hasta ? 300 : 60).lean();
    if (idsRecientes) {
      // un cliente antiguo con un trámite nuevo también es reciente: no puede quedar fuera del corte
      const conTramite = await Cliente.find({ $or: [{ _id: { $in: idsRecientes } }, { nombre: { $in: nombresRecientes } }] }).lean();
      candidatos = [...new Map([...conTramite, ...candidatos].map((c) => [c._id, c])).values()];
    }
    candidatos = candidatos.filter((c) => !c.sinExpediente); // solo para tomar número
    if (!candidatos.length) return res.json({ ok: true, clientes: [] });

    const ids = candidatos.map((c) => c._id);
    const nombres = candidatos.map((c) => c.nombre);
    const lower = (s) => String(s || '').trim().toLowerCase();
    const reNombres = new RegExp(`^(${nombres.map((n) => escapeRegex(String(n).trim())).join('|')})$`, 'i');
    // Un nombre solo sirve para ligar trámites si lo tiene UN solo cliente (con homónimos no se adivina).
    const cuentas = await Cliente.aggregate([
      { $group: { _id: { $toLower: '$nombre' }, n: { $sum: 1 } } },
      { $match: { _id: { $in: nombres.map(lower) } } },
    ]);
    const nombreUnico = new Set(cuentas.filter((x) => x.n === 1).map((x) => x._id));
    const [es, ps, docs, generales, solicitantes] = await Promise.all([
      Escritura.find({ $or: [{ clienteId: { $in: ids } }, { cliente: { $in: ids.map(String) } }, { cliente: reNombres }] }).select('numeroControl cliente clienteId abogado createdAt').lean(),
      Protocolito.find({ $or: [{ clienteId: { $in: ids } }, { clienteId: null, cliente: reNombres }] }).select('numeroTramite clienteId cliente abogado createdAt').lean(),
      ExpedienteDocumento.find({ clienteId: { $in: ids }, anulado: false }).select('clienteId personaId categoria anulado createdAt').lean(),
      ClienteGeneral.find({ clienteId: { $in: ids }, dado_de_baja: { $ne: true } }).lean(),
      Compareciente.find({ clienteId: { $in: ids } }).lean(),
    ]);
    const nDocs = new Map();
    for (const d of docs) nDocs.set(d.clienteId, (nDocs.get(d.clienteId) || 0) + 1);
    // mismo cálculo que "datos por completar" de la ficha del cliente
    const datosPorCompletar = (clienteId) => {
      const personas = generales.filter((p) => p.clienteId === clienteId);
      const comp = solicitantes.find((s) => s.clienteId === clienteId) || null;
      const deSolicitante = comparecientes.pendientes(comp, comparecientes.resolver(comp, personas), docs.filter((d) => d.clienteId === clienteId));
      // contrato privado sin generales: no hay nada que completar
      if (!personas.length && esContratoPrivado(candidatos.find((c) => c._id === clienteId)?.motivo)) {
        return { sinGenerales: false, datosFaltantes: 0 };
      }
      return {
        sinGenerales: !personas.length,
        datosFaltantes: deSolicitante.length + personas.reduce((n, p) => n + camposFaltantes(p).length + pendientesBC(p).length + pendientesRiesgo(p).length, 0),
      };
    };

    // coincidencias en listas: se agrupan por CURP, RFC o nombre de la persona
    const clavesDe = (clienteId) => generales.filter((p) => p.clienteId === clienteId).flatMap((p) => [
      p.curp && `CURP:${p.curp.trim().toUpperCase()}`, p.rfc && `RFC:${p.rfc.trim().toUpperCase()}`,
      p.nombre_completo && `NOMBRE:${normLista(p.nombre_completo)}`,
    ].filter(Boolean));
    const enListas = await AlertaCliente.find({
      tipo: 'COINCIDENCIA_LISTA', estado: { $in: ['ABIERTA', 'ATENDIDA'] }, persona: { $in: ids.flatMap(clavesDe) },
    }).select('persona estado').lean();
    const listaDe = (clienteId) => {
      const claves = new Set(clavesDe(clienteId));
      const suyas = enListas.filter((a) => claves.has(a.persona));
      if (suyas.some((a) => a.estado === 'ABIERTA')) return 'REVISAR';
      return suyas.length ? 'CONFIRMADA' : '';
    };

    const clientes = [];
    for (const c of candidatos) {
      const porNombre = nombreUnico.has(lower(c.nombre));
      const misEs = es.filter((e) => e.clienteId === c._id || String(e.cliente) === String(c._id) || (porNombre && lower(e.cliente) === lower(c.nombre)));
      const misPs = ps.filter((p) => p.clienteId === c._id || (p.clienteId == null && porNombre && lower(p.cliente) === lower(c.nombre)));
      if (!esServicioTramite(c) && !misEs.length && !misPs.length) continue;
      if (!veTodo(user)) {
        const mio = esMiCliente(user, c);
        if (!mio && ![...misEs, ...misPs].some((t) => esPropio(user, t.abogado))) continue;
      }
      // lo último que pasó con el cliente: su llegada, un trámite o un documento
      const ultimo = Math.max(0, ...[c.hora_llegada, ...[...misEs, ...misPs, ...docs.filter((d) => d.clienteId === c._id)].map((x) => x.createdAt)]
        .map((f) => (f ? new Date(f).getTime() : 0)));
      clientes.push({
        ultimo,
        id: c._id, nombre: c.nombre, telefono: c.numero_telefono || '', servicio: c.servicio || '',
        numerosEscritura: misEs.map((e) => e.numeroControl).filter(Boolean).sort((a, b) => b - a),
        numerosProtocolito: misPs.map((p) => p.numeroTramite).filter(Boolean).sort((a, b) => b - a),
        escrituras: misEs.length, protocolitos: misPs.length, documentos: nDocs.get(c._id) || 0,
        ...datosPorCompletar(c._id),
        lista: listaDe(c._id),
      });
    }
    clientes.sort((a, b) => b.ultimo - a.ultimo || b.id - a.id);
    res.json({ ok: true, clientes: idsRecientes ? clientes.slice(0, 60) : clientes });
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Error buscando clientes', detalle: e.message });
  }
});

/* GET /cliente/:clienteId — expediente completo del cliente */
router.get('/cliente/:clienteId', async (req, res) => {
  try {
    const ctx = await cargarClienteAutorizado(req, res);
    if (!ctx) return;
    const [docs, personas] = await Promise.all([
      ExpedienteDocumento.find({ clienteId: ctx.clienteId }).sort({ createdAt: -1 }).lean(),
      ClienteGeneral.find({ clienteId: ctx.clienteId, dado_de_baja: { $ne: true } }).lean(),
    ]);
    const tramites = ctx.tramites.map((t) => ({
      ...t,
      docs: docs.filter((d) => !d.anulado && d.control === t.control && (d.tramiteTipo || 'Escritura') === t.tipo).length,
    }));
    const { comp, datos } = await comparecientes.cargar(ctx.clienteId, personas);
    // lo que se le pide depende del trámite; si aún no hay número, del acto anotado en sus generales
    let regla = reglaBasica(tramites.map((t) => t.tramite));
    if (!tramites.length || regla?.sinDefinir) regla = reglaBasica(personas.map((p) => p.tipo_acto)) || regla;
    // sin número ni generales todavía: se toma el trámite anotado al liberarlo
    if (!tramites.length && !personas.length) regla = reglaBasica([ctx.cliente.motivo]);
    const sinRequisitos = !tramites.length && esContratoPrivado(ctx.cliente.motivo);
    const solicitante = sinRequisitos ? null : {
      id: comp?.origen === 'OTRA' ? String(comp._id) : '', // solo el tercero se agrega al selector
      nombre: datos?.nombre_completo || '',
      pendientes: comparecientes.pendientes(comp, datos, docs),
    };
    const beneficiarios = (await Beneficiario.find({ clienteId: ctx.clienteId, dado_de_baja: { $ne: true } }).sort({ createdAt: 1 }).lean())
      .map((b) => ({
        id: String(b._id),
        nombre: b.nombre,
        presentado: !!b.presentado,
        documentos: b.presentado ? checklistDocumentos(b.datos || {}, docs.filter((d) => d.personaId === String(b._id)), regla) : [],
      }));
    const presupuestos = await Presupuesto.find({ cliente: ctx.clienteId })
      .sort({ createdAt: -1 })
      .select('tipoTramite totalPresupuesto responsable createdAt fecha usadoEnEscritura')
      .lean();
    res.json({
      ok: true,
      presupuestos,
      reglaTramite: regla && {
        titulo: regla.titulo,
        nota: regla.nota,
        porPersona: personas.length ? [] : regla.basicos('').map((r) => ({ etiqueta: r.etiqueta, opcional: !!r.opcional, ok: docs.some((d) => !d.anulado && r.categorias.includes(d.categoria)) })),
        documentos: regla.delTramite.map((r) => ({ etiqueta: r.etiqueta, opcional: !!r.opcional, ok: docs.some((d) => !d.anulado && r.categorias.includes(d.categoria)) })),
      },
      beneficiarios,
      solicitante,
      cliente: { sinRequisitos, id: ctx.cliente._id, nombre: ctx.cliente.nombre, telefono: ctx.cliente.numero_telefono || '', servicio: ctx.cliente.servicio || '' },
      puedeEditar: await puedeEditarExpediente(ctx.user, ctx.cliente._id),
      personas: (sinRequisitos ? [] : personas).map((p) => ({
        id: String(p._id), nombre: p.nombre_completo, rol: p.rol || '',
        tipo: p.tipo_persona || 'FISICA',
        faltantes: camposFaltantes(p),
        ultimaActualizacion: p.ultima_actualizacion?.fecha ? p.ultima_actualizacion : null,
        revisionPendiente: revisionPendiente(p),
        documentos: checklistDocumentos(p, docs.filter((d) => d.personaId === String(p._id)), regla),
        bcPendientes: pendientesBC(p),
        gradoRiesgo: gradoDe(p),
        riesgoPendientes: pendientesRiesgo(p),
        beneficiarios: (requiereBC(p) ? p.beneficiarios_controladores || [] : []).map((b) => {
          const vigentes = new Set(docs.filter((d) => !d.anulado && d.personaId === String(b._id)).map((d) => d.categoria));
          return {
            id: String(b._id),
            nombre: nombreBC(b) || 'Sin nombre',
            documentos: documentosBC(b, esMoral(p)).map((r) => ({ etiqueta: r.etiqueta, ok: r.categorias.some((c) => vigentes.has(c)) })),
          };
        }),
      })),
      tramites,
      categorias: CATEGORIAS,
      total: docs.filter((d) => !d.anulado).length,
      cobertura: cobertura(docs),
      lotes: agruparLotes(docs),
    });
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Error obteniendo expediente del cliente', detalle: e.message });
  }
});

/* POST /cliente/:clienteId — campos paralelos a "archivos": categorias, tramites ("Escritura:123" | ""), personas (id | "") */
router.post('/cliente/:clienteId', subida, async (req, res) => {
  try {
    const ctx = await cargarClienteAutorizado(req, res);
    if (!ctx) return;
    const files = req.files || [];
    const categorias = parseJSONArray(req.body?.categorias);
    const tramSel = parseJSONArray(req.body?.tramites);
    const persSel = parseJSONArray(req.body?.personas);

    const personas = await ClienteGeneral.find({ clienteId: ctx.clienteId, dado_de_baja: { $ne: true } }).select('nombre_completo beneficiarios_controladores').lean();
    // un documento puede ser de una persona o de uno de sus beneficiarios
    const elegibles = personas.flatMap((p) => [
      { _id: p._id, nombre_completo: p.nombre_completo },
      ...(p.beneficiarios_controladores || []).map((b) => ({ _id: b._id, nombre_completo: `${nombreBC(b)} (Benef. Controlador)` })),
    ]);
    const { comp, datos } = await comparecientes.cargar(ctx.clienteId);
    if (comp?.origen === 'OTRA') elegibles.push({ _id: comp._id, nombre_completo: (datos?.nombre_completo || '') + ' (Solicitante)' });
    const benefs = await Beneficiario.find({ clienteId: ctx.clienteId, dado_de_baja: { $ne: true } }).lean();
    elegibles.push(...benefs.map((b) => ({ _id: b._id, nombre_completo: b.nombre + ' (Beneficiario)' })));
    const destinos = [];
    for (let i = 0; i < files.length; i++) {
      const dest = { tramiteTipo: 'Escritura', control: null, personaId: '', personaNombre: '' };
      const t = String(tramSel[i] || '');
      if (t) {
        const [tipo, num] = t.split(':');
        const ok = ctx.tramites.some((x) => x.tipo === tipo && String(x.control) === num);
        if (!ok) return res.status(400).json({ ok: false, msg: 'El trámite seleccionado no pertenece a este cliente' });
        dest.tramiteTipo = tipo;
        dest.control = Number(num);
      }
      const pid = String(persSel[i] || '');
      if (pid) {
        const p = elegibles.find((x) => String(x._id) === pid);
        if (!p) return res.status(400).json({ ok: false, msg: 'La persona seleccionada no pertenece a este cliente' });
        dest.personaId = pid;
        dest.personaNombre = p.nombre_completo;
      }
      destinos.push(dest);
    }
    await guardarLote(req, res, {
      clienteId: ctx.clienteId, carpeta: `c${ctx.clienteId}`, destinos, categorias,
      entidad: 'Cliente', entidadId: ctx.clienteId, etiqueta: `Cliente #${ctx.clienteId} (${ctx.cliente.nombre})`,
    });
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Error guardando documentos', detalle: e.message });
  }
});

router.get('/cliente/:clienteId/archivo/:id', async (req, res) => {
  try {
    const ctx = await cargarClienteAutorizado(req, res);
    if (!ctx) return;
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ ok: false, msg: 'Documento no encontrado' });
    const d = await ExpedienteDocumento.findOne({ _id: req.params.id, clienteId: ctx.clienteId }).lean();
    if (!d) return res.status(404).json({ ok: false, msg: 'Documento no encontrado' });
    enviarArchivo(req, res, d);
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Error leyendo documento', detalle: e.message });
  }
});

/* GET /cliente/:clienteId/movimientos — todo lo que ha pasado con el expediente */
router.get('/cliente/:clienteId/movimientos', async (req, res) => {
  try {
    const ctx = await cargarClienteAutorizado(req, res);
    if (!ctx) return;
    // riesgo, alertas y avisos PLD son reservados: solo administración
    const movimientos = await movimientosDeCliente(ctx.clienteId, ctx.tramites, { confidencial: veTodo(ctx.user) });
    res.json({ ok: true, movimientos });
  } catch (e) {
    console.error('MOVIMIENTOS EXPEDIENTE ERROR:', e);
    res.status(500).json({ ok: false, msg: 'Error cargando los movimientos', detalle: e.message });
  }
});

router.post('/cliente/:clienteId/archivo/:id/anular', async (req, res) => {
  try {
    const ctx = await cargarClienteAutorizado(req, res);
    if (!ctx) return;
    await anular(req, res, { _id: req.params.id, clienteId: ctx.clienteId }, ctx.user, { entidad: 'Cliente', entidadId: ctx.clienteId, etiqueta: `Cliente #${ctx.clienteId}` });
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Error anulando documento', detalle: e.message });
  }
});

/* Anulación común: solo ADMIN; conserva el archivo y el registro */
async function anular(req, res, filtro, user, { entidad, entidadId, etiqueta }) {
  if (user.role !== 'ADMIN') return res.status(403).json({ ok: false, msg: 'Solo un administrador puede anular documentos' });
  const motivo = String(req.body?.motivo || '').trim().slice(0, 300);
  if (!motivo) return res.status(400).json({ ok: false, msg: 'Indica el motivo de la anulación' });
  if (!mongoose.isValidObjectId(filtro._id)) return res.status(404).json({ ok: false, msg: 'Documento no encontrado o ya anulado' });
  const d = await ExpedienteDocumento.findOneAndUpdate(
    { ...filtro, anulado: false },
    { anulado: true, anuladoPorNombre: user.nombre, anuladoMotivo: motivo, anuladoAt: new Date() },
    { new: true }
  );
  if (!d) return res.status(404).json({ ok: false, msg: 'Documento no encontrado o ya anulado' });
  await registrar(req, {
    accion: 'ANULAR_DOC_DIGITAL', entidad, entidadId,
    detalle: `${etiqueta}: documento "${d.nombreOriginal}" anulado — ${motivo}`,
  });
  return res.json({ ok: true });
}

/* ───────────────── contexto: TRÁMITE (modal de Estatus) ───────────────── */

async function cargarTramiteAutorizado(req, res) {
  const control = numOrNull(req.params.control);
  if (control == null) { res.status(400).json({ ok: false, msg: 'Control inválido' }); return null; }
  const tipo = req.query.tipo === 'Protocolito' ? 'Protocolito' : 'Escritura';

  let abogado; let clienteId; let rotulo;
  if (tipo === 'Escritura') {
    const esc = await Escritura.findOne({ numeroControl: control }).select('numeroControl abogado cliente clienteId').lean();
    if (!esc) { res.status(404).json({ ok: false, msg: 'Escritura no encontrada' }); return null; }
    abogado = esc.abogado;
    clienteId = esc.clienteId ?? numOrNull(esc.cliente);
    if (clienteId == null) clienteId = await clientePorNombreUnico(esc.cliente);
    rotulo = `Escritura #${control}`;
  } else {
    const p = await Protocolito.findOne({ numeroTramite: control }).select('numeroTramite abogado cliente clienteId').lean();
    if (!p) { res.status(404).json({ ok: false, msg: 'Protocolito no encontrado' }); return null; }
    abogado = p.abogado;
    clienteId = p.clienteId ?? (await clientePorNombreUnico(p.cliente));
    rotulo = `Protocolito #${control}`;
  }

  const user = getUser(req);
  if (!veTodo(user) && !esPropio(user, abogado)) {
    res.status(403).json({ ok: false, msg: `No tienes acceso al expediente de este ${tipo === 'Protocolito' ? 'protocolito' : 'trámite'}` });
    return null;
  }
  return { tipo, control, clienteId, user, rotulo };
}

// Documentos del trámite + los generales del cliente (INE, CURP… escaneados desde el módulo de Expedientes).
const filtroTramite = (ctx) => ({
  $or: [
    { control: ctx.control, ...filtroTipo(ctx.tipo) },
    ...(ctx.clienteId != null ? [{ clienteId: ctx.clienteId, control: null }] : []),
  ],
});

/* GET /:control — historial del trámite (+ generales del cliente), por lote */
router.get('/:control', async (req, res) => {
  try {
    const ctx = await cargarTramiteAutorizado(req, res);
    if (!ctx) return;
    const docs = await ExpedienteDocumento.find(filtroTramite(ctx)).sort({ createdAt: -1 }).lean();
    res.json({
      ok: true,
      clienteId: ctx.clienteId,
      categorias: CATEGORIAS,
      total: docs.filter((d) => !d.anulado).length,
      cobertura: cobertura(docs),
      lotes: agruparLotes(docs),
    });
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Error obteniendo expediente digital', detalle: e.message });
  }
});

/* POST /:control — sube un lote al trámite (campos: "archivos", "categorias" = JSON paralelo, "nota") */
router.post('/:control', subida, async (req, res) => {
  try {
    const ctx = await cargarTramiteAutorizado(req, res);
    if (!ctx) return;
    await guardarLote(req, res, {
      clienteId: ctx.clienteId,
      carpeta: ctx.clienteId != null ? `c${ctx.clienteId}` : `t-${ctx.tipo}-${ctx.control}`,
      destinos: [{ tramiteTipo: ctx.tipo, control: ctx.control }],
      categorias: parseJSONArray(req.body?.categorias),
      entidad: ctx.tipo, entidadId: ctx.control, etiqueta: ctx.rotulo,
    });
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Error guardando documentos', detalle: e.message });
  }
});

/* GET /:control/archivo/:id — descarga/visualiza (requiere token) */
router.get('/:control/archivo/:id', async (req, res) => {
  try {
    const ctx = await cargarTramiteAutorizado(req, res);
    if (!ctx) return;
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ ok: false, msg: 'Documento no encontrado' });
    const d = await ExpedienteDocumento.findOne({ _id: req.params.id, ...filtroTramite(ctx) }).lean();
    if (!d) return res.status(404).json({ ok: false, msg: 'Documento no encontrado' });
    enviarArchivo(req, res, d);
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Error leyendo documento', detalle: e.message });
  }
});

router.post('/:control/archivo/:id/anular', async (req, res) => {
  try {
    const ctx = await cargarTramiteAutorizado(req, res);
    if (!ctx) return;
    await anular(req, res, { _id: req.params.id, ...filtroTramite(ctx) }, ctx.user, { entidad: ctx.tipo, entidadId: ctx.control, etiqueta: ctx.rotulo });
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Error anulando documento', detalle: e.message });
  }
});

module.exports = router;
