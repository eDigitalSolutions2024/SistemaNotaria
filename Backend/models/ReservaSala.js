const mongoose = require('mongoose');

// Sala apartada para una cita. El horario es el mismo de la cita del calendario.
const reservaSchema = new mongoose.Schema({
  salaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Sala', required: true },
  salaNombre: { type: String, default: '' },
  inicio: { type: Date, required: true },
  fin: { type: Date, required: true },
  abogadoId: { type: Number, default: null },
  abogadoNombre: { type: String, default: '' },
  cliente: { type: String, default: '' },
  eventoId: { type: String, default: '', index: true }, // cita en Outlook
  creadoPor: { type: Number, default: null },
  cancelada: { type: Boolean, default: false },
}, { timestamps: true });

reservaSchema.index({ inicio: 1, fin: 1 });

module.exports = mongoose.model('ReservaSala', reservaSchema);
