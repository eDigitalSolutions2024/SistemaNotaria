// Backend/routes/beneficiarios.js  (/api/beneficiarios)
// Mismas reglas que los demás expedientes: alta por quien puede registrar datos
// generales; cambios solo con candado y motivo; historial; sin borrado.
const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();

const auth = require('../middleware/auth');
const Cliente = require('../models/Cliente');
const ClienteGeneral = require('../models/ClienteGeneral');
const Beneficiario = require('../models/Beneficiario');
const ExpedienteCambio = require('../models/ExpedienteCambio');
const ExpedienteDocumento = require('../models/ExpedienteDocumento');
const { leerMotivo, diferencias } = require('../utils/historialExpediente');
const { puedeEditarExpediente, MENSAJE_SIN_PERMISO, rolDe } = require('../utils/accesoExpediente');
const { camposFaltantes, erroresFormato, componerDerivados, checklistDocumentos, limpiarBeneficiarios } = require('../utils/expedienteIdentificacion');
const { registrar } = require('../utils/bitacora');
const { CAMPOS_RIESGO } = require('../utils/riesgoCliente');

router.use(auth);

async function puedeConsultar(req, res, clienteId) {
  if (!['ABOGADO', 'ASISTENTE'].includes(rolDe(req.user)) || (await puedeEditarExpediente(req.user, clienteId))) return true;
  res.status(403).json({ message: 'Este cliente no está asignado a usted ni a su equipo.' });
  return false;
}

// Deja solo los campos del expediente, con sus tipos.
function limpiarDatos(entrada = {}) {
  const base = { ...entrada, tipo_persona: entrada.tipo_persona === 'MORAL' ? 'MORAL' : 'FISICA' };
  for (const c of ['_id', 'clienteId', 'createdAt', 'updatedAt', 'ultima_actualizacion', 'dado_de_baja', 'baja', 'rol']) delete base[c];
  if (!base.fecha_nacimiento) base.fecha_nacimiento = null;
  if (!base.fecha_constitucion) base.fecha_constitucion = null;
  if (base.representante && !base.representante.fecha_nacimiento) base.representante = { ...base.representante, fecha_nacimiento: null };
  base.beneficiarios_controladores = limpiarBeneficiarios(base.beneficiarios_controladores);
  const doc = new ClienteGeneral(componerDerivados(base));
  const invalido = doc.validateSync();
  const errores = Object.keys(invalido?.errors || {}).filter((k) => !['clienteId', 'nombre_completo'].includes(k));
  if (errores.length) return { error: `Dato inválido: ${errores.join(', ')}` };
  const formato = erroresFormato(base);
  if (formato.length) return { error: `${formato.join('; ')}.` };
  const datos = doc.toObject();
  for (const c of ['_id', 'clienteId', 'createdAt', 'updatedAt', 'ultima_actualizacion', 'dado_de_baja', 'baja', 'rol', ...CAMPOS_RIESGO]) delete datos[c];
  return { datos };
}

// Avisos de lo pendiente (no bloquean).
function conPendientes(b, documentos = []) {
  const propios = documentos.filter((d) => d.personaId === String(b._id));
  return {
    ...b,
    // el tipo de acto es del trámite del cliente; el beneficiario no lo captura
    faltantes: b.presentado ? camposFaltantes(b.datos || {}).filter((f) => f !== 'Tipo de acto u operación') : [],
    documentos: b.presentado ? checklistDocumentos(b.datos || {}, propios) : [],
  };
}

const foto = (b) => ({ nombre: b.nombre, tipo_beneficiario: b.tipo_beneficiario, presentado: !!b.presentado, ...(b.datos ? { datos: b.datos } : {}) });

const movimiento = (req, b, extra) => ({
  personaId: String(b._id),
  clienteId: b.clienteId,
  personaNombre: b.nombre,
  usuarioId: req.user?.id != null ? Number(req.user.id) : null,
  usuarioNombre: req.user?.nombre || '',
  ...extra,
});

const anotar = (req, b, accion) => registrar(req, {
  accion, entidad: 'Beneficiario', entidadId: b.clienteId,
  detalle: `Beneficiario "${b.nombre}" del cliente #${b.clienteId}`,
});

async function cargarEditable(req, res) {
  const b = mongoose.isValidObjectId(req.params.id) ? await Beneficiario.findById(req.params.id) : null;
  if (!b) { res.status(404).json({ message: 'Beneficiario no encontrado.' }); return null; }
  if (!(await puedeEditarExpediente(req.user, b.clienteId))) { res.status(403).json({ message: MENSAJE_SIN_PERMISO }); return null; }
  return b;
}

const fallo = (res, texto) => (error) => {
  console.error(texto, error);
  res.status(500).json({ message: texto, error: error.message });
};

