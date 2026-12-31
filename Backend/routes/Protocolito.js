// routes/protocolitos.js
const express = require('express');
const router = express.Router();

const multer = require('multer');
const XLSX = require('xlsx');
const PDFDocument = require('pdfkit');   // <- nuevo
const dayjs = require('dayjs');          // <- nuevo
const fs   = require('fs');
const path = require('path');

const Protocolito = require('../models/Protocolito');
const Cliente     = require('../models/Cliente');
const Abogado     = require('../models/Abogado');
const Recibo = require('../models/Recibo');
const ClienteGeneral = require('../models/ClienteGeneral');
const ProtocolitoConfig = require('../models/ProtocolitoConfig');
const Anuncio = require('../models/Anuncio');

const auth = require('../middleware/auth');
const { revisarDatos } = require('../utils/candadoDatos');
const { diffTramite } = require('../utils/diffTramite');
const { registrar } = require('../utils/bitacora');
const { buildVariables, generarDocx, PLANTILLAS_DIR, resolveFilePath } = require('../services/plantillaService');
const { inspeccionarPoder, esTramitePoder, buildPoderContexto } = require('../services/poderInspeccionService');

// Documento Word del Poder ya redactado, subido al guardar el trámite (igual
// que en Escrituras) — carpeta propia para no chocar nombres de archivo con
// PoderesAdjuntos de Escrituras (los consecutivos de cada módulo son
// independientes y pueden coincidir).
const PODERES_DIR_PROTOCOLITO = path.join(__dirname, '..', 'PoderesAdjuntosProtocolito');

// Catálogo de plantillas Word disponibles
const MANIFIESTO_PLANTILLAS = [
  { id: 'poderirrev',         type: 'poder',        label: 'PPCAAAD Irrevocable',               file: 'PPCAAAD Lim Inm Irrevocable en Acta El a El 202509.docx' },
  { id: 'poderrev',           type: 'poder',        label: 'PPCAAAD Revocable',                 file: 'PPCAAAD Lim Inm Revocable en Acta El a El 202509.docx' },
  { id: 'poder-ppc-amplio',   type: 'poder',        label: 'PPC Amplio en Acta',                file: 'PPC Amplio en Acta 202510.docx' },
  { id: 'poder-ppcaa-amplio', type: 'poder',        label: 'PPCAA Amplio en Acta',              file: 'PPCAA Amplio en Acta 202510.docx' },
  { id: 'ratif-vehicular',    type: 'ratificacion', label: 'Ratificación Vehicular',            file: 'Ratificación Vehicular 202510.docx' },
  { id: 'compraventa-simple', type: 'compraventa',  label: 'EP Compraventa Simple',             file: 'EP Compraventa Simple.docx' },
  { id: 'const-srl',          type: 'constitucion', label: 'EP Constitución de S de RL de CV',  file: 'EP Constitución de S de RL de CV.docx' },
  { id: 'const-sociedades',   type: 'constitucion', label: 'EP Constitución de Sociedades',     file: 'EP Constitución de Sociedades.docx' },
];

// === Upload (para /import) ===
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// === Upload del documento de Poder (.docx) — mismo límite que Escrituras ===
const uploadPoder = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});


// --- buscar logo (png/jpg) en ubicaciones típicas + ENV ---
const LOGO_PATH =
  process.env.PDF_LOGO_PATH || ([
    path.join(__dirname, '..', '..', 'frontend', 'public', 'logo-n17.png'),
    path.join(__dirname, '..', 'assets', 'logo.png'),
    path.join(__dirname, '..', 'assets', 'logo.jpg'),
    path.join(__dirname, '..', '..', 'frontend', 'public', 'logo.png'),
    path.join(__dirname, '..', '..', 'frontend', 'public', 'logo.jpg'),
    path.join(process.cwd(), 'frontend', 'public', 'logo.png'),
    path.join(process.cwd(), 'frontend', 'public', 'logo.jpg'),
    path.join(process.cwd(), 'public', 'logo.png'),
    path.join(process.cwd(), 'public', 'logo.jpg'),
  ].find(p => { try { return fs.existsSync(p); } catch { return false; } }));

console.log('[PDF] LOGO_PATH =', LOGO_PATH || 'NO ENCONTRADO');


/* ===================== Candado (igual que escrituras) ===================== */

function getUserNameFromReq(req) {
  const u = req.user || {};
  return (
    u.nombre ||
    u.name ||
    u.fullName ||
    u.username ||
    u.userName ||
    ''
  ).trim();
}

function getUserRolesFromReq(req) {
  const u = req.user || {};
  const roles = [];
  if (Array.isArray(u.roles)) roles.push(...u.roles);
  if (u.rol) roles.push(u.rol);
  if (u.role) roles.push(u.role);
  return roles.map(r => String(r).toUpperCase());
}

function escapeRegex(text) {
  return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Pendiente = estatus_recibo NO está en ['CON_RECIBO','JUSTIFICADO'] (o no existe)
 */
async function countProtocolitosSinReciboPorAbogado(nombreAbogado) {
  if (!nombreAbogado) return 0;

  const regexAbogado = new RegExp(escapeRegex(nombreAbogado), 'i');

  return Protocolito.countDocuments({
    abogado: regexAbogado,
    $or: [
      { estatus_recibo: { $exists: false } },
      { estatus_recibo: { $nin: ['CON_RECIBO', 'JUSTIFICADO'] } },
    ],
  });
}


/* ========================== Helpers ========================== */
// --- Import helpers ---
const normalize = (s) => String(s || '').trim().toLowerCase();

const FIELD_ALIASES = {
  numeroTramite: ['numero tramite','número trámite','numero de tramite','número de trámite','# tramite','no tramite','folio','numero','número'],
  tipoTramite:   ['tipo tramite','tipo de tramite','tipo de trámite'],
  cliente:       ['cliente','nombre del cliente','nombre'],
  fecha:         ['fecha','fecha tramite','fecha de tramite','fecha de trámite'],
  abogado:       ['abogado','abogado responsable','letrado'],
};

function mapColumns(headerRow) {
  const map = {};
  headerRow.forEach((h, idx) => {
    const key = normalize(h);
    for (const field in FIELD_ALIASES) {
      if (FIELD_ALIASES[field].some(alias => key === alias)) {
        map[idx] = field;
        break;
      }
    }
  });
  return map;
}

// helpers arriba del archivo routes/protocolitos.js
function parseYMDLocal(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const y = +m[1], mo = +m[2] - 1, d = +m[3];
  return new Date(y, mo, d); // ← LOCAL, sin UTC
}


function parseDate(val) {
  if (!val) return null;
  if (val instanceof Date && !isNaN(val)) return val;

  if (typeof val === 'number') {
    if (XLSX.SSF && XLSX.SSF.parse_date_code) {
      const o = XLSX.SSF.parse_date_code(val);
      return o ? new Date(Date.UTC(o.y, o.m - 1, o.d)) : null;
    }
    return new Date(Math.round((val - 25569) * 86400 * 1000));
  }

  const tryISO = new Date(val);
  if (!isNaN(tryISO)) return tryISO;

  const m = String(val).match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (m) {
    const d = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10) - 1;
    const y = parseInt(m[3], 10);
    return new Date(y < 100 ? 2000 + y : y, mo, d);
  }
  return null;
}

// --- Fechas y abogados ---
function parseFechaLoose(v) {
  if (!v) return null;
  if (v instanceof Date && !isNaN(v)) return v;

  const iso = new Date(v);
  if (!isNaN(iso)) return iso;

  const s = String(v).trim();
  const rx = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?(?:[ .]*([ap]\.?m?\.?))?$/i;
  const m = s.match(rx);
  if (!m) return null;

  let d  = parseInt(m[1], 10);
  let mo = parseInt(m[2], 10) - 1;
  let y  = parseInt(m[3], 10);
  let hh = parseInt(m[4] || '0', 10);
  let mi = parseInt(m[5] || '0', 10);
  let ss = parseInt(m[6] || '0', 10);
  const ampm = (m[7] || '').toLowerCase();

  if (ampm.startsWith('p') && hh < 12) hh += 12;
  if (ampm.startsWith('a') && hh === 12) hh = 0;

  return new Date(y < 100 ? 2000 + y : y, mo, d, hh, mi, ss);
}

const K = (x) => String(x ?? '').trim().toUpperCase();
const isObjectId = (s) => typeof s === 'string' && /^[0-9a-f]{24}$/i.test(s);

