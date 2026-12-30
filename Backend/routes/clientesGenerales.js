const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const mongoose = require('mongoose');

const DIR_EXPEDIENTES = path.join(__dirname, '..', 'ExpedientesDigitales'); // la misma que expedienteDigital.js

const Cliente = require('../models/Cliente');
const ClienteGeneral = require('../models/ClienteGeneral');
const ExpedienteCambio = require('../models/ExpedienteCambio');
const Compareciente = require('../models/Compareciente');
const Beneficiario = require('../models/Beneficiario');
const { CAMPOS_RIESGO, puedeVerRiesgo, sinRiesgo, pendientesRiesgo, gradoDe } = require('../utils/riesgoCliente');
const generarHTMLCuestionario = require('../pdf-templates/generarHTMLCuestionario');
const ExpedienteDocumento = require('../models/ExpedienteDocumento');
const comparecientes = require('../utils/compareciente');
const { leerMotivo, diferencias, revisionPendiente } = require('../utils/historialExpediente');
const { puedeEditarExpediente, MENSAJE_SIN_PERMISO, rolDe } = require('../utils/accesoExpediente');

const puppeteer = require('puppeteer');
const generarHTMLDatosGenerales = require('../pdf-templates/generarHTMLDatosGenerales');
const auth = require('../middleware/auth');
const { generalesAnteriores } = require('../utils/clientesRepetidos');
const { registrar } = require('../utils/bitacora');
const { CAMPOS_COMPLEMENTO, camposFaltantes, erroresFormato, componerDerivados, pendientesBC, limpiarBeneficiarios } = require('../utils/expedienteIdentificacion');

// Campos que exigía la captura anterior. Se siguen validando cuando la petición
// no trae tipo_persona (pantalla anterior todavía en uso).
const CAMPOS_LEGACY = ['nombre_completo', 'fecha_nacimiento', 'ocupacion', 'estado_civil', 'domicilio', 'colonia', 'telefono_principal', 'correo_electronico', 'curp', 'rfc'];

function validarPersona(p) {
  if (!p.tipo_persona) {
    return CAMPOS_LEGACY.filter((c) => !String(p[c] || '').trim()).map((c) => `Falta ${c}`);
  }
  // lo que completa el abogado se avisa en el expediente, no impide guardar
  return [...camposFaltantes(p, { soloBasicos: true }).map((f) => `Falta ${f}`), ...erroresFormato(p)];
}

// Registro como lo consume el frontend: incluye lo que le falta al expediente.
const conFaltantes = (r) => {
  const o = r.toObject();
  const faltantes = camposFaltantes(o);
  const basicos = new Set(camposFaltantes(o, { soloBasicos: true }));
  return { ...o, faltantes, faltantes_complemento: faltantes.filter((f) => !basicos.has(f)), bc_pendientes: pendientesBC(o), riesgo_pendientes: pendientesRiesgo(o), grado_efectivo: gradoDe(o), revision_pendiente: !o.dado_de_baja && revisionPendiente(o) };
};

const movimiento = (req, registro, datos) => ({
  personaId: String(registro._id),
  clienteId: registro.clienteId,
  personaNombre: registro.nombre_completo,
  usuarioId: req.user?.id != null ? Number(req.user.id) : null,
  usuarioNombre: req.user?.nombre || '',
  ...datos,
});

// Carga el registro y verifica el candado. Responde y devuelve null si no pasa.
async function cargarEditable(req, res) {
  const registro = await ClienteGeneral.findById(req.params.id);
  if (!registro) { res.status(404).json({ message: 'Registro no encontrado.' }); return null; }
  if (!(await puedeEditarExpediente(req.user, registro.clienteId))) {
    res.status(403).json({ message: MENSAJE_SIN_PERMISO });
    return null;
  }
  return registro;
}

// Consulta: requiere sesión. Abogados y asistentes solo ven clientes de su
// equipo; los demás roles consultan todos. Responde y devuelve false si no pasa.
async function puedeConsultar(req, res, clienteId) {
  if (!['ABOGADO', 'ASISTENTE'].includes(rolDe(req.user)) || (await puedeEditarExpediente(req.user, clienteId))) return true;
  res.status(403).json({ message: 'Este cliente no está asignado a usted ni a su equipo.' });
  return false;
}

