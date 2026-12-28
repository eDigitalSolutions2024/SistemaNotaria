// Reglas de las salas apartadas:
//  - una sala no se aparta dos veces en el mismo horario;
//  - un abogado ocupa una sola sala a la vez;
//  - quien tiene cita va primero: sin cita solo se usa una sala que no esté
//    apartada en los próximos 30 minutos.
const Sala = require('../models/Sala');
const Abogado = require('../models/Abogado');
const ReservaSala = require('../models/ReservaSala');

const MARGEN_MIN = 30;
const hora = (d) => d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
const tramo = (r) => `${hora(r.inicio)} a ${hora(r.fin)}`;
const encima = (inicio, fin) => ({ cancelada: { $ne: true }, inicio: { $lt: fin }, fin: { $gt: inicio } });
const ventanaAhora = () => {
  const ahora = new Date();
  return { ahora, limite: new Date(ahora.getTime() + MARGEN_MIN * 60000) };
};

// revisar y apartar van juntos: dos personas no pueden ganar la misma sala
let turno = Promise.resolve();
const enFila = (fn) => {
  const paso = turno.then(fn, fn);
  turno = paso.catch(() => {});
  return paso;
};

const error = (mensaje, status = 409) => Object.assign(new Error(mensaje), { status });

async function disponibles(inicio, fin, menos = null) {
  const [salas, reservas] = await Promise.all([
    Sala.find().lean(),
    ReservaSala.find({ ...encima(inicio, fin), _id: { $ne: menos } }).sort({ inicio: 1 }).lean(),
  ]);
  const { ahora, limite } = ventanaAhora();
  const esAhora = inicio < limite && fin > ahora; // además cuenta quién está dentro en este momento
  return salas.map((s) => {
    const r = reservas.find((x) => String(x.salaId) === String(s._id));
    let ocupadaPor = r ? `Apartada ${tramo(r)}${r.abogadoNombre ? ` · ${r.abogadoNombre}` : ''}` : '';
    if (!ocupadaPor && esAhora && s.disponible === false) ocupadaPor = 'Ocupada en este momento';
    return { _id: s._id, nombre: s.nombre, libre: !ocupadaPor, ocupadaPor };
  });
}

function apartar({ salaId, inicio, fin, abogadoId = null, abogadoNombre = '', cliente = '', creadoPor = null, eventoId = '', menos = null }) {
  return enFila(async () => {
    if (!(inicio < fin)) throw error('La hora de fin debe ser posterior al inicio.', 400);
    const sala = (await disponibles(inicio, fin, menos)).find((s) => String(s._id) === String(salaId));
    if (!sala) throw error('Sala no encontrada.', 404);
    if (!sala.libre) throw error(`${sala.nombre} no está libre a esa hora. ${sala.ocupadaPor}.`);
    if (abogadoId != null) {
      const otra = await ReservaSala.findOne({ ...encima(inicio, fin), abogadoId, _id: { $ne: menos } }).lean();
      if (otra) throw error(`${abogadoNombre || 'El abogado'} ya tiene apartada ${otra.salaNombre} de ${tramo(otra)}.`);
    }
    return ReservaSala.create({ salaId: sala._id, salaNombre: sala.nombre, inicio, fin, abogadoId, abogadoNombre, cliente, creadoPor, eventoId });
  });
}

// ¿Por qué este abogado no puede entrar ahora a esta sala? ('' = sí puede)
async function impedimento(sala, abogadoId, propiaId = null) {
  const { ahora, limite } = ventanaAhora();
  const suya = await Sala.findOne({ abogado_asignado: abogadoId, _id: { $ne: sala._id } }).lean();
  if (suya) return `Ese abogado ya ocupa ${suya.nombre}. Libérela primero.`;
  const r = await ReservaSala.findOne({ ...encima(ahora, limite), salaId: sala._id, abogadoId: { $ne: Number(abogadoId) }, _id: { $ne: propiaId } }).sort({ inicio: 1 }).lean();
  return r ? `${sala.nombre} está apartada de ${tramo(r)}${r.abogadoNombre ? ` para ${r.abogadoNombre}` : ''}.` : '';
}