function toISOorString(v) {
  if (v == null) return null;
  if (v instanceof Date && !isNaN(v)) return v.toISOString();
  if (typeof v === 'string') {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? v : d.toISOString();
  }
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

async function buildAbogadosMap() {
  const rows = await Abogado.find(
    {},
    { _id: 1, nombre: 1, iniciales: 1, abreviatura: 1, siglas: 1, codigo: 1, clave: 1, numero: 1, id: 1, abogado_id: 1 }
  ).lean();

  const byId  = new Map();
  const byKey = new Map();

  for (const a of rows) {
    const nombre = (a.nombre || '').toString().trim();
    if (!nombre) continue;

    if (a._id) byId.set(String(a._id), nombre);

    const keys = [a.iniciales, a.abreviatura, a.siglas, a.codigo, a.clave, a.numero, a.id, a.abogado_id, a.nombre]
      .filter(Boolean)
      .map(K);

    for (const k of keys) byKey.set(k, nombre);
  }
  return { byId, byKey };
}

async function resolveAbogadoNombre(raw, maps) {
  if (raw == null || raw === '') return null;

  if (typeof raw === 'object' && raw !== null) {
    return raw.nombre || null;
  }
  if (typeof raw === 'string' && isObjectId(raw)) {
    const hit = maps.byId.get(String(raw));
    if (hit) return hit;
  }
  const hit = maps.byKey.get(K(raw));
  if (hit) return hit;

  const or = [
    { id: raw }, { codigo: raw }, { numero: raw }, { clave: raw },
    { iniciales: raw }, { abreviatura: raw }, { siglas: raw }, { nombre: raw },
  ];
  if (typeof raw === 'string' && isObjectId(raw)) or.push({ _id: raw });

  const found = await Abogado.findOne({ $or: or }, { nombre: 1 }).lean();
  return found?.nombre || null;
}


const ACTOS_POR_VOLUMEN = 1184;
const BASE_NUMERO = 12934;
const BASE_VOLUMEN = 13;

function calcVolumen(numeroTramite) {
  const n = Number(numeroTramite);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor((n - BASE_NUMERO) / ACTOS_POR_VOLUMEN) + BASE_VOLUMEN;
}

// Compartida entre el endpoint GET /volumen-actual y el broadcast por socket
// que se dispara cada vez que se toma un número nuevo (ver POST /).
async function computeVolumenActual() {
  const last = await Protocolito
    .findOne({}, { numeroTramite: 1 })
    .sort({ numeroTramite: -1 })
    .lean();

  const ultimoNumero = Number(last?.numeroTramite) || 0;
  const volumenActual = calcVolumen(ultimoNumero) ?? BASE_VOLUMEN;
  const inicioSiguienteVolumen = BASE_NUMERO + (volumenActual - BASE_VOLUMEN + 1) * ACTOS_POR_VOLUMEN;
  const faltan = Math.max(0, inicioSiguienteVolumen - ultimoNumero);

  return { ultimoNumero, volumenActual, inicioSiguienteVolumen, faltan };
}

/* ---------------------------------------------------------------------- */
/* Alerta automática de cambio de volumen.                                 */
/* Se evalúa después de cada alta: si "faltan" cae exactamente en uno de   */
/* los umbrales configurados (p.ej. 100/50/10) o llega a 0 (el volumen ya  */
/* se llenó — el próximo trámite será el primero del siguiente), se crea   */
/* un Anuncio tipo AUTOMATICO y se transmite por el mismo canal que ya usa */
/* AnunciosDisplay ('anuncio:nuevo'), así hereda gratis modal/toast, sonido,*/
/* historial y el registro de quién dio clic en "Entendido".               */
/* La llave (modulo,volumen,umbral) + el índice único del modelo Anuncio   */
/* garantizan que cada alerta se dispare una sola vez por volumen.         */
/* ---------------------------------------------------------------------- */
async function dispararAlertasVolumen(volInfo, io) {
  try {
    const { umbralesAlerta } = await getProtocolitoConfig();
    const umbralMinimo = Math.min(...umbralesAlerta);

    const candidatos = [];
    if (umbralesAlerta.includes(volInfo.faltan)) {
      candidatos.push({
        umbral: volInfo.faltan,
        urgencia: volInfo.faltan === umbralMinimo ? 'URGENTE' : 'NORMAL',
        titulo: `Protocolito: quedan ${volInfo.faltan} números para cambiar de volumen`,
        mensaje: `Volumen ${volInfo.volumenActual}: quedan ${volInfo.faltan} números de trámite disponibles antes de saltar al volumen ${volInfo.volumenActual + 1}.`,
      });
    }
    if (volInfo.faltan === 0) {
      candidatos.push({
        umbral: 0,
        urgencia: 'URGENTE',
        titulo: 'Protocolito: el volumen se acaba de completar',
        mensaje: `El volumen ${volInfo.volumenActual} llegó a su último número (#${volInfo.ultimoNumero}). El siguiente trámite que se tome será el PRIMERO del volumen ${volInfo.volumenActual + 1}.`,
      });
    }

    for (const c of candidatos) {
      try {
        const anuncio = await Anuncio.create({
          tipo: 'AUTOMATICO',
          titulo: c.titulo,
          mensaje: c.mensaje,
          urgencia: c.urgencia,
          sonido: true,
          alcance: 'TODOS',
          creadoPorNombre: 'Sistema (alerta automática)',
          automatico: { modulo: 'PROTOCOLITO_VOLUMEN', volumen: volInfo.volumenActual, umbral: c.umbral },
        });
        io?.emit?.('anuncio:nuevo', anuncio.toObject());
      } catch (err) {
        if (err?.code !== 11000) console.error('PROTOCOLITO ALERTA VOLUMEN ERROR:', err);
        // 11000 = ya se había disparado esta alerta para este volumen; no pasa nada
      }
    }
  } catch (err) {
    console.error('PROTOCOLITO DISPARAR ALERTAS ERROR:', err);
  }
}

/* ---------------------------------------------------------------------- */
/* GET /api/Protocolito/volumen-actual                                     */
/* Para el contador de la esquina superior derecha: cuántos números de     */
/* trámite faltan antes de que el siguiente trámite salte de volumen.      */
/* ---------------------------------------------------------------------- */
router.get('/volumen-actual', async (req, res) => {
  try {
    const data = await computeVolumenActual();
    res.json({ ok: true, data });
  } catch (err) {
    console.error('PROTOCOLITO VOLUMEN-ACTUAL ERROR:', err);
    res.status(500).json({ ok: false, msg: 'Error calculando el volumen actual' });
  }
});

/* ---------------------------------------------------------------------- */
/* Candado de "solo lectura": ADMIN puede deshabilitar la toma de números  */
/* mientras se autorizan casos especiales. Deshabilitado bloquea a TODOS, */
/* incluido ADMIN — la única acción que sigue viva es volver a habilitarlo.*/
/* ---------------------------------------------------------------------- */
async function getProtocolitoConfig() {
  const cfg = await ProtocolitoConfig.findById('singleton').lean();
  return {
    habilitado: cfg ? cfg.habilitado !== false : true,
    umbralesAlerta: Array.isArray(cfg?.umbralesAlerta) && cfg.umbralesAlerta.length
      ? cfg.umbralesAlerta
      : [100, 50, 10],
  };
}

async function bloquearSiDeshabilitado(req, res, next) {
  try {
    const { habilitado } = await getProtocolitoConfig();
    if (!habilitado) {
      return res.status(423).json({
        mensaje: 'Protocolito está deshabilitado temporalmente por administración. El sistema está en modo solo lectura.',
      });
    }
    next();
  } catch (err) {
    console.error('PROTOCOLITO CANDADO ERROR:', err);
    next(); // un error de infraestructura aquí no debe tumbar la escritura
  }
}

router.get('/config', async (req, res) => {
  try {
    const data = await getProtocolitoConfig();
    res.json({ ok: true, data });
  } catch (err) {
    console.error('PROTOCOLITO CONFIG GET ERROR:', err);
    res.status(500).json({ ok: false, mensaje: 'Error obteniendo configuración' });
  }
});

router.patch('/config', auth, async (req, res) => {
  try {
    const role = String(req.user?.role || req.user?.rol || '').toUpperCase();
    if (role !== 'ADMIN') {
      return res.status(403).json({ ok: false, mensaje: 'Solo un administrador puede modificar la configuración de Protocolito' });
    }

    const update = {
      actualizadoPorId: req.user?.id != null ? Number(req.user.id) : null,
      actualizadoPorNombre: req.user?.nombre || '',
    };

    if (typeof req.body?.habilitado === 'boolean') {
      update.habilitado = req.body.habilitado;
    }

    if (Array.isArray(req.body?.umbralesAlerta)) {
      const limpios = [...new Set(
        req.body.umbralesAlerta.map(Number).filter((n) => Number.isFinite(n) && n > 0)
      )].sort((a, b) => b - a);

      if (!limpios.length) {
        return res.status(400).json({ ok: false, mensaje: 'Los umbrales de alerta deben ser números positivos' });
      }
      update.umbralesAlerta = limpios;
    }

    const cfg = await ProtocolitoConfig.findByIdAndUpdate(
      'singleton',
      update,
      { upsert: true, new: true }
    ).lean();

    const data = {
      habilitado: cfg.habilitado !== false,
      umbralesAlerta: cfg.umbralesAlerta?.length ? cfg.umbralesAlerta : [100, 50, 10],
    };
    req.app.get('io')?.emit('protocolito:config', data);

    res.json({ ok: true, data });
  } catch (err) {
    console.error('PROTOCOLITO CONFIG PATCH ERROR:', err);
    res.status(500).json({ ok: false, mensaje: 'Error actualizando configuración' });
  }
});

router.get('/', async (req, res) => {
  try {
    const { q, sort = 'numero_desc' } = req.query;

    // -------- Filtro --------
    let filter = {};
    if (q && q.trim()) {
      const n = Number(q);
      filter = {
        $or: [
          ...(Number.isFinite(n) ? [{ numeroTramite: n }] : []),
          { cliente:     { $regex: q, $options: 'i' } },
          { tipoTramite: { $regex: q, $options: 'i' } },
          { abogado:     { $regex: q, $options: 'i' } },
          
        ],
      };
    }

    // -------- Orden --------
    const SORTS = {
      fecha_desc:  { fecha: -1, numeroTramite: -1 },
      fecha_asc:   { fecha:  1, numeroTramite:  1 },
      numero_desc: { numeroTramite: -1 },
      numero_asc:  { numeroTramite:  1 },
      abogado_asc: { abogado: 1, fecha: -1, numeroTramite: -1 },
      tipo_asc:    { tipoTramite: 1, fecha: -1, numeroTramite: -1 },
    };
    const sortKey  = String(sort).toLowerCase();
    const sortSpec = SORTS[sortKey] || SORTS.numero_desc;

    // -------- Consulta --------
    const docs = await Protocolito
      .find(filter)
      .sort(sortSpec)
      .collation({ locale: 'es', numericOrdering: true });

    const items = docs.map(d => (d.toObject ? d.toObject() : d));

    // -------- Normalización mínima --------
    for (const r of items) {
      if (!r.id && r._id) r.id = String(r._id);
      // ⬇️ No tocar r.fecha ni r.abogado: se envían crudos desde Mongo
      if (r.volumen == null && r.numeroTramite != null) {
          r.volumen = calcVolumen(r.numeroTramite);
        }
      // r.abogado = r.abogado;
    }

    return res.json(items);
  } catch (err) {
    console.error('LIST ERROR:', err);
    return res.status(500).json({ mensaje: 'Error al listar', error: err.message });
  }
});


// POST /protocolito/poder/inspeccionar
// Vista previa: el abogado sube el .docx del Poder y ve el porcentaje/
// sugerencias de Claude antes de guardar. No crea ni modifica nada — mismo
// endpoint que /escrituras/poder/inspeccionar, aquí para Protocolito.
router.post('/poder/inspeccionar', auth, uploadPoder.single('documento'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ mensaje: 'Sube el documento de Word del poder.' });
    }
    const contexto = await buildPoderContexto(req.body.clienteId, req.body.tipoTramite);
    const resultado = await inspeccionarPoder(req.file.buffer, contexto);
    res.json({ ok: true, data: resultado });
  } catch (e) {
    console.error('INSPECCIONAR PODER (protocolito) ERROR:', e);
    const mensaje = e.code === 'NO_API_KEY'
      ? 'La inspección por IA no está configurada todavía (falta la API key en el servidor).'
      : (e.code === 'SIN_TEXTO' ? e.message : 'No se pudo analizar el documento.');
    res.status(500).json({ mensaje, detalle: e.message });
  }
});