/* ── Solicitante del instrumento (art. 13) ── */
router.get('/compareciente/:clienteId', auth, async (req, res) => {
  try {
    const clienteId = Number(req.params.clienteId);
    if (!(await puedeConsultar(req, res, clienteId))) return;
    const personas = await comparecientes.personasDe(clienteId);
    const { comp, datos } = await comparecientes.cargar(clienteId, personas);
    const documentos = comp ? await ExpedienteDocumento.find({ clienteId }).lean() : [];
    res.json({
      compareciente: comp,
      datos,
      pendientes: comparecientes.pendientes(comp, datos, documentos),
      puedeEditar: await puedeEditarExpediente(req.user, clienteId),
      personas: personas.map((p) => ({
        id: String(p._id),
        etiqueta: p.tipo_persona === 'MORAL' || p.tipo_persona === 'FIDEICOMISO'
          ? 'Representante de ' + p.nombre_completo
          : p.nombre_completo,
      })),
    });
  } catch (error) {
    res.status(500).json({ message: 'Error al obtener el solicitante', error: error.message });
  }
});

router.get('/compareciente/:clienteId/historial', auth, async (req, res) => {
  try {
    const clienteId = Number(req.params.clienteId);
    if (!(await puedeEditarExpediente(req.user, clienteId))) return res.status(403).json({ message: MENSAJE_SIN_PERMISO });
    const comp = await Compareciente.findOne({ clienteId }).lean();
    if (!comp) return res.json([]);
    res.json(await ExpedienteCambio.find({ personaId: String(comp._id) }).sort({ createdAt: -1 }).lean());
  } catch (error) {
    res.status(500).json({ message: 'Error al obtener el historial', error: error.message });
  }
});

// Alta: quien puede registrar datos generales. Cambios: como cualquier
// expediente (candado y motivo). No hay borrado.
router.put('/compareciente/:clienteId', auth, async (req, res) => {
  try {
    const clienteId = Number(req.params.clienteId);
    if (!(await puedeConsultar(req, res, clienteId))) return;
    if (!(await Cliente.findOne({ _id: clienteId }))) return res.status(404).json({ message: 'Cliente no encontrado.' });
    const previo = await Compareciente.findOne({ clienteId });
    let cambio = { motivo: 'Alta del solicitante', detalle: '' };
    if (previo) {
      if (!(await puedeEditarExpediente(req.user, clienteId))) return res.status(403).json({ message: MENSAJE_SIN_PERMISO });
      cambio = leerMotivo(req.body);
      if (cambio.error) return res.status(400).json({ message: cambio.error });
    }

    const origen = req.body?.origen === 'PERSONA' ? 'PERSONA' : 'OTRA';
    const personas = await comparecientes.personasDe(clienteId);
    const nuevo = { clienteId, origen, personaId: '' };
    for (const c of comparecientes.CAMPOS) nuevo[c] = origen === 'OTRA' ? String(req.body?.[c] || '').trim() : '';
    nuevo.fecha_nacimiento = nuevo.fecha_nacimiento || null;
    if (origen === 'PERSONA') {
      nuevo.personaId = String(req.body?.personaId || '');
      if (!personas.some((p) => String(p._id) === nuevo.personaId)) {
        return res.status(400).json({ message: 'La persona elegida no pertenece a este cliente.' });
      }
    } else {
      if (!nuevo.nombres) return res.status(400).json({ message: 'Escriba al menos el nombre del solicitante.' });
      const errores = erroresFormato({ rfc: nuevo.rfc, curp: nuevo.curp });
      if (errores.length) return res.status(400).json({ message: errores.join('; ') + '.' });
    }

    // el historial guarda los datos resueltos, para conservarlos aunque cambie la persona
    const foto = (comp) => {
      const d = comparecientes.resolver(comp, personas);
      if (!d) return {};
      const { documentosId, nombre_completo, ...resto } = d;
      return resto;
    };
    const antes = previo ? foto(previo.toObject()) : {};
    const doc = previo || new Compareciente({ clienteId });
    doc.set(nuevo);
    await doc.validate();
    const despues = foto(doc.toObject());
    const cambios = previo ? diferencias(antes, despues) : [];
    if (previo && !cambios.length && cambio.motivo !== 'Revisión anual') {
      return res.status(400).json({ message: 'No hay cambios que guardar.' });
    }
    if (previo) doc.ultima_actualizacion = { fecha: new Date(), usuario: req.user?.nombre || '', motivo: cambio.motivo, detalle: cambio.detalle };
    const nombre = comparecientes.resolver(doc.toObject(), personas)?.nombre_completo || '';
    await ExpedienteCambio.create(movimiento(req, { _id: doc._id, clienteId, nombre_completo: nombre }, {
      tipo: previo ? 'ACTUALIZACION' : 'ALTA', motivo: cambio.motivo,
      detalle: cambio.detalle || (previo ? '' : 'Solicitante: ' + nombre), cambios,
    }));
    await doc.save();
    await registrar(req, {
      accion: 'GUARDAR_SOLICITANTE', entidad: 'Compareciente', entidadId: clienteId,
      detalle: 'Solicitante del instrumento del cliente #' + clienteId + ': ' + nombre,
    });
    res.json(doc);
  } catch (error) {
    console.error('Error al guardar el solicitante:', error);
    res.status(500).json({ message: 'Error al guardar el solicitante', error: error.message });
  }
});

