// Backend/routes/avisosExpediente.js  (/api/avisos-expediente)
// Avisos PLD ligados al expediente del cliente (XML y acuses) y avisos de 24
// horas. Información reservada: el administrador ve todo; el abogado, solo los avisos
// mensuales de sus clientes (ahí genera el XML y registra el acuse).
const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const router = express.Router();

const auth = require('../middleware/auth');
const AvisoPLD = require('../models/AvisoPLD');
const Aviso24h = require('../models/Aviso24h');
const Escritura = require('../models/Escritura');
const Cliente = require('../models/Cliente');
const ClienteGeneral = require('../models/ClienteGeneral');
const { generarXML, PLDXMLError } = require('../pld/generadorXML');
const { rolDe, puedeEditarExpediente } = require('../utils/accesoExpediente');
const { registrar } = require('../utils/bitacora');

router.use(auth);
router.use((req, res, next) => (['ADMIN', 'ABOGADO'].includes(rolDe(req.user)) ? next() : res.status(403).json({ message: 'No tiene permiso.' })));
const esAdmin = (req) => rolDe(req.user) === 'ADMIN';
const soloAdmin = (req, res, next) => (esAdmin(req) ? next() : res.status(403).json({ message: 'Solo el administrador.' }));

const RAIZ = path.join(__dirname, '..');
const DIR = path.join(RAIZ, 'uploads/pld'); // cubierto por .gitignore
const subir = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
}).fields([{ name: 'acuse', maxCount: 1 }, { name: 'xml', maxCount: 1 }]);
const archivos = (req, res, next) => subir(req, res, (e) => (e ? res.status(400).json({ message: 'No se pudo recibir el archivo (máximo 10 MB).' }) : next()));
const esPDF = (f) => f && f.buffer.subarray(0, 4).toString() === '%PDF';

// Nunca sobrescribe: un acuse ya guardado se conserva.
function guardarPDF(carpeta, nombre, buffer) {
  fs.mkdirSync(path.join(DIR, carpeta), { recursive: true });
  const ruta = path.join(DIR, carpeta, `${nombre}-${Date.now()}.pdf`);
  fs.writeFileSync(ruta, buffer, { flag: 'wx' });
  return path.relative(RAIZ, ruta);
}

function enviarAcuse(res, relativa, nombre) {
  const ruta = relativa && path.join(RAIZ, relativa);
  if (!ruta || !fs.existsSync(ruta)) return res.status(404).json({ message: 'No hay acuse guardado.' });
  return res.download(ruta, `${nombre}.pdf`);
}

const enviarXML = (res, nombre, xml) => {
  res.set({ 'Content-Type': 'application/xml; charset=utf-8', 'Content-Disposition': `attachment; filename="${nombre}.xml"` });
  res.send(xml);
};

const manejar = (etiqueta, fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e instanceof PLDXMLError) return res.status(422).json({ message: `Faltan datos para el XML: ${e.errores.join(' ')}` });
    console.error(`${etiqueta}:`, e);
    res.status(500).json({ message: 'No se pudo completar.' });
  }
};

const urgente = (a) => ({
  _id: a._id, clienteId: a.clienteId, clienteNombre: a.clienteNombre, numeroControl: a.numeroControl,
  motivo: Aviso24h.MOTIVOS[a.motivo], descripcion: a.descripcion, conocidoEn: a.conocidoEn, venceEn: a.venceEn,
  estado: a.estado, folio: a.folio, presentadoEn: a.presentadoEn, tieneAcuse: !!a.acusePath, tieneXML: !!a.xmlContenido,
});