/* ============================ POST / ============================ */
// Crear desde clienteId (o payload directo) con número autogenerado
router.post('/', auth, bloquearSiDeshabilitado, async (req, res) => {
  try {
            // 🔐 Candado: máximo 2 trámites sin recibo/justificante por abogado (no-admin)
    const userName = getUserNameFromReq(req);
    const roles = getUserRolesFromReq(req);
    const isAdmin = roles.includes('ADMIN');

    if (userName && !isAdmin) {
      const pendientes = await countProtocolitosSinReciboPorAbogado(userName);
      if (pendientes >= 5) {
        return res.status(403).json({
          mensaje:
            `No puedes tomar un nuevo trámite: ` +
            `ya tienes ${pendientes} trámites sin recibo o justificante a tu nombre.`,
        });
      }
    }


    const { clienteId } = req.body;
    let { tipoTramite, cliente, fecha, abogado, motivo } = req.body;

    // 🔒 Sin datos generales capturados no se entrega número
    const tieneGenerales = Number.isFinite(Number(clienteId)) && await ClienteGeneral.exists({
      clienteId: Number(clienteId), dado_de_baja: { $ne: true }, rol: { $ne: 'Testigo' },
    });
    if (!tieneGenerales) {
      return res.status(403).json({
        code: 'SIN_GENERALES',
        clienteId: Number(clienteId) || null,
        mensaje: 'Este cliente no tiene datos generales capturados. Captúrelos en Registrar generales y después tome el número.',
      });
    }

    const falta = await revisarDatos(clienteId, req.user, req.body.tipoTramite);
    if (falta) return res.status(403).json(falta);

    // --- Completar desde Cliente (si se manda clienteId) ---
    if (clienteId) {
      // si tu esquema de Cliente tiene la ref, esta populate ayuda cuando venga poblado
      const c = await Cliente.findById(clienteId)
        .populate('abogado_asignado', { nombre: 1 }) // no rompe si no existe la ref
        .lean();
      if (!c) return res.status(404).json({ mensaje: 'Cliente no encontrado' });

      const tipoFromC =
        c.motivo || c.tipoTramite || c.servicio || c.accion;

      // toma primero nombre si ya viene poblado, si no el _id, o cualquier otro campo
      let abogadoFromC =
        c.abogado_asignado?.nombre ||
        c.abogado_asignado?._id ||
        c.abogado_id ||
        c.idAbogado ||
        (typeof c.abogado === 'object' ? c.abogado?.nombre || c.abogado?._id : c.abogado) ||
        null;

      const fechaFromC =
        c.hora_llegada || c.fecha || c.createdAt || c.updatedAt;

      cliente     = c.nombre       ?? cliente;
      tipoTramite = tipoFromC      ?? tipoTramite;
      abogado     = abogadoFromC   ?? abogado;
      
    }

    if (!cliente)     return res.status(400).json({ mensaje: 'Falta cliente' });
    if (!tipoTramite) return res.status(400).json({ mensaje: 'Falta tipo de trámite' });

    // --- Fecha robusta (mantén Date en Mongo) ---
    const fechaOk = new Date();

    // --- Resolver SIEMPRE nombre completo del abogado ---
    const maps = await buildAbogadosMap();

    async function resolveNombreAbogado(raw) {
      if (raw == null || raw === '') return null;

      // a) objeto con nombre
      if (typeof raw === 'object' && raw !== null && raw.nombre) {
        return String(raw.nombre).trim();
      }

      // b) si es objeto con _id (ObjectId) o es ObjectId/string -> a string
      const rawStr = raw && raw._id ? String(raw._id) : String(raw);

      // c) ObjectId -> mapa y/o consulta directa
      if (isObjectId(rawStr)) {
        const hit = maps.byId.get(rawStr);
        if (hit) return hit;
        const a = await Abogado.findById(rawStr, { nombre: 1 }).lean();
        if (a?.nombre) return a.nombre;
      }

      // d) claves/códigos/iniciales/nombre
      const hit2 = maps.byKey.get(K(rawStr));
      if (hit2) return hit2;

      // e) último recurso: query directa por varios campos
      const ors = [
        isObjectId(rawStr) ? { _id: rawStr } : null,
        { id: rawStr }, { codigo: rawStr }, { numero: rawStr }, { clave: rawStr },
        { iniciales: rawStr }, { abreviatura: rawStr }, { siglas: rawStr }, { nombre: rawStr },
      ].filter(Boolean);

      const found = await Abogado.findOne({ $or: ors }, { nombre: 1 }).lean();
      return found?.nombre || (rawStr?.trim() || null);
    }

    const abogadoNombre = (await resolveNombreAbogado(abogado)) || '—';

    const payload = {
      tipoTramite: String(tipoTramite || motivo).trim(),
      cliente:     String(cliente).trim(),
      clienteId:   (clienteId !== '' && clienteId != null && Number.isFinite(Number(clienteId))) ? Number(clienteId) : null,
      fecha:       fechaOk,
      abogado:     String(abogadoNombre).trim(), // <-- se guarda NOMBRE
    };

    // --- Generar consecutivo con reintentos por colisión ---
    const MAX_RETRIES = 7;
    const BASE_DELAY_MS = 10;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        const last = await Protocolito
          .findOne({}, { numeroTramite: 1 })
          .sort({ numeroTramite: -1 })
          .lean();

        const siguiente = (Number(last?.numeroTramite) || 0) + 1;

        const created = await Protocolito.create({
          ...payload,
          numeroTramite: siguiente,
          volumen: calcVolumen(siguiente),
        });

        // Tiempo real: cualquier pantalla de Protocolito abierta (de
        // cualquier usuario) actualiza su contador de volumen al instante,
        // sin esperar a que alguien recargue la página.
        const io = req.app.get('io');
        const volInfo = await computeVolumenActual();
        io?.emit('protocolito:volumen', volInfo);
        await dispararAlertasVolumen(volInfo, io);

        await registrar(req, {
          accion: 'CREAR_PROTOCOLITO',
      clienteId: created.clienteId,
          entidad: 'Protocolito',
          entidadId: created.numeroTramite,
          detalle: `Protocolito #${created.numeroTramite} — ${created.tipoTramite || '—'} — ${created.cliente || '—'}`,
        });

        return res.status(201).json(created);
      } catch (err) {
        if (err && err.code === 11000) {
          const jitter = Math.floor(Math.random() * 10);
          const wait = BASE_DELAY_MS * (attempt + 1) + jitter;
          await new Promise(r => setTimeout(r, wait));
          continue;
        }
        console.error('CREATE ERROR:', err);
        return res.status(500).json({ mensaje: 'Error al crear', error: err.message });
      }
    }

    return res.status(503).json({ mensaje: 'No se pudo generar el consecutivo. Intente de nuevo.' });
  } catch (err) {
    console.error('CREATE OUTER ERROR:', err);
    return res.status(500).json({ mensaje: 'Error al crear', error: err.message });
  }
});