// Cuestionario de origen y destino para firma (art. 23 Ter 3)
router.get('/cuestionario/:id', auth, async (req, res) => {
  let browser;
  try {
    if (!puedeVerRiesgo(req.user)) return res.status(403).json({ message: 'Sin permiso.' });
    const registro = await ClienteGeneral.findById(req.params.id);
    if (!registro) return res.status(404).json({ message: 'Registro no encontrado.' });
    if (!(await puedeConsultar(req, res, registro.clienteId))) return;
    browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    const page = await browser.newPage();
    await page.setContent(generarHTMLCuestionario(registro.toObject()), { waitUntil: 'networkidle0' });
    const pdf = await page.pdf({ format: 'A4', printBackground: true, margin: { top: '18mm', right: '15mm', bottom: '18mm', left: '15mm' } });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="cuestionario-' + registro.clienteId + '.pdf"' });
    res.end(pdf);
  } catch (error) {
    console.error('Error al generar el cuestionario:', error);
    res.status(500).json({ message: 'Error al generar el cuestionario', error: error.message });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
});

// Se espera antes de responder, para que la pantalla muestre el grado ya calculado.
// Un error aquí no impide guardar.
function reclasificar() {
  if (require('mongoose').connection.readyState !== 1) return Promise.resolve();
  return require('../pld/pldService').completarAvisos()
    .then(() => require('../utils/consolidado').sincronizarAlertas())
    .catch((e) => console.error('Reclasificación:', e.message));
}

// ¿El usuario en sesión puede modificar los expedientes de este cliente?
router.get('/permiso/:clienteId', auth, async (req, res) => {
  try {
    res.json({ puedeEditar: await puedeEditarExpediente(req.user, Number(req.params.clienteId)) });
  } catch (error) {
    res.status(500).json({ message: 'Error al validar permisos', error: error.message });
  }
});

router.get('/:id/historial', auth, async (req, res) => {
  try {
    const registro = await cargarEditable(req, res);
    if (!registro) return;
    const historial = await ExpedienteCambio.find({ personaId: String(registro._id) }).sort({ createdAt: -1 }).lean();
    res.json(historial);
  } catch (error) {
    res.status(500).json({ message: 'Error al obtener el historial', error: error.message });
  }
});

// Baja y reactivación: ambas exigen motivo escrito
async function cambiarBaja(req, res, darDeBaja) {
  try {
    const motivo = String(req.body?.motivo || '').trim().slice(0, 500);
    if (!motivo) return res.status(400).json({ message: 'Escriba el motivo.' });
    const registro = await cargarEditable(req, res);
    if (!registro) return;
    if (!!registro.dado_de_baja === darDeBaja) {
      return res.status(409).json({ message: darDeBaja ? 'Ya está dado de baja.' : 'El registro no está dado de baja.' });
    }
    const usuario = req.user?.nombre || '';
    registro.dado_de_baja = darDeBaja;
    registro.baja = darDeBaja ? { fecha: new Date(), usuario, motivo } : { fecha: null, usuario: '', motivo: '' };
    registro.ultima_actualizacion = { fecha: new Date(), usuario, motivo: darDeBaja ? 'Baja' : 'Reactivación', detalle: motivo };
    await ExpedienteCambio.create(movimiento(req, registro, {
      tipo: darDeBaja ? 'BAJA' : 'REACTIVACION', motivo: darDeBaja ? 'Baja' : 'Reactivación', detalle: motivo,
    }));
    await registro.save();
    await registrar(req, {
      accion: darDeBaja ? 'BAJA_DATOS_GENERALES' : 'REACTIVAR_DATOS_GENERALES',
      entidad: 'ClienteGeneral',
      entidadId: registro._id,
      detalle: `"${registro.nombre_completo}" (cliente #${registro.clienteId}): ${motivo}`,
    });
    res.json(conFaltantes(registro));
  } catch (error) {
    console.error('Error en baja/reactivación:', error);
    res.status(500).json({ message: 'No se pudo completar la operación', error: error.message });
  }
}
router.post('/:id/baja', auth, (req, res) => cambiarBaja(req, res, true));
router.post('/:id/reactivar', auth, (req, res) => cambiarBaja(req, res, false));

// Generales que esta persona dejó en un registro anterior, para copiarlos y revisarlos
router.get('/anteriores/:clienteId', auth, async (req, res) => {
  try {
    const clienteId = Number(req.params.clienteId);
    if (!(await puedeConsultar(req, res, clienteId))) return;
    const previo = await generalesAnteriores(clienteId);
    if (previo && !puedeVerRiesgo(req.user)) previo.personas = previo.personas.map(sinRiesgo);
    res.json(previo);
  } catch (error) {
    res.status(500).json({ message: 'Error al buscar generales anteriores', error: error.message });
  }
});

// 🔹 Crear uno o varios registros de datos generales
// Espera en el body:
// {
//   "clienteId": 123,
//   "personas": [
//     { nombre_completo, lugar_nacimiento, ... },
//     { ... }
//   ]
// }

function composeLugarNacimiento(ciudad = '', estado = '') {
  const c = String(ciudad || '').trim();
  const e = String(estado || '').trim();

  if (c && e) return `${c}, ${e}`;
  if (c) return c;
  if (e) return e;
  return '';
}

function isCasado(estadoCivil = '') {
  return String(estadoCivil || '').trim() === 'Casado/a';
}

function sanitizeEstadoCivilFields(p = {}) {
  const estadoCivil = String(p.estado_civil || '').trim();

  const doc = { ...p, estado_civil: estadoCivil };

  // ✅ si NO es casado, limpiamos campos extra
  if (!isCasado(estadoCivil)) {
    doc.estado_civil_con_quien = '';
    doc.estado_civil_lugar_fecha = '';
    doc.estado_civil_regimen = '';
  } else {
    // si es casado, normalizamos defaults para que no quede undefined
    doc.estado_civil_con_quien = String(doc.estado_civil_con_quien || '').trim();
    doc.estado_civil_lugar_fecha = String(doc.estado_civil_lugar_fecha || '').trim();
    doc.estado_civil_regimen = String(doc.estado_civil_regimen || '').trim();
  }

  return doc;
}


router.post('/', auth, async (req, res) => {
  // un intento que no se guardó también queda en la bitácora, con el motivo
  const responder = res.json.bind(res);
  res.json = (cuerpo) => {
    if (res.statusCode >= 400) {
      Promise.resolve(registrar(req, {
        accion: 'FALLO_DATOS_GENERALES',
        entidad: 'ClienteGeneral',
        entidadId: req.body?.clienteId,
        detalle: `NO se guardaron los datos generales del cliente #${req.body?.clienteId ?? '—'}: ${cuerpo?.message || 'error'}`,
      })).catch(() => {});
    }
    return responder(cuerpo);
  };
  try {
    const { clienteId, personas } = req.body;

    if (!clienteId || !Array.isArray(personas) || personas.length === 0) {
      return res.status(400).json({ message: 'clienteId y al menos una persona son obligatorios.' });
    }

    // Verificar que el cliente exista y que su estado sea Asignado o Finalizado
    const cliente = await Cliente.findOne({ _id: clienteId });

    if (!cliente) {
      return res.status(404).json({ message: 'Cliente no encontrado.' });
    }

    // abogados y asistentes solo registran clientes de su equipo
    if (['ABOGADO', 'ASISTENTE'].includes(rolDe(req.user)) && !(await puedeEditarExpediente(req.user, clienteId))) {
      return res.status(403).json({ message: 'Este cliente no está asignado a usted ni a su equipo.' });
    }

    if (!['Asignado', 'Finalizado'].includes(cliente.estado)) {
      return res.status(400).json({
        message: 'Solo se pueden registrar datos generales para clientes Asignados o Finalizados.',
      });
    }

    for (let i = 0; i < personas.length; i++) {
      const errores = validarPersona(personas[i] || {});
      if (errores.length) {
        return res.status(400).json({ message: `Persona ${i + 1}: ${errores.join('; ')}.` });
      }
    }

    // Agregar el clienteId a cada persona
    const docs = personas.map((original) => {
      const p = puedeVerRiesgo(req.user) ? original : sinRiesgo(original);
      const { _id, ultima_actualizacion, dado_de_baja, baja, ...datos } = sanitizeEstadoCivilFields(p);
      const base = datos.tipo_persona
        ? componerDerivados(datos)
        : { ...datos, lugar_nacimiento: datos.lugar_nacimiento || composeLugarNacimiento(datos.lugar_nacimiento_ciudad, datos.lugar_nacimiento_estado) };
      base.beneficiarios_controladores = limpiarBeneficiarios(base.beneficiarios_controladores).map(({ _id: _omitido, ...b }) => b);
      // las fechas vacías se guardan como null
      if (!base.fecha_nacimiento) base.fecha_nacimiento = null;
      if (!base.fecha_constitucion) base.fecha_constitucion = null;
      if (base.representante && !base.representante.fecha_nacimiento) base.representante = { ...base.representante, fecha_nacimiento: null };
      return { ...base, clienteId };
    });

    const creados = await ClienteGeneral.insertMany(docs);
    // primer movimiento del historial de cada expediente
    await ExpedienteCambio.insertMany(creados.map((c) => movimiento(req, c, { tipo: 'ALTA', motivo: 'Alta del expediente' })))
      .catch((e) => console.error('HISTORIAL ALTA ERROR:', e));

    await registrar(req, {
      accion: 'CREAR_DATOS_GENERALES',
      entidad: 'ClienteGeneral',
      entidadId: clienteId,
      detalle: `Datos generales creados para cliente #${clienteId} (${creados.length} persona${creados.length === 1 ? '' : 's'})`,
    });

    await reclasificar();
    res.status(201).json(puedeVerRiesgo(req.user) ? creados : creados.map((c) => sinRiesgo(c.toObject ? c.toObject() : c)));
  } catch (error) {
    console.error('Error al crear datos generales:', error);
    res.status(500).json({ message: 'Error al crear datos generales', error: error.message });
  }
});

// ── Foto del cliente (opcional) ───────────────────────────────────────────────
// La de la persona se guarda como "Foto del cliente" (no cuenta como identificación);
// la de un Beneficiario Controlador es su "Identificación" en el expediente
// digital del cliente. La puede subir quien registra datos generales (también
// recepción y protocolito, que no tienen acceso al expediente digital).
const subirFoto = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } }).single('foto');

