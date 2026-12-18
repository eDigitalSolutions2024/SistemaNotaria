// Barra de notificaciones: visible para cualquier usuario con sesión.
const express = require('express');
const router = express.Router();

const AlertaCliente = require('../models/AlertaCliente');
const Anuncio = require('../models/Anuncio');
const { LISTAS } = require('../utils/listas');

const DIAS_AVISOS = 7;

router.get('/', async (req, res) => {
  try {
    const usuarioId = Number(req.user?.id);
    const [alertas, avisos] = await Promise.all([
      AlertaCliente.find({ tipo: 'COINCIDENCIA_LISTA', estado: { $in: ['ABIERTA', 'ATENDIDA'] } }).sort({ createdAt: -1 }).limit(100).lean(),
      Anuncio.find({
        activo: true,
        createdAt: { $gte: new Date(Date.now() - DIAS_AVISOS * 86400000) },
        $or: [
          { alcance: 'TODOS' },
          { alcance: 'SEGMENTO', 'destinatarios.usuarioId': usuarioId },
          { alcance: 'SEGMENTO', destinatarioRoles: req.user?.role },
        ],
      }).sort({ createdAt: -1 }).limit(20).select('titulo mensaje urgencia createdAt').lean(),
    ]);
    res.json({
      coincidencias: alertas.map((a) => ({
        id: a._id,
        cliente: a.nombre,
        sujeto: a.coincidencia?.sujeto || a.nombre,
        relacion: a.coincidencia?.relacion || '',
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
