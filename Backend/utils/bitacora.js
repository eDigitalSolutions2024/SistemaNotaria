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
    await Bitacora.create({
      usuarioId: usuarioIdOverride ?? quien?.id ?? null,
      usuarioNombre: usuarioNombreOverride ?? quien?.nombre ?? 'Desconocido',
      ip: obtenerIp(req),
      accion,
      entidad,
      entidadId,
      detalle,
      clienteId: Number.isFinite(Number(clienteId)) && clienteId !== null ? Number(clienteId) : null,
    });
  } catch (e) {
    console.error('BITACORA ERROR:', e);
  }
}

module.exports = { registrar, obtenerIp };