// tipo real por los primeros bytes; no se confía en el nombre ni el mimetype
function tipoImagen(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf[0] === 0x89 && buf.slice(1, 4).toString('ascii') === 'PNG') return { mime: 'image/png', ext: 'png' };
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

router.post('/:id/identificacion', auth, (req, res) => {
  subirFoto(req, res, async (errorSubida) => {
    let ruta = '';
    try {
      if (errorSubida) {
        return res.status(400).json({ message: errorSubida.code === 'LIMIT_FILE_SIZE' ? 'La foto debe pesar máximo 10 MB.' : 'No se pudo procesar la foto.' });
      }
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Registro no encontrado.' });
      const registro = await ClienteGeneral.findById(req.params.id);
      if (!registro || registro.dado_de_baja) return res.status(404).json({ message: 'Registro no encontrado.' });
      if (!(await puedeConsultar(req, res, registro.clienteId))) return;
      const tipo = req.file && tipoImagen(req.file.buffer);
      if (!tipo) return res.status(400).json({ message: 'La foto debe ser una imagen JPG, PNG o WEBP.' });

      // la foto puede ser de la persona o de uno de sus Beneficiarios Controladores
      const bcId = String(req.body?.beneficiarioId || '');
      const bc = bcId ? (registro.beneficiarios_controladores || []).find((b) => String(b._id) === bcId) : null;
      if (bcId && !bc) return res.status(404).json({ message: 'Beneficiario Controlador no encontrado.' });
      const personaNombre = bc
        ? `${[bc.nombres, bc.primer_apellido, bc.segundo_apellido].filter(Boolean).join(' ') || 'Sin nombre'} (Benef. Controlador)`
        : registro.nombre_completo || '';

      const carpeta = `c${registro.clienteId}`;
      const archivo = `${crypto.randomUUID()}.${tipo.ext}`;
      fs.mkdirSync(path.join(DIR_EXPEDIENTES, carpeta), { recursive: true });
      ruta = path.join(DIR_EXPEDIENTES, carpeta, archivo);
      fs.writeFileSync(ruta, req.file.buffer);
      await ExpedienteDocumento.create({
        clienteId: registro.clienteId, carpeta, control: null,
        personaId: String(bc ? bc._id : registro._id), personaNombre,
        lote: crypto.randomUUID(), loteNota: 'Registro de datos generales', categoria: bc ? 'Identificación' : 'Foto del cliente',
        nombreOriginal: `${bc ? 'identificacion' : 'foto-cliente'}.${tipo.ext}`, archivo, mime: tipo.mime, bytes: req.file.size,
        sha256: crypto.createHash('sha256').update(req.file.buffer).digest('hex'),
        subidoPorId: req.user?.id != null ? Number(req.user.id) : null, subidoPorNombre: req.user?.nombre || '',
      });
      await registrar(req, {
        accion: 'DIGITALIZAR_EXPEDIENTE', entidad: 'Cliente', entidadId: registro.clienteId,
        detalle: `${bc ? 'Foto de identificación' : 'Foto del cliente'} de "${personaNombre}" (cliente #${registro.clienteId})`,
      });
      res.status(201).json({ ok: true });
    } catch (error) {
      if (ruta) fs.unlink(ruta, () => {});
      console.error('Error al guardar la identificación:', error);
      res.status(500).json({ message: 'Error al guardar la foto' });
    }
  });
});

