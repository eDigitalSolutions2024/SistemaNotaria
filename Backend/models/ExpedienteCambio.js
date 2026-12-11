// Backend/models/ExpedienteCambio.js
// Historial del expediente de identificación: un documento por movimiento
// (alta, actualización, baja, reactivación) con el motivo y los valores
// anterior y nuevo. Solo se agregan registros: no se editan ni se borran.
const { Schema, model } = require('mongoose');

const CambioSchema = new Schema(
  { campo: String, etiqueta: String, antes: String, despues: String },
  { _id: false }
);

const ExpedienteCambioSchema = new Schema(
  {
    personaId: { type: String, required: true, index: true, immutable: true }, // ClienteGeneral._id
    clienteId: { type: Number, default: null, index: true, immutable: true },
    personaNombre: { type: String, default: '', immutable: true },
    tipo: { type: String, enum: ['ALTA', 'ACTUALIZACION', 'BAJA', 'REACTIVACION'], required: true, immutable: true },
    motivo: { type: String, default: '', immutable: true },
    detalle: { type: String, default: '', immutable: true },
    cambios: { type: [CambioSchema], default: [], immutable: true },
    usuarioId: { type: Number, default: null, immutable: true },
    usuarioNombre: { type: String, default: '', immutable: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

const prohibido = function (next) { next(new Error('El historial del expediente no se puede modificar ni borrar')); };
ExpedienteCambioSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete'],
  prohibido
);
ExpedienteCambioSchema.pre('save', function (next) {
  if (!this.isNew) return prohibido(next);
  return next();
});

module.exports = model('ExpedienteCambio', ExpedienteCambioSchema);
