// Backend/utils/bitacora.js
// Helper compartido para escribir a la bitácora global de auditoría.
// Regla de oro: nunca debe poder romper la operación que la llama.
const Bitacora = require('../models/Bitacora');

function obtenerIp(req) {
  return req.ip || req.connection?.remoteAddress || '';
}

async function registrar(req, { accion, entidad = '', entidadId = null, detalle = '', clienteId = null, usuarioIdOverride, usuarioNombreOverride }) {
  req.bitacoraAnotada = true; // para que la red de seguridad (bitacoraAuto) no la repita
  try {
    const quien = req.user || req.usuarioBitacora;
    const anotado = await Bitacora.create({
      navegador: String(req.headers?.['user-agent'] || '').slice(0, 200),
      usuarioId: usuarioIdOverride ?? quien?.id ?? null,
      usuarioNombre: usuarioNombreOverride ?? quien?.nombre ?? 'Desconocido',
      ip: obtenerIp(req),
      accion,
      entidad,
      entidadId,
      detalle,
      clienteId: Number.isFinite(Number(clienteId)) && clienteId !== null ? Number(clienteId) : null,
    });
    (req.bitacoraIds = req.bitacoraIds || []).push(anotado._id); // para agregarle el detalle al terminar
  } catch (e) {
    console.error('BITACORA ERROR:', e);
  }
}

module.exports = { registrar, obtenerIp };