router.get('/cliente/:clienteId', manejar('Avisos del cliente', async (req, res) => {
  const clienteId = Number(req.params.clienteId);
  if (!Number.isInteger(clienteId)) return res.status(400).json({ message: 'Cliente no válido.' });
  if (!(await puedeEditarExpediente(req.user, clienteId))) return res.status(403).json({ message: 'No tiene permiso sobre este cliente.' });
  // escrituras del cliente por id; en las antiguas, por el id guardado como texto o
  // por el nombre, solo si ningún otro cliente se llama igual (no se adivina)
  const cliente = await Cliente.findById(clienteId).select('nombre').lean();
  const nombre = String(cliente?.nombre || '').trim();
  const reNombre = nombre ? new RegExp(`^\\s*${nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i') : null;
  const unico = !!reNombre && (await Cliente.countDocuments({ nombre: reNombre })) === 1;
  const escrituras = await Escritura.find({ $or: [{ clienteId }, { cliente: String(clienteId) }, ...(unico ? [{ clienteId: null, cliente: reNombre }] : [])] }).select('numeroControl tipoTramite fecha').sort({ fecha: -1 }).lean();
  const avisos = await AvisoPLD.find({ escrituraId: { $in: escrituras.map((e) => e._id) }, estado: { $ne: 'NO_APLICA' } })
    .select('-versionesXML.xmlContenido -xmlContenido').sort({ fechaOperacion: -1 }).lean();
  const urgentes = !esAdmin(req) ? [] : await Aviso24h.find({ clienteId }).sort({ createdAt: -1 }).lean();
  res.json({
    motivos: Aviso24h.MOTIVOS,
    escrituras: escrituras.map((e) => ({ numeroControl: e.numeroControl, tramite: e.tipoTramite })),
    avisos: avisos.map((a) => ({
      _id: a._id, numeroControl: a.numeroControl, actividad: a.descripcionActividad, tipoAviso: a.tipoAviso, portal: a.portal,
      estado: a.estado, fechaVencimiento: a.fechaVencimiento, folio: a.folioAvisoSAT || '', tieneAcuse: !!a.acusePdfPath,
      versiones: (a.versionesXML || []).map((v) => ({ version: v.version, fecha: v.fechaGenerado })),
    })),
    urgentes: urgentes.map(urgente),
    puede24h: esAdmin(req),
  });
}));

router.get('/xml/:avisoId/:version', manejar('XML de aviso', async (req, res) => {
  const a = await AvisoPLD.findById(req.params.avisoId).lean();
  const v = a?.versionesXML?.find((x) => x.version === Number(req.params.version));
  if (!v) return res.status(404).json({ message: 'No hay esa versión del XML.' });
  enviarXML(res, `${a.referenciaOperador || a._id}-v${v.version}`, v.xmlContenido);
}));

router.get('/acuse/:avisoId', manejar('Acuse de aviso', async (req, res) => {
  const a = await AvisoPLD.findById(req.params.avisoId).lean();
  enviarAcuse(res, a?.acusePdfPath, `acuse-${a?.folioAvisoSAT || a?._id}`);
}));

// Los de DeclaraNOT no llevan XML del sistema: aquí se guarda su acuse.
router.post('/acuse/:avisoId', soloAdmin, archivos, manejar('Guardar acuse', async (req, res) => {
  const a = await AvisoPLD.findById(req.params.avisoId);
  if (!a) return res.status(404).json({ message: 'Aviso no encontrado.' });
  if (a.portal !== 'DECLARANOT') return res.status(409).json({ message: 'El acuse de este aviso se registra en el módulo PLD, después de generar el XML.' });
  if (a.estado !== 'PENDIENTE_DECLARANOT') return res.status(409).json({ message: `No se puede registrar el acuse en estado ${a.estado}.` });
  const folio = String(req.body.folio || '').trim().slice(0, 60);
  const pdf = req.files?.acuse?.[0];
  if (!folio) return res.status(400).json({ message: 'Escriba el folio del acuse.' });
  if (!esPDF(pdf)) return res.status(400).json({ message: 'Adjunte el acuse en PDF.' });
  if (await AvisoPLD.exists({ folioAvisoSAT: folio })) return res.status(409).json({ message: 'Ya existe un aviso con ese folio.' });
  a.folioAvisoSAT = folio;
  a.acusePdfPath = guardarPDF('acuses', a._id, pdf.buffer);
  a.acuseFechaRegistro = new Date();
  a.fechaPresentacion = new Date();
  a.registrarTransicion('PRESENTADO', 'ACUSE_REGISTRADO', req.user?.nombre || 'admin', 'Acuse de DeclaraNOT');
  await a.save();
  await registrar(req, { accion: 'REGISTRAR_ACUSE_DECLARANOT', entidad: 'AvisoPLD', entidadId: a.numeroControl, detalle: `Acuse ${folio} de la escritura #${a.numeroControl}` });
  res.json({ ok: true });
}));

// ---------- 24 horas ----------
router.get('/urgentes', soloAdmin, manejar('Avisos de 24 horas', async (_req, res) => {
  const lista = await Aviso24h.find({}).sort({ estado: 1, venceEn: 1 }).limit(300).lean();
  res.json({ urgentes: lista.map(urgente), puede24h: true });
}));

router.post('/urgentes', soloAdmin, manejar('Nuevo aviso de 24 horas', async (req, res) => {
  const clienteId = Number(req.body?.clienteId);
  const motivo = String(req.body?.motivo || '');
  const descripcion = String(req.body?.descripcion || '').trim().slice(0, 3000);
  const conocidoEn = new Date(req.body?.conocidoEn);
  if (!Number.isInteger(clienteId) || clienteId <= 0) return res.status(400).json({ message: 'Cliente no válido.' });
  if (!Aviso24h.MOTIVOS[motivo]) return res.status(400).json({ message: 'Elija el motivo.' });
  if (!descripcion) return res.status(400).json({ message: 'Describa lo que se detectó.' });
  if (Number.isNaN(conocidoEn.getTime()) || conocidoEn > new Date(Date.now() + 5 * 60000)) {
    return res.status(400).json({ message: 'Indique cuándo se conoció (no puede ser una fecha futura).' });
  }
  const numeroControl = req.body?.numeroControl === '' || req.body?.numeroControl == null ? null : Number(req.body.numeroControl);
  const [general, turno] = await Promise.all([
    ClienteGeneral.findOne({ clienteId }).select('nombre_completo').lean(),
    Cliente.findById(clienteId).select('nombre').lean(),
  ]);
  const usuario = req.user?.nombre || 'admin';
  const a = await Aviso24h.create({
    clienteId, clienteNombre: general?.nombre_completo || turno?.nombre || '', numeroControl, motivo, descripcion, conocidoEn,
    venceEn: new Date(conocidoEn.getTime() + 24 * 3600 * 1000),
    historial: [{ fecha: new Date(), usuario, accion: 'REGISTRADO', nota: '' }],
  });
  await registrar(req, { accion: 'REGISTRAR_AVISO_24H', entidad: 'Aviso24h', entidadId: clienteId, clienteId, detalle: `Aviso de 24 horas: ${Aviso24h.MOTIVOS[motivo]}` });
  res.status(201).json({ ok: true, _id: a._id });
}));

router.post('/urgentes/:id/presentar', soloAdmin, archivos, manejar('Presentar aviso de 24 horas', async (req, res) => {
  const a = await Aviso24h.findById(req.params.id);
  if (!a) return res.status(404).json({ message: 'Aviso no encontrado.' });
  if (a.estado !== 'PENDIENTE') return res.status(409).json({ message: 'Este aviso ya se cerró.' });
  const folio = String(req.body.folio || '').trim().slice(0, 60);
  const pdf = req.files?.acuse?.[0];
  if (!folio) return res.status(400).json({ message: 'Escriba el folio del acuse.' });
  if (!esPDF(pdf)) return res.status(400).json({ message: 'Adjunte el acuse en PDF.' });
  const xml = req.files?.xml?.[0];
  if (xml) a.xmlContenido = xml.buffer.toString('utf8'); // el que se subió al portal
  Object.assign(a, { estado: 'PRESENTADO', folio, presentadoEn: new Date(), acusePath: guardarPDF('urgentes', a._id, pdf.buffer) });
  a.historial.push({ fecha: new Date(), usuario: req.user?.nombre || 'admin', accion: 'PRESENTADO', nota: folio });
  await a.save();
  await registrar(req, { accion: 'PRESENTAR_AVISO_24H', entidad: 'Aviso24h', entidadId: a.clienteId, clienteId: a.clienteId, detalle: `Aviso de 24 horas presentado, folio ${folio}` });
  res.json({ ok: true });
}));

router.post('/urgentes/:id/descartar', soloAdmin, manejar('Descartar aviso de 24 horas', async (req, res) => {
  const nota = String(req.body?.nota || '').trim().slice(0, 1000);
  if (!nota) return res.status(400).json({ message: 'Escriba por qué se descarta.' });
  const a = await Aviso24h.findById(req.params.id);
  if (!a || a.estado !== 'PENDIENTE') return res.status(409).json({ message: 'No se puede descartar.' });
  a.estado = 'DESCARTADO';
  a.historial.push({ fecha: new Date(), usuario: req.user?.nombre || 'admin', accion: 'DESCARTADO', nota });
  await a.save();
  await registrar(req, { accion: 'DESCARTAR_AVISO_24H', entidad: 'Aviso24h', entidadId: a.clienteId, clienteId: a.clienteId, detalle: nota });
  res.json({ ok: true });
}));

// XML: el guardado o, si la escritura tiene aviso SPPLD, se genera con prioridad 24 horas.
router.get('/urgentes/:id/xml', soloAdmin, manejar('XML de 24 horas', async (req, res) => {
  const a = await Aviso24h.findById(req.params.id);
  if (!a) return res.status(404).json({ message: 'Aviso no encontrado.' });
  if (!a.xmlContenido) {
    const base = a.numeroControl != null
      && await AvisoPLD.findOne({ numeroControl: a.numeroControl, tipoAviso: 'ORDINARIO', portal: 'SPPLD' });
    if (!base) {
      return res.status(409).json({ message: 'El sistema solo genera el XML si el aviso es de una escritura con aviso por el portal SPPLD. Captúrelo en el portal y suba aquí el archivo al presentarlo.' });
    }
    const datos = base.toObject();
    Object.assign(datos, { prioridad: '2', descripcionAlerta: a.descripcion, referenciaOperador: `${datos.referenciaOperador}U` });
    a.xmlContenido = generarXML(datos).xml;
    await a.save();
  }
  enviarXML(res, `aviso24h-${a._id}`, a.xmlContenido);
}));

router.get('/urgentes/:id/acuse', soloAdmin, manejar('Acuse de 24 horas', async (req, res) => {
  const a = await Aviso24h.findById(req.params.id).lean();
  enviarAcuse(res, a?.acusePath, `acuse-24h-${a?.folio || a?._id}`);
}));

module.exports = router;
