const express = require('express');
const router = express.Router();
const Sala = require('../models/Sala');
const Abogado = require('../models/Abogado');
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const { registrar } = require('../utils/bitacora');
const ReservaSala = require('../models/ReservaSala');
const reservas = require('../utils/reservasSalas');

const OutlookEvento = require('../models/OutlookEvento');
const OutlookConexion = require('../models/OutlookConexion');

// la cita como está en la copia local del calendario
async function citaGuardada(eventoId, calendarId) {
  const e = await OutlookEvento.findOne({ eventId: String(eventoId || ''), calendarId: String(calendarId || 'primary') }).lean();
  return e && { titulo: e.subject.slice(0, 120), inicio: new Date(e.start), fin: new Date(e.end), todoElDia: e.isAllDay };
}
const puedeTocar = (req, r) => !r || ['ADMIN', 'RECEPCION'].includes(String(req.user?.role || '').toUpperCase())
  || [r.creadoPor, r.abogadoId].includes(Number(req.user?.id));

// Sala de una cita ya creada: la que tiene y las que podría tener
router.get('/cita', auth, async (req, res) => {
  try {
    const cita = await citaGuardada(req.query.eventoId, req.query.calendarId);
    if (!cita || cita.todoElDia || cita.fin <= new Date()) return res.json({ aplica: false });
    const actual = await ReservaSala.findOne({ eventoId: String(req.query.eventoId), cancelada: { $ne: true } }).lean();
    res.json({ aplica: true, editable: puedeTocar(req, actual), salaId: actual?.salaId || '', salas: await reservas.disponibles(cita.inicio, cita.fin, actual?._id) });
  } catch (err) {
    console.error('Sala de cita:', err);
    res.status(500).json({ mensaje: 'Error al consultar la sala de la cita' });
  }
});

router.put('/cita', auth, async (req, res) => {
  try {
    const { eventoId, calendarId, salaId } = req.body || {};
    const cita = await citaGuardada(eventoId, calendarId);
    if (!cita || cita.todoElDia || cita.fin <= new Date()) return res.status(409).json({ mensaje: 'Esta cita ya no admite apartar sala.' });
    const actual = await ReservaSala.findOne({ eventoId: String(eventoId), cancelada: { $ne: true } }).lean();
    if (!puedeTocar(req, actual)) return res.status(403).json({ mensaje: 'Solo quien la apartó, su abogado o recepción pueden cambiarla.' });
    const conexion = await OutlookConexion.findOne().lean();
    const calendario = conexion?.calendarios?.find((c) => c.id === calendarId)?.name;
    const abogado = (await reservas.abogadoDeCita(null, calendario))
      || (String(req.user?.role).toLowerCase() === 'abogado' ? await reservas.abogadoDeCita(req.user.id) : null);
    const nueva = await reservas.salaDeCita({ eventoId: String(eventoId), salaId, cita, abogado, creadoPor: Number(req.user?.id) || null });
    await registrar(req, {
      accion: nueva ? 'APARTAR_SALA' : 'QUITAR_APARTADO_SALA', entidad: 'Sala', entidadId: nueva?.salaId || actual?.salaId || null,
      detalle: `${nueva ? `Apartó "${nueva.salaNombre}"` : 'Quitó la sala'} para la cita "${cita.titulo}" (${cita.inicio.toLocaleString('es-MX')})`,
    });
    req.app.get('io')?.emit('Sala Actualizada');
    res.json({ ok: true });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ mensaje: err.message });
    console.error('Apartar sala de cita:', err);
    res.status(500).json({ mensaje: 'Error al apartar la sala' });
  }
});

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const FECHA_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

// Qué salas están libres en un horario (hora local, AAAA-MM-DDTHH:mm)
router.get('/disponibles', auth, async (req, res) => {
  try {
    const { inicio, fin } = req.query;
    if (!FECHA_HORA.test(inicio) || !FECHA_HORA.test(fin)) return res.status(400).json({ mensaje: 'inicio y fin son requeridos' });
    res.json(await reservas.disponibles(new Date(inicio), new Date(fin)));
  } catch (err) {
    console.error('Salas disponibles:', err);
    res.status(500).json({ mensaje: 'Error al consultar las salas' });
  }
});