// 🔹 Obtener todos los datos generales de un cliente
// GET /api/clientes-generales/por-cliente/123
router.get('/por-cliente/:clienteId', auth, async (req, res) => {
  try {
    const { clienteId } = req.params;
    if (!(await puedeConsultar(req, res, Number(clienteId)))) return;

    const registros = await ClienteGeneral.find({ clienteId: Number(clienteId) }).sort({ createdAt: 1 });

    if (!puedeVerRiesgo(req.user)) return res.json(registros.map((r) => sinRiesgo(conFaltantes(r))));
    // aviso si la misma CURP o RFC tuvo riesgo alto en otro número de cliente
    const salida = await Promise.all(registros.map(async (r) => {
      const claves = [r.curp && { curp: r.curp }, r.rfc && { rfc: r.rfc }].filter(Boolean);
      const otros = claves.length
        ? await ClienteGeneral.find({ clienteId: { $ne: r.clienteId }, $and: [{ $or: claves }, { $or: [{ grado_riesgo: 'ALTO' }, { 'riesgo_calculado.efectivo': 'ALTO' }] }] }).select('clienteId').lean()
        : [];
      return { ...conFaltantes(r), alerta_riesgo: [...new Set(otros.map((x) => x.clienteId))] };
    }));
    res.json(salida);
  } catch (error) {
    console.error('Error al obtener datos generales por cliente:', error);
    res.status(500).json({ message: 'Error al obtener datos generales', error: error.message });
  }
});

