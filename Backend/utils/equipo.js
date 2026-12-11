// Backend/utils/equipo.js
// "Equipo" de un usuario: un abogado jefe y todos sus asistentes se ven entre
// sí (lo que uno tiene, el resto del equipo también puede verlo).
//   - ABOGADO   → él + todos los asistentes que lo tienen como abogadoJefe
//   - ASISTENTE → su abogado jefe + todos los asistentes de ese jefe (incluido él)
//   - otros / asistente sin jefe → solo él mismo
const Abogado = require('../models/Abogado');

async function equipoDe(userId) {
  const id = Number(userId);
  if (!Number.isFinite(id)) return { miembros: [], ids: [], nombres: [] };

  const yo = await Abogado.findById(id).select('nombre role abogadoJefe').lean();
  if (!yo) return { miembros: [], ids: [], nombres: [] };

  let jefeId = null;
  if (yo.role === 'ABOGADO') jefeId = yo._id;
  else if (yo.role === 'ASISTENTE' && yo.abogadoJefe != null) jefeId = yo.abogadoJefe;

  let docs = [yo];
  if (jefeId != null) {
    docs = await Abogado.find({ $or: [{ _id: jefeId }, { abogadoJefe: jefeId, role: 'ASISTENTE' }] })
      .select('nombre role').lean();
    if (!docs.some((d) => d._id === yo._id)) docs.push(yo);
  }

  const miembros = docs.map((d) => ({ id: Number(d._id), nombre: d.nombre || '' }));
  return {
    miembros,
    ids: miembros.map((m) => m.id),
    nombres: miembros.map((m) => m.nombre).filter(Boolean),
  };
}

module.exports = { equipoDe };
