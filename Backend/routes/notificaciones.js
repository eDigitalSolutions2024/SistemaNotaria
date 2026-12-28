// Barra de notificaciones: visible para cualquier usuario con sesión.
const express = require('express');
const router = express.Router();

const AlertaCliente = require('../models/AlertaCliente');
const Anuncio = require('../models/Anuncio');
const { LISTAS } = require('../utils/listas');

const DIAS_AVISOS = 7;

// Las coincidencias son información reservada: el administrador las ve todas; el abogado y
// sus asistentes, las de sus clientes; los demás, ninguna. Calcular de quién es cada cliente
// cuesta, así que se recuerda un par de minutos.
const VIGENCIA_MS = 2 * 60 * 1000;
const recordadas = new Map(); // usuario → { hasta, claves }

async function soloLasSuyas(req, alertas) {
  const rol = String(req.user?.role || '').toUpperCase();
  if (rol === 'ADMIN') return alertas;
  if (!['ABOGADO', 'ASISTENTE'].includes(rol) || !alertas.length) return [];
  let r = recordadas.get(req.user.id);
  if (!r || r.hasta < Date.now()) {
    r = { hasta: Date.now() + VIGENCIA_MS, claves: new Set(await require('./consolidado').clavesVisibles(req)) };
    recordadas.set(req.user.id, r);
  }
  return alertas.filter((a) => r.claves.has(a.persona));
}

router.get('/', async (req, res) => {
  try {
    const usuarioId = Number(req.user?.id);
    const [alertas, avisos] = await Promise.all([
      AlertaCliente.find({ tipo: 'COINCIDENCIA_LISTA', estado: { $in: ['ABIERTA', 'ATENDIDA'] } }).sort({ createdAt: -1 }).limit(100).lean(),
      Anuncio.find({
        activo: true,
        pendienteEnvio: { $ne: true }, // los programados no se asoman antes de su hora
        createdAt: { $gte: new Date(Date.now() - DIAS_AVISOS * 86400000) },
        $or: [
          { alcance: 'TODOS' },
          { alcance: 'SEGMENTO', 'destinatarios.usuarioId': usuarioId },
          { alcance: 'SEGMENTO', destinatarioRoles: req.user?.role },
        ],
      }).sort({ createdAt: -1 }).limit(20).select('titulo mensaje urgencia createdAt').lean(),
    ]);
    res.json({
      coincidencias: (await soloLasSuyas(req, alertas)).map((a) => ({
        id: a._id,
        cliente: a.nombre,
        sujeto: a.coincidencia?.sujeto || a.nombre,
        relacion: a.coincidencia?.relacion || '',
        detalle: a.coincidencia?.detalle || '',
        lista: LISTAS[a.coincidencia?.lista]?.nombre || a.coincidencia?.lista || '',
        confirmada: a.estado === 'ATENDIDA',
        fecha: a.createdAt,
      })),
      avisos: avisos.map((a) => ({ id: a._id, titulo: a.titulo, mensaje: a.mensaje, urgente: a.urgencia === 'URGENTE', fecha: a.createdAt })),
    });
  } catch (e) {
    console.error('Notificaciones:', e);
    res.status(500).json({ message: 'Error al consultar las notificaciones.' });
  }
});

module.exports = router;