// 🔹 Obtener los datos listos para PDF de un cliente
// GET /api/clientes-generales/pdf-data/:clienteId
router.get('/pdf-data/:clienteId', auth, async (req, res) => {
  try {
    const { clienteId } = req.params;
    const clienteIdNum = Number(clienteId);
    if (!(await puedeConsultar(req, res, clienteIdNum))) return;

    if (!clienteId || Number.isNaN(clienteIdNum)) {
      return res.status(400).json({ message: 'clienteId inválido.' });
    }

    // 1) Buscar cliente
    const cliente = await Cliente.findOne({ _id: clienteIdNum });

    if (!cliente) {
      return res.status(404).json({ message: 'Cliente no encontrado.' });
    }

    // 2) Buscar datos generales del cliente
    const registros = await ClienteGeneral
      .find({ clienteId: clienteIdNum, dado_de_baja: { $ne: true } })
      .sort({ createdAt: 1 });

    if (!registros || registros.length === 0) {
      return res.status(404).json({
        message: 'Este cliente no tiene datos generales registrados.'
      });
    }

    // 3) Armar objeto pdfData
    const pdfData = {
      notaria: {
        nombre: 'Notaría 17',
        direccion: 'Blvd. Teófilo Borunda 8670, Col. Partido Iglesias, C.P. 32618, Cd. Juárez, Chih.',
        telefono: '(656) 625-7334',
      },
      cliente: {
        id: cliente._id,
        nombre: cliente.nombre,
        numero_telefono: cliente.numero_telefono,
        estado: cliente.estado,
        servicio: cliente.servicio,
        tieneCita: cliente.tieneCita,
        hora_llegada: cliente.hora_llegada,
      },
      generales: {
        fechaRegistro: registros[0]?.createdAt ?? null,
        personas: registros.map((p, i) => ({
          ...sinRiesgo(p.toObject()),
          indice: i + 1,
          lugar_nacimiento_display:
            composeLugarNacimiento(p.lugar_nacimiento_ciudad, p.lugar_nacimiento_estado) || p.lugar_nacimiento,
        })),
      },
      generadoEl: new Date(),
      beneficiarios: await Beneficiario.find({ clienteId: clienteIdNum, dado_de_baja: { $ne: true } }).sort({ createdAt: 1 }).lean(),
      compareciente: (await comparecientes.cargar(clienteIdNum, registros.map((r) => r.toObject()))).datos,
    };


    return res.json({
      ok: true,
      data: pdfData,
    });
  } catch (error) {
    console.error('Error al obtener datos para PDF:', error);
    return res.status(500).json({
      message: 'Error al obtener datos para PDF',
      error: error.message,
    });
  }
});