/* ============================ PUT /:id ============================ */
// routes/protocolitos.js  (en el handler PUT /:id)
router.put('/:id', auth, bloquearSiDeshabilitado, uploadPoder.single('documento'), async (req, res) => {
  try {
    const { numeroTramite, tipoTramite, cliente, fecha, abogado, observaciones, clienteId } = req.body;

    const fechaOk = fecha ? (parseYMDLocal(fecha) || parseFechaLoose(fecha) || new Date(fecha)) : undefined;

    const update = {
      // estos suelen venir siempre desde tu UI de edición
      ...(numeroTramite != null ? { numeroTramite, volumen: calcVolumen(numeroTramite) } : {}),

      ...(tipoTramite    ? { tipoTramite } : {}),
      ...(cliente        ? { cliente } : {}),
      ...(fechaOk        ? { fecha: fechaOk } : {}),
      ...(abogado        ? { abogado } : {}),
      // === NUEVO === (solo si viene string)
      ...(typeof observaciones === 'string' ? { observaciones: observaciones.trim() } : {}),
    };

    // =========================
    // Candado: Poder requiere el Word ya redactado + inspección IA — igual
    // que en Escrituras. Solo se exige/analiza cuando este PUT es el paso
    // que finaliza un trámite recién creado (altaInicial, mandado solo por
    // el flujo de "Nuevo trámite") y todavía no tiene un documento adjunto
    // — así una edición posterior de un Poder viejo (desde el panel de
    // edición) nunca se bloquea por esto, igual que en Escrituras.
    const esAltaInicial = String(req.body.altaInicial || '') === 'true';
    const tipoFinalParaCandado = tipoTramite ? String(tipoTramite).trim() : null;
    if (esAltaInicial && tipoFinalParaCandado && esTramitePoder(tipoFinalParaCandado)) {
      const existente = await Protocolito.findById(req.params.id).select('poderInspeccion numeroTramite').lean();
      const yaTieneArchivo = !!existente?.poderInspeccion?.archivoPath;

      if (!yaTieneArchivo) {
        const poderDocObligatorio = String(process.env.PODER_DOC_OBLIGATORIO ?? 'true').toLowerCase() !== 'false';
        if (poderDocObligatorio && !req.file) {
          return res.status(400).json({
            mensaje: 'Para guardar un Poder debes subir el documento de Word ya redactado.',
          });
        }

        if (req.file) {
          // Si el frontend ya mandó el resultado de la vista previa, lo
          // reusamos en vez de llamar a la IA otra vez.
          let resultadoIA = null;
          if (typeof req.body.poderInspeccionJSON === 'string' && req.body.poderInspeccionJSON.trim()) {
            try {
              const parsed = JSON.parse(req.body.poderInspeccionJSON);
              const porcentajeNum = Number(parsed.porcentaje);
              resultadoIA = {
                porcentaje: Number.isFinite(porcentajeNum) ? Math.max(0, Math.min(100, Math.round(porcentajeNum))) : null,
                resumen: String(parsed.resumen || '').trim(),
                sugerencias: Array.isArray(parsed.sugerencias)
                  ? parsed.sugerencias.map(s => String(s || '').trim()).filter(Boolean)
                  : [],
                comparacionDatos: Array.isArray(parsed.comparacionDatos)
                  ? parsed.comparacionDatos.map(d => ({
                      persona: String(d?.persona || '').trim(),
                      campo: String(d?.campo || '').trim(),
                      esperado: String(d?.esperado || '').trim(),
                      coincide: Boolean(d?.coincide),
                      nota: String(d?.nota || '').trim(),
                    })).filter(d => d.persona && d.campo)
                  : [],
              };
            } catch { resultadoIA = null; }
          }

          if (!resultadoIA) {
            try {
              const contexto = await buildPoderContexto(clienteId, tipoFinalParaCandado);
              resultadoIA = await inspeccionarPoder(req.file.buffer, contexto);
            } catch (e) {
              console.error('INSPECCION PODER (protocolito, al guardar) ERROR:', e.message);
              resultadoIA = { porcentaje: null, resumen: 'No se pudo completar la revisión automática.', sugerencias: [], comparacionDatos: [] };
            }
          }

          if (!fs.existsSync(PODERES_DIR_PROTOCOLITO)) fs.mkdirSync(PODERES_DIR_PROTOCOLITO, { recursive: true });
          const numeroParaArchivo = numeroTramite ?? existente?.numeroTramite ?? req.params.id;
          const archivoGuardado = `Poder_${numeroParaArchivo}.docx`;
          fs.writeFileSync(path.join(PODERES_DIR_PROTOCOLITO, archivoGuardado), req.file.buffer);

          update.poderInspeccion = {
            ...resultadoIA,
            archivoNombre: req.file.originalname || archivoGuardado,
            archivoPath: archivoGuardado,
            fecha: new Date(),
          };
        }
      }
    }

    const antes = await Protocolito.findById(req.params.id).lean();
    const updated = await Protocolito.findByIdAndUpdate(
      req.params.id,
      update,
      { new: true, runValidators: true }
    );

    if (!updated) return res.status(404).json({ mensaje: 'No encontrado' });

    await registrar(req, {
      accion: 'EDITAR_PROTOCOLITO',
      clienteId: updated.clienteId,
      entidad: 'Protocolito',
      entidadId: updated.numeroTramite,
      detalle: `Protocolito #${updated.numeroTramite} editado — ${updated.tipoTramite || '—'} — ${updated.cliente || '—'}. ${diffTramite(antes, updated.toObject()) || 'Sin cambios en los datos'}`,
    });

    res.json(updated);
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ mensaje: 'El número de trámite ya existe' });
    }
    console.error('UPDATE ERROR:', err);
    res.status(500).json({ mensaje: 'Error al actualizar', error: err.message });
  }
});

// GET /protocolito/:id/poder-documento — descarga el .docx que se subió y
// quedó guardado al validar el Poder (siempre el mismo archivo validado).
router.get('/:id/poder-documento', auth, async (req, res) => {
  try {
    const t = await Protocolito.findById(req.params.id).select('numeroTramite poderInspeccion').lean();
    if (!t) return res.status(404).json({ mensaje: 'Trámite no encontrado' });

    const archivoPath = t.poderInspeccion?.archivoPath;
    if (!archivoPath) {
      return res.status(404).json({ mensaje: 'Este trámite no tiene un documento de poder adjunto.' });
    }

    const abs = path.join(PODERES_DIR_PROTOCOLITO, archivoPath);
    if (!fs.existsSync(abs)) {
      return res.status(404).json({ mensaje: 'El archivo ya no está disponible en el servidor.' });
    }

    const nombreDescarga = t.poderInspeccion?.archivoNombre || archivoPath;
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(nombreDescarga)}"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    fs.createReadStream(abs).pipe(res);
  } catch (e) {
    console.error('DESCARGAR PODER (protocolito) ERROR:', e);
    res.status(500).json({ mensaje: 'Error al descargar el documento', detalle: e.message });
  }
});


