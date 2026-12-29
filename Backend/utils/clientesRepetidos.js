// Candado contra el doble registro: recepción registra al cliente (y ahí se
// capturan sus generales); si alguien lo vuelve a registrar enseguida, el trámite
// queda en otro número. Aquí se buscan los registrados en la última hora que se le
// parecen; pasado ese tiempo se entiende que regresó por otro trámite.
const Cliente = require('../models/Cliente');
const Abogado = require('../models/Abogado');
const ClienteGeneral = require('../models/ClienteGeneral');

const VACIAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y']);
const palabras = (nombre) => String(nombre || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  .split(/[^A-Z0-9]+/).filter((p) => p && !VACIAS.has(p));

// mismo nombre, o uno incompleto del otro ("Melissa Estrada" y "Melissa Raquel Estrada Olivas")
function parecido(a, b) {
  const [corto, largo] = [palabras(a), palabras(b)].sort((x, y) => x.length - y.length);
  if (!corto.length) return false;
  if (corto.join(' ') === largo.join(' ')) return true;
  return corto.length >= 2 && corto.every((p) => largo.includes(p));
}

const inicioDeHoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

const VENTANA_MS = 60 * 60 * 1000;

async function registradosRecientes(nombre, esPresupuesto) {
  const recientes = await Cliente.find({ hora_llegada: { $gte: new Date(Date.now() - VENTANA_MS) } }).sort({ _id: 1 }).lean();
  // un presupuesto no sirve para hacer un trámite (ni al revés): se comparan aparte
  const iguales = recientes.filter((c) => (c.servicio === 'Presupuesto') === esPresupuesto && parecido(c.nombre, nombre));
  return Promise.all(iguales.map(async (c) => ({
    id: c._id,
    nombre: c.nombre,
    hora_llegada: c.hora_llegada,
    motivo: c.motivo || c.servicio || '',
    servicio: c.servicio || '',
    accion: c.accion || '',
    abogado: (await Abogado.findOne({ _id: c.abogado_asignado || c.abogado_preferido }).lean())?.nombre || 'Sin abogado',
    generales: await ClienteGeneral.countDocuments({ clienteId: c._id }),
  })));
}

async function idsDeHoyConGenerales() {
  const ids = (await Cliente.find({ hora_llegada: { $gte: inicioDeHoy() } }).select('_id').lean()).map((c) => c._id);
  return ClienteGeneral.distinct('clienteId', { clienteId: { $in: ids } });
}

// Para quien regresa por otro trámite: sus generales del registro anterior más reciente
async function generalesAnteriores(clienteId) {
  const actual = await Cliente.findById(clienteId).select('nombre').lean();
  if (!actual || await ClienteGeneral.exists({ clienteId, dado_de_baja: { $ne: true } })) return null;
  const conGenerales = await ClienteGeneral.distinct('clienteId', { clienteId: { $ne: clienteId }, dado_de_baja: { $ne: true } });
  const otros = await Cliente.find({ _id: { $in: conGenerales } }).select('nombre hora_llegada').sort({ _id: -1 }).lean();
  const previo = otros.find((c) => parecido(c.nombre, actual.nombre));
  if (!previo) return null;
  const personas = await ClienteGeneral.find({ clienteId: previo._id, dado_de_baja: { $ne: true } }).sort({ createdAt: 1 }).lean();
  return { clienteId: previo._id, nombre: previo.nombre, fecha: previo.hora_llegada, personas };
}

module.exports = { generalesAnteriores, parecido, registradosRecientes, idsDeHoyConGenerales };