router.get('/cliente/:clienteId', async (req, res) => {
  try {
    const clienteId = Number(req.params.clienteId);
    if (!(await puedeConsultar(req, res, clienteId))) return;
    const [lista, documentos] = await Promise.all([
      Beneficiario.find({ clienteId }).sort({ createdAt: 1 }).lean(),
      ExpedienteDocumento.find({ clienteId, anulado: false }).lean(),
    ]);
    res.json({ beneficiarios: lista.map((b) => conPendientes(b, documentos)), puedeEditar: await puedeEditarExpediente(req.user, clienteId) });
  } catch (error) { fallo(res, 'Error al obtener beneficiarios')(error); }
});

// Al celebrar el acto: solo nombre y tipo.
router.post('/cliente/:clienteId', async (req, res) => {
  try {
    const clienteId = Number(req.params.clienteId);
    if (!(await puedeConsultar(req, res, clienteId))) return;
    if (!(await Cliente.findOne({ _id: clienteId }))) return res.status(404).json({ message: 'Cliente no encontrado.' });
    const nombre = String(req.body?.nombre || '').trim();
    const tipo = String(req.body?.tipo_beneficiario || '');
    if (!nombre || !Beneficiario.TIPOS.includes(tipo)) return res.status(400).json({ message: 'Escriba el nombre y elija el tipo de beneficiario.' });
    const b = new Beneficiario({ clienteId, nombre, tipo_beneficiario: tipo });
    await b.validate();
    await ExpedienteCambio.create(movimiento(req, b, { tipo: 'ALTA', motivo: 'Designación de beneficiario', detalle: nombre }));
    await b.save();
    await anotar(req, b, 'CREAR_BENEFICIARIO');
    res.status(201).json(b);
  } catch (error) { fallo(res, 'Error al registrar el beneficiario')(error); }
});

// Corrección, presentación ("presentado": true con sus datos) o actualización.
router.put('/:id', async (req, res) => {
  try {
    const b = await cargarEditable(req, res);
    if (!b) return;
    if (b.dado_de_baja) return res.status(409).json({ message: 'Está dado de baja; reactívelo para modificarlo.' });
    const cambio = leerMotivo(req.body);
    if (cambio.error) return res.status(400).json({ message: cambio.error });

    const antes = foto(b.toObject());
    if (String(req.body.nombre || '').trim()) b.nombre = req.body.nombre;
    if (req.body.tipo_beneficiario) b.tipo_beneficiario = req.body.tipo_beneficiario;
    if (req.body.datos) {
      const { datos, error } = limpiarDatos(req.body.datos);
      if (error) return res.status(400).json({ message: error });
      if (!b.presentado) b.fecha_presentacion = new Date();
      b.presentado = true;
      b.datos = datos;
      b.markModified('datos');
      if (datos.nombre_completo) b.nombre = datos.nombre_completo;
    }
    await b.validate();
    const cambios = diferencias(antes, foto(b.toObject()));
    if (!cambios.length && cambio.motivo !== 'Revisión anual') return res.status(400).json({ message: 'No hay cambios que guardar.' });
    b.ultima_actualizacion = { fecha: new Date(), usuario: req.user?.nombre || '', motivo: cambio.motivo, detalle: cambio.detalle };
    await ExpedienteCambio.create(movimiento(req, b, { tipo: 'ACTUALIZACION', motivo: cambio.motivo, detalle: cambio.detalle, cambios }));
    await b.save();
    await anotar(req, b, 'ACTUALIZAR_BENEFICIARIO');
    res.json(b);
  } catch (error) { fallo(res, 'Error al actualizar el beneficiario')(error); }
});

// Baja (capturado por error o designación revocada) y reactivación.
router.post('/:id/baja', async (req, res) => {
  try {
    const motivo = String(req.body?.motivo || '').trim().slice(0, 500);
    if (!motivo) return res.status(400).json({ message: 'Escriba el motivo.' });
    const b = await cargarEditable(req, res);
    if (!b) return;
    const baja = req.body?.reactivar !== true;
    if (!!b.dado_de_baja === baja) return res.status(409).json({ message: 'Ya está en ese estado.' });
    const etiqueta = baja ? 'Baja' : 'Reactivación';
    b.dado_de_baja = baja;
    b.ultima_actualizacion = { fecha: new Date(), usuario: req.user?.nombre || '', motivo: etiqueta, detalle: motivo };
    await ExpedienteCambio.create(movimiento(req, b, { tipo: baja ? 'BAJA' : 'REACTIVACION', motivo: etiqueta, detalle: motivo }));
    await b.save();
    await anotar(req, b, baja ? 'BAJA_BENEFICIARIO' : 'REACTIVAR_BENEFICIARIO');
    res.json(b);
  } catch (error) { fallo(res, 'No se pudo completar la operación')(error); }
});

router.get('/:id/historial', async (req, res) => {
  try {
    const b = await cargarEditable(req, res);
    if (!b) return;
    res.json(await ExpedienteCambio.find({ personaId: String(b._id) }).sort({ createdAt: -1 }).lean());
  } catch (error) { fallo(res, 'Error al obtener el historial')(error); }
});

module.exports = router;