/* ============================ DELETE /:id ============================ */
router.delete('/:id', auth, bloquearSiDeshabilitado, async (req, res) => {
  try {
    const deleted = await Protocolito.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ mensaje: 'No encontrado' });

    await registrar(req, {
      accion: 'ELIMINAR_PROTOCOLITO',
      clienteId: deleted.clienteId,
      entidad: 'Protocolito',
      entidadId: deleted.numeroTramite,
      detalle: `Protocolito #${deleted.numeroTramite} eliminado — ${deleted.tipoTramite || '—'} — ${deleted.cliente || '—'}`,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE ERROR:', err);
    res.status(500).json({ mensaje: 'Error al eliminar', error: err.message });
  }
});

/* ============================ IMPORT ============================ */
router.post('/import', auth, upload.single('file'), bloquearSiDeshabilitado, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ mensaje: 'Falta el archivo "file"' });
    }

    const wb = XLSX.read(req.file.buffer, { type: 'buffer', cellDates: true });
    const sheetName = wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    if (!ws) return res.status(400).json({ mensaje: 'Hoja no encontrada en el archivo' });

    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    if (!aoa.length) return res.status(400).json({ mensaje: 'Hoja vacía' });

    const header = aoa[0];
    const colMap = mapColumns(header);

    const required = ['numeroTramite', 'tipoTramite', 'cliente', 'fecha', 'abogado'];
    const missing = required.filter(f => !Object.values(colMap).includes(f));
    if (missing.length) {
      return res.status(400).json({
        mensaje: 'Encabezados faltantes',
        faltantes: missing,
        esperado: ['numero tramite','tipo tramite','cliente','fecha','abogado'],
      });
    }

    const records = [];
    const errors = [];
    for (let i = 1; i < aoa.length; i++) {
      const row = aoa[i];
      if (!row || row.every(c => String(c).trim() === '')) continue;

      const rec = {};
      for (const idx in colMap) rec[colMap[idx]] = row[idx];

      const numero = Number(rec.numeroTramite);
      const fecha = parseDate(rec.fecha);

      if (!numero || isNaN(numero)) {
        errors.push({ fila: i + 1, error: 'numeroTramite inválido' });
        continue;
      }
      if (!fecha) {
        errors.push({ fila: i + 1, error: 'fecha inválida' });
        continue;
      }

      const clean = {
        numeroTramite: numero,
        tipoTramite: String(rec.tipoTramite || '').trim(),
        cliente:      String(rec.cliente || '').trim(),
        fecha,
        abogado:      String(rec.abogado || '').trim(),
      };
      if (!clean.tipoTramite || !clean.cliente || !clean.abogado) {
        errors.push({ fila: i + 1, error: 'Campos vacíos' });
        continue;
      }
      records.push(clean);
    }

    if (!records.length) {
      return res.status(400).json({ mensaje: 'No hay filas válidas para importar', errores: errors });
    }

    // Última aparición por numeroTramite
    const lastByNum = new Map();
    for (const r of records) lastByNum.set(r.numeroTramite, r);
    const deduped = Array.from(lastByNum.values());

    const ops = deduped.map(r => ({
      updateOne: {
        filter: { numeroTramite: r.numeroTramite },
        update: { $set: r },
        upsert: true,
      }
    }));

    const previos = new Map((await Protocolito.find({ numeroTramite: { $in: deduped.map(r => r.numeroTramite) } }).lean())
      .map(p => [p.numeroTramite, p]));
    const result = await Protocolito.bulkWrite(ops);
    for (const r of deduped) {
      const antes = previos.get(r.numeroTramite);
      const cambios = antes ? diffTramite(antes, r) : '';
      if (antes && !cambios) continue;
      await registrar(req, {
        accion: antes ? 'IMPORTAR_ACTUALIZACION_PROTOCOLITO' : 'CREAR_PROTOCOLITO', entidad: 'Protocolito', entidadId: r.numeroTramite, clienteId: antes?.clienteId ?? null,
        detalle: antes ? `Protocolito #${r.numeroTramite} actualizado por importación. ${cambios}` : `Protocolito #${r.numeroTramite} creado por importación — ${r.cliente}`,
      });
    }
    const inserted = result.upsertedCount || 0;
    const updated  = result.modifiedCount || 0;

    return res.json({
      ok: true,
      hoja: sheetName,
      recibidas: aoa.length - 1,
      procesadas: deduped.length,
      insertadas: inserted,
      actualizadas: updated,
      errores: errors,
    });
  } catch (err) {
    console.error('IMPORT ERROR:', err);
    res.status(500).json({ mensaje: 'Error al importar', error: err.message });
  }
});