// Lo apartado en un día
router.get('/reservas', auth, async (req, res) => {
  try {
    const { fecha } = req.query;
    if (!FECHA.test(fecha)) return res.status(400).json({ mensaje: 'fecha requerida' });
    const desde = new Date(`${fecha}T00:00:00`);
    const hasta = new Date(`${fecha}T23:59:59`);
    res.json(await ReservaSala.find({ cancelada: { $ne: true }, inicio: { $lte: hasta }, fin: { $gte: desde } }).sort({ inicio: 1 }).lean());
  } catch (err) {
    console.error('Reservas de salas:', err);
    res.status(500).json({ mensaje: 'Error al consultar lo apartado' });
  }
});

// Quitar un apartado: recepción, administrador, quien lo hizo o el abogado de la cita
router.delete('/reservas/:id', auth, async (req, res) => {
  try {
    const r = mongoose.isValidObjectId(req.params.id) && await ReservaSala.findById(req.params.id);
    if (!r) return res.status(404).json({ mensaje: 'Apartado no encontrado' });
    const rol = String(req.user?.role || '').toUpperCase();
    const yo = Number(req.user?.id);
    if (!['ADMIN', 'RECEPCION'].includes(rol) && yo !== r.creadoPor && yo !== r.abogadoId) {
      return res.status(403).json({ mensaje: 'No puede quitar este apartado' });
    }
    r.cancelada = true;
    await r.save();
    await registrar(req, {
      accion: 'QUITAR_APARTADO_SALA', entidad: 'Sala', entidadId: r.salaId,
      detalle: `Quitó el apartado de "${r.salaNombre}" (${r.inicio.toLocaleString('es-MX')}) ${r.cliente}`,
    });
    req.app.get('io')?.emit('Sala Actualizada');
    res.json({ ok: true });
  } catch (err) {
    console.error('Quitar apartado:', err);
    res.status(500).json({ mensaje: 'Error al quitar el apartado' });
  }
});
// GET /salas-disponibles

router.get('/', async (req, res) => {
  try {
    const salas = await Sala.find()

    res.json(salas);
  } catch (err) {
    res.status(500).json({ mensaje: 'Error al obtener salas' });
  }
});



router.put('/asignar', auth, async (req, res) => {
  try {
     console.log("📥 Body recibido:", req.body);
    const { abogadoId, salaId } = req.body;

    const sala = await Sala.findById(salaId);
    const abogado = await Abogado.findById(abogadoId);

    console.log("🧠 Sala encontrada:", sala);
    console.log("🧠 Abogado encontrado:", abogado);

    if (!sala || !abogado) {
      return res.status(404).json({ mensaje: 'Sala o abogado no encontrados' });
    }

    if (!sala.disponible) {
      return res.status(400).json({ mensaje: 'La sala ya está ocupada' });
    }

    // Primero quien tiene cita; y un abogado, una sala
    const motivo = await reservas.impedimento(sala, abogado._id);
    if (motivo) return res.status(409).json({ mensaje: motivo });

    // Asignar sala al abogado
    sala.disponible = false;
    sala.abogado_asignado = abogado._id;
    await sala.save();

    // Actualizar ubicación del abogado
    abogado.ubicacion = sala.nombre;
    await abogado.save();

    const io = req.app.get('io');
  io.emit('Sala Actualizada');

    await registrar(req, {
      accion: 'ASIGNAR_SALA',
      entidad: 'Sala',
      entidadId: sala._id,
      detalle: `Sala "${sala.nombre}" asignada a "${abogado.nombre}"`,
    });

    res.json({ mensaje: `✅ Sala '${sala.nombre}' asignada al abogado '${abogado.nombre}'` });
  } catch (error) {
    console.error('❌ Error al asignar sala manualmente:', error);
    res.status(500).json({ mensaje: 'Error interno al asignar sala' });
  }
});


router.put('/liberar/:salaId', auth, async (req, res) => {
  try {
    const sala = await Sala.findById(req.params.salaId);

    if (!sala) return res.status(404).json({ mensaje: 'Sala no encontrada' });

    const abogadoId = sala.abogado_asignado;

    sala.abogado_asignado = null;
    sala.disponible = true;
    await sala.save();

    if (abogadoId) {
      const abogado = await Abogado.findById(abogadoId);
      if (abogado) {
        abogado.ubicacion = '---';
        await abogado.save();
      }
    }

    await registrar(req, {
      accion: 'LIBERAR_SALA',
      entidad: 'Sala',
      entidadId: sala._id,
      detalle: `Sala "${sala.nombre}" liberada`,
    });

    res.json({ mensaje: '✅ Sala liberada correctamente' });
  } catch (err) {
    console.error('❌ Error al liberar sala:', err);
    res.status(500).json({ mensaje: 'Error al liberar sala' });
  }
});


module.exports = router;