// 🔹 Generar PDF de datos generales de un cliente
// GET /api/clientes-generales/pdf/:clienteId
router.get('/pdf/:clienteId', auth, async (req, res) => {
  const { clienteId } = req.params;
  const clienteIdNum = Number(clienteId);

  if (!clienteId || Number.isNaN(clienteIdNum)) {
    return res.status(400).json({ message: 'clienteId inválido.' });
  }

  let browser;
  try {
    if (!(await puedeConsultar(req, res, clienteIdNum))) return;
    // 1) Buscar cliente
    const cliente = await Cliente.findOne({ _id: clienteIdNum });

    if (!cliente) {
      return res.status(404).json({ message: 'Cliente no encontrado.' });
    }

    // 2) Buscar datos generales del cliente
    const registros = await ClienteGeneral
      .find({ clienteId: clienteIdNum, dado_de_baja: { $ne: true } })
      .sort({ createdAt: 1 });

    if (!registros || registros.length === 0) {
      return res.status(404).json({
        message: 'Este cliente no tiene datos generales registrados.'
      });
    }

    // 3) Armar objeto pdfData (mismo formato que en /pdf-data)
    const pdfData = {
      notaria: {
        nombre: 'Notaría 17',
        direccion: 'Blvd. Teófilo Borunda 8670, Col. Partido Iglesias, C.P. 32618, Cd. Juárez, Chih.',
        telefono: '(656) 625-7334',
      },
      cliente: {
        id: cliente._id,
        nombre: cliente.nombre,
        numero_telefono: cliente.numero_telefono,
        estado: cliente.estado,
        servicio: cliente.servicio,
        tieneCita: cliente.tieneCita,
        hora_llegada: cliente.hora_llegada,
      },
      generales: {
        fechaRegistro: registros[0]?.createdAt ?? null,
        personas: registros.map((p, i) => ({
          ...sinRiesgo(p.toObject()),
          indice: i + 1,
          lugar_nacimiento_display:
            composeLugarNacimiento(p.lugar_nacimiento_ciudad, p.lugar_nacimiento_estado) || p.lugar_nacimiento,
        })),
      },
      generadoEl: new Date(),
      beneficiarios: await Beneficiario.find({ clienteId: clienteIdNum, dado_de_baja: { $ne: true } }).sort({ createdAt: 1 }).lean(),
      compareciente: (await comparecientes.cargar(clienteIdNum, registros.map((r) => r.toObject()))).datos,
    };

    // 4) Generar HTML a partir de pdfData
    const html = generarHTMLDatosGenerales(pdfData);

    // 5) Lanzar Puppeteer y crear PDF
    browser = await puppeteer.launch({
      headless: 'new',                    // o true, según tu versión
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const page = await browser.newPage();

    // setContent con el HTML generado
    await page.setContent(html, {
      waitUntil: 'networkidle0',
    });

    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: {
        top: '20mm',
        right: '15mm',
        bottom: '20mm',
        left: '15mm',
      },
    });

    // 6) Devolver PDF al navegador
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="datos-generales-${clienteIdNum}.pdf"`,
      'Content-Length': pdfBuffer.length,
    });

    return res.send(pdfBuffer);
  } catch (error) {
    console.error('Error al generar PDF de datos generales:', error);
    return res.status(500).json({
      message: 'Error al generar PDF de datos generales',
      error: error.message,
    });
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
});



// 🔹 Obtener un registro específico de datos generales
// GET /api/clientes-generales/645f...
router.get('/:id', auth, async (req, res) => {
  try {
    const registro = await ClienteGeneral.findById(req.params.id);
    if (!registro) {
      return res.status(404).json({ message: 'Registro no encontrado.' });
    }
    if (!(await puedeConsultar(req, res, registro.clienteId))) return;
    res.json(puedeVerRiesgo(req.user) ? registro : sinRiesgo(registro.toObject()));
  } catch (error) {
    console.error('Error al obtener el registro:', error);
    res.status(500).json({ message: 'Error al obtener el registro', error: error.message });
  }
});

// 🔹 Actualizar un registro específico de datos generales
// PUT /api/clientes-generales/645f...
router.put('/:id', auth, async (req, res) => {
  try {
    const previo = await cargarEditable(req, res);
    if (!previo) return;
    if (previo.dado_de_baja) return res.status(409).json({ message: 'El registro está dado de baja; reactívelo para modificarlo.' });
    const { motivo, detalle, error: errorMotivo } = leerMotivo(req.body);
    if (errorMotivo) return res.status(400).json({ message: errorMotivo });

    const body = { ...req.body };
    // "Complemento del abogado": solo cambia esos campos y no exige los básicos
    const esComplemento = body.seccion === 'COMPLEMENTO';
    delete body.seccion;
    if (esComplemento) {
      for (const campo of Object.keys(body)) if (!CAMPOS_COMPLEMENTO.includes(campo)) delete body[campo];
    }
    // estos no los decide quien edita
    for (const campo of ['_id', 'clienteId', 'faltantes', 'revision_pendiente', 'createdAt', 'updatedAt',
      'ultima_actualizacion', 'dado_de_baja', 'baja', 'motivo_cambio', 'detalle_cambio', 'bc_pendientes', 'riesgo_pendientes', 'alerta_riesgo', 'grado_efectivo', 'riesgo_calculado']) delete body[campo];
    if (!puedeVerRiesgo(req.user)) for (const campo of CAMPOS_RIESGO) delete body[campo];
    if ('beneficiarios_controladores' in body) body.beneficiarios_controladores = limpiarBeneficiarios(body.beneficiarios_controladores);

    if (esComplemento) {
      const errores = erroresFormato({ ...previo.toObject(), ...body });
      if (errores.length) return res.status(400).json({ message: `${errores.join('; ')}.` });
      if (body.representante && !body.representante.fecha_nacimiento) body.representante = { ...body.representante, fecha_nacimiento: null };
    } else if (body.tipo_persona) {
      const completo = { ...previo.toObject(), ...body };
      const errores = validarPersona(completo);
      if (errores.length) return res.status(400).json({ message: `${errores.join('; ')}.` });
      const derivados = componerDerivados(completo);
      for (const campo of ['nombre_completo', 'domicilio', 'lugar_nacimiento']) body[campo] = derivados[campo];
      if ('fecha_nacimiento' in body && !body.fecha_nacimiento) body.fecha_nacimiento = null;
      if ('fecha_constitucion' in body && !body.fecha_constitucion) body.fecha_constitucion = null;
      if (body.representante && !body.representante.fecha_nacimiento) body.representante = { ...body.representante, fecha_nacimiento: null };
    }

    if (
      'lugar_nacimiento_estado' in body ||
      'lugar_nacimiento_ciudad' in body
    ) {
      const estado = body.lugar_nacimiento_estado || '';
      const ciudad = body.lugar_nacimiento_ciudad || '';
      const composed = composeLugarNacimiento(ciudad, estado);

      if (!body.lugar_nacimiento && composed) {
        body.lugar_nacimiento = composed;
      }
    }

    // ✅ si están actualizando estado_civil, limpiar extras cuando NO sea Casado/a
    if ('estado_civil' in body) {
      const estadoCivil = String(body.estado_civil || '').trim();

      if (!isCasado(estadoCivil)) {
        body.estado_civil_con_quien = '';
        body.estado_civil_lugar_fecha = '';
        body.estado_civil_regimen = '';
      } else {
        // normaliza strings para evitar undefined
        if ('estado_civil_con_quien' in body) body.estado_civil_con_quien = String(body.estado_civil_con_quien || '').trim();
        if ('estado_civil_lugar_fecha' in body) body.estado_civil_lugar_fecha = String(body.estado_civil_lugar_fecha || '').trim();
        if ('estado_civil_regimen' in body) body.estado_civil_regimen = String(body.estado_civil_regimen || '').trim();
      }
    }

    const antes = previo.toObject();
    previo.set(body);
    await previo.validate();
    const cambios = diferencias(antes, previo.toObject());
    // la revisión anual puede confirmar el expediente sin cambiar nada
    if (!cambios.length && motivo !== 'Revisión anual') {
      return res.status(400).json({ message: 'No hay cambios que guardar. Si solo verificó el expediente, elija el motivo "Revisión anual".' });
    }
    previo.ultima_actualizacion = { fecha: new Date(), usuario: req.user?.nombre || '', motivo, detalle };
    // primero el historial: ningún cambio se guarda sin su motivo registrado
    await ExpedienteCambio.create(movimiento(req, previo, { tipo: 'ACTUALIZACION', motivo, detalle, cambios }));
    await previo.save();

    await registrar(req, {
      accion: 'EDITAR_DATOS_GENERALES',
      entidad: 'ClienteGeneral',
      entidadId: previo._id,
      detalle: `Datos generales editados: "${previo.nombre_completo || '—'}" (cliente #${previo.clienteId}). Motivo: ${motivo}`,
    });

    await reclasificar();
    // se relee: el cálculo escribe el grado directo en la base
    const actual = (await ClienteGeneral.findById(previo._id)) || previo;
    res.json(puedeVerRiesgo(req.user) ? conFaltantes(actual) : sinRiesgo(conFaltantes(actual)));
  } catch (error) {
    console.error('Error al actualizar datos generales:', error);
    res.status(500).json({ message: 'Error al actualizar datos generales', error: error.message });
  }
});



// Los expedientes no se eliminan (conservación de 10 años, Art. 18 fr. IV LFPIORPI)
router.delete('/:id', auth, (req, res) => {
  res.status(405).json({ message: 'Los expedientes no se eliminan. Use "Dar de baja".' });
});

module.exports = router;