/* ============================ EXPORT ============================ */
// GET /protocolito/export?format=excel|pdf&from=YYYY-MM-DD&to=YYYY-MM-DD&cliente=...&abogado=...
// routes/protocolitos.js
// GET /protocolito/export?format=excel|pdf&from=YYYY-MM-DD&to=YYYY-MM-DD&cliente=...&abogado=...
router.get('/export', auth, async (req, res) => {
  try {
    const isAdmin = String(req.user?.role || req.user?.rol || '').toUpperCase() === 'ADMIN';
    // deps locales para no tocar el resto del archivo
    const PDFDocument = require('pdfkit');
    const dayjs = require('dayjs');
    const XLSX = require('xlsx');
    const path = require('path');
    const fs = require('fs');

    // 👇 AJUSTA si tu require ya está arriba del archivo
    const Recibo = require('../models/Recibo');
    const ReciboLink = require('../models/ReciboLink');

    const { format = 'excel', from, to, cliente, abogado } = req.query;

    // ---- Filtro ----
    const filter = {};
    if (from || to) {
      filter.fecha = {};
      if (from) filter.fecha.$gte = dayjs(from).startOf('day').toDate();
      if (to)   filter.fecha.$lte = dayjs(to).endOf('day').toDate();
    }
    if (cliente) filter.cliente = { $regex: String(cliente).trim(), $options: 'i' };
    if (abogado) filter.abogado = { $regex: String(abogado).trim(), $options: 'i' };

    // ---- Datos ----
    const docs = await Protocolito.find(filter)
      .collation({ locale: 'es', numericOrdering: true })
      .sort({ numeroTramite: 1 })
      .lean();

    const rows = docs.map(d => ({
      numeroTramite: d.numeroTramite ?? '',
      volumen: d.volumen ?? '',               // ✅ NUEVO
      tipoTramite: d.tipoTramite ?? '',
      cliente: d.cliente ?? '',
      fecha: d.fecha ? dayjs(d.fecha).format('DD/MM/YYYY') : '',
      abogado: d.abogado ?? '',
      observaciones: d.observaciones ?? '',
    }));

    const filenameBase = `protocolito_${dayjs().format('YYYYMMDD_HHmm')}`;

    // Volumen vigente y trámites que faltan para cambiar — mismo cálculo que
    // ya usa el contador en vivo de la pantalla (computeVolumenActual).
    const volInfoReporte = await computeVolumenActual();

    // ===================== VINCULAR RECIBOS (SIN protocolitoId) =====================
    const numerosNum = docs.map(d => Number(d.numeroTramite)).filter(Number.isFinite);
    const numerosStr = numerosNum.map(n => String(n));

    const toMoney = (v) => {
      if (v == null) return 0;
      if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
      const n = Number(String(v).replace(/[^0-9.-]/g, ''));
      return Number.isFinite(n) ? n : 0;
    };

    const getReciboAmount = (r) => {
      // en tu schema existe totalPagado (y a veces en código usan total)
      return toMoney(r.total) || toMoney(r.totalPagado) || 0;
    };

    // A) recibos directos por control (= numeroTramite)
    const recibosDirectos = numerosStr.length
      ? await Recibo.find({
          estatus: { $ne: 'Cancelado' },
          tipoTramite: 'Protocolito',
          control: { $in: numerosStr },
        })
          .select('_id control total totalPagado estatus')
          .lean()
      : [];

    // B) recibos linkeados por ReciboLink (reciboId -> control)
    const links = numerosNum.length
      ? await ReciboLink.find({ control: { $in: numerosNum } })
          .select('reciboId control')
          .lean()
      : [];

    const linkedIds = [...new Set(links.map(l => String(l.reciboId)).filter(Boolean))];

    const recibosLinkeados = linkedIds.length
      ? await Recibo.find({
          _id: { $in: linkedIds },
          estatus: { $ne: 'Cancelado' },
        })
          .select('_id total totalPagado estatus tipoTramite control')
          .lean()
      : [];

    // dedupe por _id
    const recibosById = new Map();
    for (const r of [...recibosDirectos, ...recibosLinkeados]) {
      recibosById.set(String(r._id), r);
    }
    const recibos = Array.from(recibosById.values());

    // mapa tramite(control) -> abogado
    const tramiteToAbogado = new Map();
    for (const d of docs) {
      const ctrl = String(Number(d.numeroTramite));
      const ab = String(d.abogado || '—').trim() || '—';
      tramiteToAbogado.set(ctrl, ab);
    }

    // resumen inicial (conteo de trámites)
    const resumen = {}; // key=ABOGADO_UPPER -> { abogado, tramites, total }
    for (const d of docs) {
      const ab = String(d.abogado || '—').trim() || '—';
      const key = ab.toUpperCase();
      if (!resumen[key]) resumen[key] = { abogado: ab, tramites: 0, total: 0 };
      resumen[key].tramites += 1;
    }

    // links por reciboId: reciboId -> [controls]
    const linksByReciboId = new Map();
    for (const l of links) {
      const rid = String(l.reciboId);
      if (!linksByReciboId.has(rid)) linksByReciboId.set(rid, []);
      linksByReciboId.get(rid).push(Number(l.control));
    }

    // sumar dinero por abogado
    for (const r of recibos) {
      const rid = String(r._id);
      const amount = getReciboAmount(r);
      if (amount <= 0) continue;

      let controls = (linksByReciboId.get(rid) || [])
        .filter(Number.isFinite)
        .map(n => String(n));

      // fallback directo por Recibo.control
      if (!controls.length && r.control != null) {
        const c = String(r.control).trim();
        if (tramiteToAbogado.has(c)) controls = [c];
      }

      if (!controls.length) continue;

      // si un recibo está ligado a varios trámites, repartimos para no inflar
      const portion = amount / controls.length;

      for (const c of controls) {
        const ab = tramiteToAbogado.get(c);
        if (!ab) continue;
        const key = ab.toUpperCase();
        if (!resumen[key]) resumen[key] = { abogado: ab, tramites: 0, total: 0 };
        resumen[key].total += portion;
      }
    }

    const tablaResumen = Object.values(resumen).sort(
      (a, b) => b.tramites - a.tramites || a.abogado.localeCompare(b.abogado, 'es')
    );

    // =========================== PDF ===========================
    if (String(format).toLowerCase() === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.pdf"`);

      const doc = new PDFDocument({ margin: 36 });
      doc.pipe(res);

      // --- buscar logo (png/jpg) en ubicaciones típicas ---
      const LOGO_CANDIDATES = [
        path.join(__dirname, '..', '..', 'frontend', 'public', 'logo-n17.png'),
        path.join(__dirname, '..', '..', 'frontend', 'public', 'logo.png'),
        path.join(process.cwd(), 'frontend', 'public', 'logo.png'),
      ];
      const LOGO_PATH = LOGO_CANDIDATES.find(p => { try { return fs.existsSync(p); } catch { return false; } });

      // --- Config de página ---
      const PAGE = {
        left: doc.page.margins.left,
        right: doc.page.width - doc.page.margins.right,
        top: doc.page.margins.top,
        bottom: doc.page.height - doc.page.margins.bottom,
        width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
      };

      // Columnas (porcentajes que suman 100%)
      const COLS = [
        { key: 'numeroTramite', title: '# Trámite', width: Math.round(PAGE.width * 0.10) },
        { key: 'tipoTramite',   title: 'Tipo',      width: Math.round(PAGE.width * 0.16) },
        { key: 'cliente',       title: 'Cliente',   width: Math.round(PAGE.width * 0.30) },
        { key: 'fecha',         title: 'Fecha',     width: Math.round(PAGE.width * 0.12) },
        { key: 'abogado',       title: 'Abogado',   width: Math.round(PAGE.width * 0.16) },
        { key: 'volumen',       title: 'Vol.',      width: Math.round(PAGE.width * 0.05) },
        { key: 'observaciones', title: 'Observ.',   width: PAGE.width }, // se corrige abajo
      ];
      const sumExceptLast = COLS.slice(0, -1).reduce((a, c) => a + c.width, 0);
      COLS[COLS.length - 1].width = PAGE.width - sumExceptLast;

      const PADDING_X = 4;
      const HEADER_H = 18;
      const CELL_FONT_SIZE = 9;
      const HEADER_FONT_SIZE = 9;

      const moneyFmt = (n) =>
        `$${Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

      // ================= Encabezado (logo izq + textos der) =================
      function drawLogoLeft(yStart) {
        const MAX_W = Math.min(140, PAGE.width * 0.22);
        const MAX_H = 86;

        try {
          if (LOGO_PATH && fs.existsSync(LOGO_PATH)) {
            const x = PAGE.left;
            const y = yStart + 4;
            doc.image(LOGO_PATH, x, y, { fit: [MAX_W, MAX_H] });
            return { top: yStart, height: MAX_H + 8, bandWidth: MAX_W };
          }
        } catch (e) {
          console.warn('[PDF] No se pudo cargar el logo:', e?.message);
        }
        return { top: yStart, height: 0, bandWidth: MAX_W };
      }

      function drawPageHeader() {
        const TITLE_SIZE = 20;
        const SUB_SIZE   = 11;

        const logo = drawLogoLeft(PAGE.top);

        const gap = 14;
        const xRight = PAGE.left + logo.bandWidth + gap;
        const wRight = PAGE.right - xRight;

        let yRight = PAGE.top + 14;
        doc.fillColor('black')
          .fontSize(TITLE_SIZE)
          .text('Reporte Protocolito', xRight, yRight, { width: wRight, align: 'left' });

        const titleBottom = doc.y + 2;
        const accentW = Math.min(90, wRight * 0.25);
        doc.moveTo(xRight, titleBottom).lineTo(xRight + accentW, titleBottom)
          .lineWidth(2).strokeColor('#999').stroke();
        doc.strokeColor('black').lineWidth(1);

        yRight = titleBottom + 6;

        // Volumen vigente + trámites que faltan para cambiar de volumen —
        // recuadro sólido negro con texto blanco a propósito: esta hoja se
        // imprime en blanco y negro, así que el color no sirve para
        // resaltar — un bloque negro sí sobrevive cualquier impresora y es
        // imposible de pasar por alto.
        const volTxt = `Volumen ${volInfoReporte.volumenActual}  —  Faltan ${volInfoReporte.faltan} trámite${volInfoReporte.faltan === 1 ? '' : 's'} para cambiar de volumen`;
        const VOL_BOX_FONT = 14;
        const VOL_BOX_PAD_X = 10;
        const VOL_BOX_PAD_Y = 7;
        doc.fontSize(VOL_BOX_FONT).font('Helvetica-Bold');
        const volTxtH = doc.heightOfString(volTxt, { width: wRight - VOL_BOX_PAD_X * 2 });
        const volBoxH = volTxtH + VOL_BOX_PAD_Y * 2;
        doc.rect(xRight, yRight, wRight, volBoxH).fill('#000');
        doc.fillColor('#fff').text(volTxt, xRight + VOL_BOX_PAD_X, yRight + VOL_BOX_PAD_Y, {
          width: wRight - VOL_BOX_PAD_X * 2,
        });
        doc.fillColor('#000').font('Helvetica');
        yRight = yRight + volBoxH + 8;

        const filtroTxt1 = [
          from ? `Desde: ${dayjs(from).format('DD/MM/YYYY')}` : null,
          to   ? `Hasta: ${dayjs(to).format('DD/MM/YYYY')}`   : null,
        ].filter(Boolean).join('   |   ');

        const filtroTxt2 = [
          cliente ? `Cliente: ${cliente}` : null,
          abogado ? `Abogado: ${abogado}` : null,
        ].filter(Boolean).join('   |   ');

        const emitido = `Emitido: ${dayjs().format('DD/MM/YYYY HH:mm')}`;

        doc.fontSize(SUB_SIZE).fillColor('#666');
        if (filtroTxt1) { doc.text(filtroTxt1, xRight, yRight, { width: wRight }); yRight = doc.y + 2; }
        if (filtroTxt2) { doc.text(filtroTxt2, xRight, yRight, { width: wRight }); yRight = doc.y + 2; }
        doc.fillColor('#888').text(emitido, xRight, yRight, { width: wRight });

        const textBottom = doc.y;
        const headerBottom = Math.max(PAGE.top + logo.height, textBottom) + 12;

        doc.moveTo(PAGE.left, headerBottom).lineTo(PAGE.right, headerBottom)
          .lineWidth(0.8).strokeColor('#bbb').stroke();
        doc.strokeColor('black').lineWidth(1);

        return headerBottom + 8;
      }

      // --- Header de tabla ---
      function drawTableHeader(y) {
        doc.fontSize(HEADER_FONT_SIZE);
        let x = PAGE.left;
        COLS.forEach(col => {
          doc.rect(x, y, col.width, HEADER_H).stroke();
          doc.text(col.title, x + PADDING_X, y + 4, { width: col.width - 2 * PADDING_X, align: 'left' });
          x += col.width;
        });
        return y + HEADER_H;
      }

      // --- cálculo de alto por celda ---
      function cellHeight(text, width) {
        const h = doc.heightOfString(String(text ?? ''), {
          width: width - 2 * PADDING_X,
          align: 'left',
          fontSize: CELL_FONT_SIZE,
        });
        return Math.max(h + 6, 16);
      }

      // --- dibujar fila con salto de página si es necesario ---
      function drawRow(y, row) {
        doc.fontSize(CELL_FONT_SIZE);
        const rowH = Math.max(...COLS.map(col => cellHeight(row[col.key], col.width)));
        if (y + rowH > PAGE.bottom) {
          doc.addPage();
          const yHeader = drawPageHeader();
          y = drawTableHeader(yHeader + 8);
        }
        let x = PAGE.left;
        COLS.forEach(col => {
          doc.rect(x, y, col.width, rowH).stroke();
          doc.text(String(row[col.key] ?? ''), x + PADDING_X, y + 3, {
            width: col.width - 2 * PADDING_X,
            align: 'left',
          });
          x += col.width;
        });
        return y + rowH;
      }

      // ✅ NUEVO: Resumen/Contabilidad con TABLA (manteniendo tu estilo)
      function drawResumenContabilidad(yStart) {
        const totalTramites = rows.length;
        const estimado = 120 + (tablaResumen.length * 18);
        if (yStart + estimado > PAGE.bottom) {
          doc.addPage();
          yStart = drawPageHeader();
        }

        // Separador
        doc.moveTo(PAGE.left, yStart).lineTo(PAGE.right, yStart)
          .lineWidth(0.8).strokeColor('#bbb').stroke();
        doc.strokeColor('black').lineWidth(1);

        let y = yStart + 10;

        doc.fontSize(12).fillColor('#000')
          .text('Resumen / Contabilidad', PAGE.left, y, { width: PAGE.width, align: 'left' });

        y = doc.y + 6;
        doc.fontSize(10).fillColor('#333')
          .text(`Total de trámites exportados: ${totalTramites}`, PAGE.left, y, { width: PAGE.width });

        // ---- Tabla resumen ----
        y = doc.y + 10;

        const TCOLS = [
          { key: 'abogado',  title: 'Abogado',      width: Math.round(PAGE.width * 0.55) },
          { key: 'tramites', title: '# Trámites',   width: Math.round(PAGE.width * 0.15) },
          { key: 'total',    title: 'Total Recibos', width: PAGE.width }, // corrige abajo
        ];
        const sumT = TCOLS.slice(0, -1).reduce((a, c) => a + c.width, 0);
        TCOLS[TCOLS.length - 1].width = PAGE.width - sumT;

        // header tabla
        doc.fontSize(9).fillColor('#000');
        let x = PAGE.left;
        TCOLS.forEach(c => {
          doc.rect(x, y, c.width, HEADER_H).stroke();
          doc.text(c.title, x + PADDING_X, y + 4, { width: c.width - 2 * PADDING_X });
          x += c.width;
        });
        y += HEADER_H;

        // filas tabla
        doc.fontSize(9);
        tablaResumen.forEach(r => {
          const rowData = {
            abogado: r.abogado,
            tramites: String(r.tramites),
            total: moneyFmt(r.total),
          };

          const rowH = Math.max(
            ...TCOLS.map(c => {
              const h = doc.heightOfString(String(rowData[c.key] ?? ''), {
                width: c.width - 2 * PADDING_X,
                align: 'left',
              });
              return Math.max(h + 6, 16);
            })
          );

          if (y + rowH > PAGE.bottom) {
            doc.addPage();
            const yHeader = drawPageHeader();
            y = yHeader + 8;

            // re-draw header de tabla en nueva página
            let xx = PAGE.left;
            TCOLS.forEach(c => {
              doc.rect(xx, y, c.width, HEADER_H).stroke();
              doc.text(c.title, xx + PADDING_X, y + 4, { width: c.width - 2 * PADDING_X });
              xx += c.width;
            });
            y += HEADER_H;
          }

          let xx = PAGE.left;
          TCOLS.forEach(c => {
            doc.rect(xx, y, c.width, rowH).stroke();
            doc.text(String(rowData[c.key] ?? ''), xx + PADDING_X, y + 3, {
              width: c.width - 2 * PADDING_X,
              align: 'left',
            });
            xx += c.width;
          });
          y += rowH;
        });

        // total general
        const totalGeneral = tablaResumen.reduce((a, r) => a + Number(r.total || 0), 0);
        y += 10;
        doc.fontSize(10).fillColor('#000')
          .text(`TOTAL GENERAL RECIBOS: ${moneyFmt(totalGeneral)}`, PAGE.left, y, { width: PAGE.width });

        return doc.y;
      }

      // --- Render ---
      const headerBottomY = drawPageHeader();
      let y = drawTableHeader(headerBottomY);
      rows.forEach(r => { y = drawRow(y, r); });

      // resumen al final, con tabla + dinero — solo visible para ADMIN
      if (isAdmin) {
        y = drawResumenContabilidad(y + 8);
      }

      doc.end();
      return;
    }

    // =========================== EXCEL ===========================
    const wb = XLSX.utils.book_new();

    // Hoja 1: listado protocolitos
    const header = ['# Trámite', 'Volumen', 'Tipo', 'Cliente', 'Fecha', 'Abogado', 'Observ.'];
    const aoa = [header, ...rows.map(r => [
      r.numeroTramite, r.volumen, r.tipoTramite, r.cliente, r.fecha, r.abogado, r.observaciones
    ])];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, 'Protocolito');

    // Hoja 2: resumen contable — solo visible para ADMIN
    if (isAdmin) {
      const ws2 = XLSX.utils.aoa_to_sheet([
        ['Abogado', '# Trámites', 'Total Recibos'],
        ...tablaResumen.map(r => [r.abogado, r.tramites, Number(r.total || 0)]),
      ]);
      XLSX.utils.book_append_sheet(wb, ws2, 'Resumen');
    }

    // Hoja "Info": volumen vigente + trámites que faltan para cambiar. Va AL
    // FINAL a propósito — /import lee wb.SheetNames[0], que debe seguir
    // siendo "Protocolito" para que reimportar un archivo ya exportado no
    // se rompa.
    const volTxtXlsx = `Volumen ${volInfoReporte.volumenActual} — Faltan ${volInfoReporte.faltan} trámite${volInfoReporte.faltan === 1 ? '' : 's'} para cambiar de volumen`;
    const wsInfo = XLSX.utils.aoa_to_sheet([[volTxtXlsx]]);
    XLSX.utils.book_append_sheet(wb, wsInfo, 'Info');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.xlsx"`);
    return res.send(buf);

  } catch (err) {
    console.error('EXPORT PROTOCOLITO ERROR:', err);
    res.status(500).json({ mensaje: 'Error al exportar', detalle: err?.message });
  }
});