// Sala para asignar sola: primero la que apartó con cita, si no, una sin apartados cercanos.
async function salaParaAbogado(abogadoId) {
  const { ahora, limite } = ventanaAhora();
  if (await Sala.findOne({ abogado_asignado: abogadoId })) return null;
  const vigentes = await ReservaSala.find(encima(ahora, limite)).sort({ inicio: 1 }).lean();
  const propia = vigentes.find((r) => r.abogadoId === Number(abogadoId));
  if (propia) {
    const s = await Sala.findOne({ _id: propia.salaId, disponible: true });
    if (s) return s;
  }
  return Sala.findOne({ disponible: true, _id: { $nin: vigentes.map((r) => r.salaId) } });
}

const palabras = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .split(/\s+/).filter((x) => x.length > 2 && x !== 'lic');

// El abogado de la cita: el que manda la pantalla o el que se llama como el calendario.
async function abogadoDeCita(id, nombreCalendario) {
  if (id != null && Number.isFinite(Number(id))) {
    const a = await Abogado.findById(Number(id)).lean();
    if (a) return a;
  }
  const buscado = palabras(nombreCalendario);
  if (buscado.length < 2) return null;
  const todos = await Abogado.find().lean();
  return todos.find((a) => { const n = palabras(a.nombre); return buscado.every((x) => n.includes(x)); }) || null;
}

// Llegó el cliente de una cita: su abogado entra a la sala que se apartó (o a la elegida).
async function recibirCita({ abogado, eventoId, salaId }) {
  const propia = eventoId ? await ReservaSala.findOne({ eventoId, cancelada: { $ne: true } }) : null;
  const id = propia?.salaId || salaId;
  if (!id) return {};
  if (propia && propia.abogadoId !== abogado._id) {
    Object.assign(propia, { abogadoId: abogado._id, abogadoNombre: abogado.nombre });
    await propia.save();
  }
  const sala = await Sala.findById(id);
  if (!sala) return {};
  if (!sala.disponible) return { aviso: `${sala.nombre} todavía está ocupada.` };
  const motivo = await impedimento(sala, abogado._id, propia?._id);
  if (motivo) return { aviso: motivo };
  Object.assign(sala, { disponible: false, abogado_asignado: abogado._id });
  await sala.save();
  abogado.ubicacion = sala.nombre;
  await abogado.save();
  return { sala: sala.nombre };
}

// Terminó la atención: lo que quedaba apartado para esa cita se libera
const terminarCita = (eventoId) => (eventoId ? ReservaSala.updateMany({ eventoId }, { cancelada: true }) : null);

// Lo que se cambió directamente en Outlook: cita borrada = sala libre; cita movida = apartado movido.
// Solo se actúa sobre lo que Outlook informa, nunca porque una cita "no aparezca".
async function reflejarOutlook({ borradas = [], cambiadas = [] }) {
  if (borradas.length) await ReservaSala.updateMany({ eventoId: { $in: borradas }, cancelada: { $ne: true } }, { cancelada: true });
  if (!cambiadas.length) return;
  const apartados = await ReservaSala.find({ eventoId: { $in: cambiadas.map((c) => c.eventId) }, cancelada: { $ne: true } });
  for (const r of apartados) {
    const c = cambiadas.find((x) => x.eventId === r.eventoId);
    const inicio = new Date(c.start);
    const fin = new Date(c.end);
    if (!(inicio < fin) || (+inicio === +r.inicio && +fin === +r.fin)) continue;
    Object.assign(r, { inicio, fin });
    await r.save();
  }
}

// Apartar (o cambiar, o quitar) la sala de una cita que ya existe.
async function salaDeCita({ eventoId, salaId, cita, abogado, creadoPor }) {
  const anterior = await ReservaSala.findOne({ eventoId, cancelada: { $ne: true } });
  let nueva = null;
  if (salaId) {
    nueva = await apartar({
      salaId, eventoId, inicio: cita.inicio, fin: cita.fin, cliente: cita.titulo, creadoPor, menos: anterior?._id,
      abogadoId: anterior?.abogadoId ?? abogado?._id ?? null, abogadoNombre: anterior?.abogadoNombre || abogado?.nombre || '',
    });
  }
  if (anterior) { anterior.cancelada = true; await anterior.save(); } // solo si la nueva sí se pudo
  return nueva;
}

module.exports = { salaDeCita, reflejarOutlook, MARGEN_MIN, disponibles, apartar, impedimento, salaParaAbogado, abogadoDeCita, recibirCita, terminarCita };
