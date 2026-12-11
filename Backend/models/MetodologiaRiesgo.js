// Versiones de la metodología de evaluación de riesgos (arts. 10 Septies a 10
// Septies 6). No se borran y las aprobadas no se modifican: se conservan 10 años.
const mongoose = require('mongoose');

const metodologiaSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true, unique: true },
    estado: { type: String, enum: ['BORRADOR', 'APROBADA'], default: 'BORRADOR', index: true },
    parametros: { type: mongoose.Schema.Types.Mixed, required: true },
    resultado: { type: mongoose.Schema.Types.Mixed, default: null }, // foto al aprobar
    observaciones: { type: String, default: '' },
    creadoPor: { type: String, default: '' },
    aprobadoPor: { type: String, default: '' },
    fechaAprobacion: { type: Date, default: null },
  },
  { timestamps: true, minimize: false },
);

const prohibir = function () { throw new Error('Las versiones de la metodología no se pueden borrar.'); };
for (const op of ['deleteOne', 'deleteMany', 'findOneAndDelete']) metodologiaSchema.pre(op, prohibir);

module.exports = mongoose.model('MetodologiaRiesgo', metodologiaSchema);