/* ===================== ENTREGA (estatus de entrega) ===================== */
/**
 * GET /protocolito/:id/entrega-info
 * Devuelve datos para el modal de entrega: cliente, número y teléfono (si existe).
 * El teléfono se busca en la colección Cliente por nombre (coincidencia exacta
 * y, como respaldo, por regex insensible a mayúsculas) priorizando los más recientes.
 */
router.get('/:id/entrega-info', async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await Protocolito.findById(id).lean();
    if (!doc) return res.status(404).json({ mensaje: 'Trámite no encontrado' });

    let telefono = '';
    if (doc.cliente) {
      // 1) intento exacto
      let cli = await Cliente.findOne({ nombre: doc.cliente })
        .sort({ hora_llegada: -1, createdAt: -1 })
        .lean();

      // 2) respaldo: regex i si no hubo match exacto
      if (!cli) {
        cli = await Cliente.findOne({ nombre: { $regex: `^${doc.cliente}$`, $options: 'i' } })
          .sort({ hora_llegada: -1, createdAt: -1 })
          .lean();
      }

      telefono =
        cli?.numero_telefono ||
        cli?.telefono ||
        cli?.celular ||
        '';
    }

    return res.json({
      cliente: doc.cliente || '',
      numeroTramite: doc.numeroTramite || '',
      telefono,
      estatus_entrega: doc.estatus_entrega || 'Pendiente',
      fecha_entrega: doc.fecha_entrega || null,
      notas: doc.notas || ''
    });
  } catch (err) {
    console.error('ENTREGA-INFO ERROR:', err);
    return res.status(500).json({ mensaje: 'Error al obtener información de entrega' });
  }
});

