// Backend/models/Compareciente.js
// Quien solicita materialmente el instrumento (art. 13 de las Reglas LFPIORPI).
// Uno por cliente. Puede ser una persona ya capturada en datos generales (se
// guarda solo la referencia) o un tercero (se guardan sus datos). El historial
// queda en ExpedienteCambio.
const mongoose = require('mongoose');

const comparecienteSchema = new mongoose.Schema({
  clienteId: { type: Number, required: true, unique: true },
  origen: { type: String, enum: ['PERSONA', 'OTRA'], required: true },
  personaId: { type: String, default: '' }, // ClienteGeneral, si origen = PERSONA
  nombres: { type: String, default: '' },
  primer_apellido: { type: String, default: '' },
  segundo_apellido: { type: String, default: '' },
  fecha_nacimiento: { type: Date, default: null },
  curp: { type: String, default: '' },
  rfc: { type: String, default: '' },
  identificacion_nombre: { type: String, default: '' },
  identificacion_autoridad: { type: String, default: '' },
  identificacion_numero: { type: String, default: '' },
  ultima_actualizacion: {
    fecha: { type: Date, default: null },
    usuario: { type: String, default: '' },
    motivo: { type: String, default: '' },
    detalle: { type: String, default: '' },
  },
}, { timestamps: true });

module.exports = mongoose.model('Compareciente', comparecienteSchema);
