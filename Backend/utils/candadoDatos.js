// Candado al tomar número de escritura o protocolito: los clientes registrados
// a partir de la fecha de corte necesitan datos generales y la identificación
// completa. Los anteriores siguen como antes.
const Cliente = require('../models/Cliente');
const ClienteGeneral = require('../models/ClienteGeneral');
const Abogado = require('../models/Abogado');
const { camposFaltantes } = require('./expedienteIdentificacion');

const DESDE = new Date(process.env.CANDADO_DATOS_DESDE || '2026-12-30T17:15:00-07:00');
const OBLIGATORIOS = [
  'Nombre de la identificación',
  'Autoridad que emite la identificación',
  'Número de identificación',
  '¿Conoce la existencia de un Beneficiario Controlador?',
];

// null = puede tomar número; si no, la respuesta que explica qué falta
async function revisarDatos(clienteId, user) {
  const id = Number(clienteId);
  if (!Number.isFinite(id)) return null;
  const cliente = await Cliente.findById(id).select('nombre hora_llegada sinExpediente').lean();
  if (!cliente || cliente.sinExpediente || !(cliente.hora_llegada >= DESDE)) return null;
  // al administrador no se le frena (CANDADO_DATOS_ADMIN=true lo frena también, para probarlo)
  if (String(user?.role || user?.rol || '').toUpperCase() === 'ADMIN' && process.env.CANDADO_DATOS_ADMIN !== 'true') return null;
  const yo = await Abogado.findById(user?.id).select('permisosEspeciales').lean();
  if (yo?.permisosEspeciales?.tomarSinDatos === true) return null;

  const personas = await ClienteGeneral.find({ clienteId: id, dado_de_baja: { $ne: true }, rol: { $ne: 'Testigo' } }).lean();
  if (!personas.length) {
    return {
      code: 'SIN_GENERALES',
      clienteId: id,
      mensaje: `${cliente.nombre} no tiene datos generales capturados. Captúrelos y después tome el número.`,
    };
  }
  const incompletas = personas
    .map((p) => ({ id: String(p._id), nombre: p.nombre_completo || cliente.nombre, faltan: camposFaltantes(p).filter((f) => OBLIGATORIOS.some((o) => f.endsWith(o))) }))
    .filter((p) => p.faltan.length);
  if (!incompletas.length) return null;
  return {
    code: 'DATOS_INCOMPLETOS',
    clienteId: id,
    personaId: incompletas[0].id,
    mensaje: `Tiene que completar estos datos antes de tomar el número. ${incompletas.map((p) => `${p.nombre}: ${p.faltan.join(', ')}`).join('. ')}.`,
  };
}

module.exports = { revisarDatos };