/**
 * POST /protocolito/:id/entregar
 * Marca el trámite como ENTREGADO y guarda fecha_entrega.
 * Opcional: actualiza el teléfono del Cliente si se envía.
 * body: { telefono?: string, notas?: string }
 */
router.post('/:id/entregar', auth, bloquearSiDeshabilitado, async (req, res) => {
  try {
    const { id } = req.params;
    const { telefono, notas } = req.body || {};

    const updated = await Protocolito.findByIdAndUpdate(
      id,
      {
        estatus_entrega: 'Entregado',
        fecha_entrega: new Date(),
        ...(typeof notas === 'string' ? { notas } : {})
      },
      { new: true }
    ).lean();

    if (!updated) return res.status(404).json({ mensaje: 'Trámite no encontrado' });

    // Si nos mandan teléfono, lo intentamos guardar en el registro del cliente
    if (telefono && updated.cliente) {
      await Cliente.updateOne(
        { nombre: updated.cliente },
        { $set: { numero_telefono: telefono } }
      ).collation({ locale: 'es', strength: 2 }).catch(() => {}); // no interrumpir si falla
    }

    await registrar(req, {
      accion: 'ENTREGAR_PROTOCOLITO', entidad: 'Protocolito', entidadId: updated.numeroTramite, clienteId: updated.clienteId,
      detalle: `Protocolito #${updated.numeroTramite} marcado como entregado${telefono ? `; teléfono del cliente: ${telefono}` : ''}${notas ? `; notas: ${notas}` : ''}`,
    });

    return res.json({
      ok: true,
      estatus_entrega: updated.estatus_entrega,
      fecha_entrega: updated.fecha_entrega,
      notas: updated.notas || ''
    });
  } catch (err) {
    console.error('ENTREGAR ERROR:', err);
    return res.status(500).json({ mensaje: 'No se pudo marcar como entregado' });
  }
});

/**
 * (Opcional) Revertir entrega si te sirve en alguna ocasión:
 * POST /protocolito/:id/revertir-entrega
 */
// router.post('/:id/revertir-entrega', async (req, res) => {
//   try {
//     const { id } = req.params;
//     const updated = await Protocolito.findByIdAndUpdate(
//       id,
//       { estatus_entrega: 'Pendiente', fecha_entrega: null },
//       { new: true }
//     ).lean();
//     if (!updated) return res.status(404).json({ mensaje: 'Trámite no encontrado' });
//     return res.json({ ok: true, estatus_entrega: updated.estatus_entrega });
//   } catch (err) {
//     console.error('REVERTIR ENTREGA ERROR:', err);
//     return res.status(500).json({ mensaje: 'No se pudo revertir la entrega' });
//   }
// });



// POST /protocolito/:id/justificante
router.post('/:id/justificante', auth, bloquearSiDeshabilitado, async (req, res) => {
  try {
    const { id } = req.params;
    const { motivo } = req.body;
    const usuario =
      (req.user?.nombre || req.user?.name || req.user?.username || 'Sistema');

    if (!motivo || !motivo.trim()) {
      return res.status(400).json({ mensaje: 'El motivo es requerido' });
    }

    const doc = await Protocolito.findByIdAndUpdate(
      id,
      {
        $set: {
          estatus_recibo: 'JUSTIFICADO',
          justificante_text: motivo.trim(),
          justificante_by: usuario,
          justificante_at: new Date()
        }
      },
      { new: true }
    );

    if (!doc) return res.status(404).json({ mensaje: 'Trámite no encontrado' });
    await registrar(req, {
      accion: 'JUSTIFICAR_PROTOCOLITO', entidad: 'Protocolito', entidadId: doc.numeroTramite, clienteId: doc.clienteId,
      detalle: `Justificante capturado en el Protocolito #${doc.numeroTramite}: ${motivo.trim().slice(0, 300)}`,
    });
    res.json({ ok: true, data: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ mensaje: 'Error al guardar justificante' });
  }
});



// ─────────────────────────────────────────────────────────────────────────────
// GET /api/Protocolito/:protocolitoId/plantilla/:plantillaId
// Genera el Word dinámico consultando el trámite en BD.
// ─────────────────────────────────────────────────────────────────────────────
router.get('/:protocolitoId/plantilla/:plantillaId', async (req, res) => {
  const { protocolitoId, plantillaId } = req.params;

  console.log(`[DOCX] ── Solicitud recibida ──────────────────────────`);
  console.log(`[DOCX] protocolitoId: ${protocolitoId}`);
  console.log(`[DOCX] plantillaId:   ${plantillaId}`);

  // 1. Validar plantilla
  const plantilla = MANIFIESTO_PLANTILLAS.find(p => p.id === plantillaId);
  if (!plantilla) {
    console.error(`[DOCX] ERROR: Plantilla no encontrada en MANIFIESTO: ${plantillaId}`);
    return res.status(404).json({ ok: false, msg: `Plantilla '${plantillaId}' no encontrada` });
  }

  // 2. Consultar trámite en BD
  let tramite;
  try {
    tramite = await Protocolito.findById(protocolitoId).lean();
  } catch (e) {
    console.error(`[DOCX] ERROR al consultar BD:`, e.message);
    return res.status(400).json({ ok: false, msg: 'ID de trámite inválido' });
  }
  if (!tramite) {
    console.error(`[DOCX] ERROR: Trámite no encontrado en BD: ${protocolitoId}`);
    return res.status(404).json({ ok: false, msg: 'Trámite no encontrado en la base de datos' });
  }

  console.log(`[DOCX] trámite recibido:  ${tramite.tipoTramite}`);
  console.log(`[DOCX] número:            ${tramite.numeroTramite}`);
  console.log(`[DOCX] volumen:           ${tramite.volumen}`);
  console.log(`[DOCX] abogado:           ${tramite.abogado}`);
  console.log(`[DOCX] fecha almacenada en trámite: ${tramite.fecha}`);

  // 3. Verificar que existe el archivo fuente (tolerante a NFC/NFD en Windows)
  const srcPath = resolveFilePath(PLANTILLAS_DIR, plantilla.file);
  if (!fs.existsSync(srcPath)) {
    console.error(`[DOCX] ERROR: Archivo no existe: ${srcPath}`);
    return res.status(404).json({ ok: false, msg: 'Archivo de plantilla no encontrado en el servidor' });
  }
  console.log(`[DOCX] plantilla usada:   ${srcPath}`);

  // 4. Construir variables y generar DOCX
  const escrituraData = {
    numeroControl: tramite.numeroTramite,
    volumen:       tramite.volumen != null ? String(tramite.volumen) : '',
    abogado:       tramite.abogado  || '',
    tipoTramite:   tramite.tipoTramite || '',
    cliente:       tramite.cliente  || '',
    fecha:         tramite.fecha    || null,
  };

  const variables = buildVariables(escrituraData);
  console.log(`[DOCX] romano:            ${variables.VOLUMEN_ROMANO}`);
  console.log(`[DOCX] iniciales:         ${variables.INICIALES}`);
  console.log(`[DOCX] fecha formateada:  ${variables.FECHA}`);
  console.log(`[DOCX] día:               ${variables.FECHA_DIA}`);
  console.log(`[DOCX] día letras:        ${variables.FECHA_DIA_LETRAS}`);
  console.log(`[DOCX] mes:               ${variables.FECHA_MES}`);
  console.log(`[DOCX] año:               ${variables.FECHA_ANIO}`);
  console.log(`[DOCX] año letras:        ${variables.FECHA_ANIO_LETRAS}`);
  console.log(`[DOCX] fecha final generada: el día ${variables.FECHA_DIA} (${variables.FECHA_DIA_LETRAS}) del mes de ${variables.FECHA_MES} del año ${variables.FECHA_ANIO} (${variables.FECHA_ANIO_LETRAS})`);

  try {
    // generarDocx resuelve internamente PlantillasTemplate/ → Plantillas/ automáticamente
    const buffer  = generarDocx(srcPath, variables);
    const outName = `${plantilla.label}_Tramite${tramite.numeroTramite}.docx`;
    console.log(`[DOCX] archivo generado:  ${outName} (${buffer.length} bytes)`);
    console.log(`[DOCX] ✅ Enviando respuesta`);

    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(outName)}"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.send(buffer);
  } catch (err) {
    console.error(`[DOCX] ERROR generando DOCX:`, err.message);
    res.status(500).json({ ok: false, msg: 'Error al generar el documento', detail: err.message });
  }
});

module.exports = router;
