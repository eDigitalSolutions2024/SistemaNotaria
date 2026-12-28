// Registro histórico del grado de riesgo y del perfil transaccional de cada
// cliente (fracc. IV). Solo se agregan renglones: se conservan 10 años.
const mongoose = require('mongoose');

const evaluacionSchema = new mongoose.Schema(
  {
    persona: { type: String, required: true, index: true },
    nombre: { type: String, default: '' },
    grado: { type: String, default: '' }, // '' = incompleta
    calculado: { type: String, default: '' },
    puntaje: { type: Number, default: null },
    completo: { type: Boolean, default: false },
    obligatorio: { type: Boolean, default: false },
    ajusteManual: { type: String, default: '' },
    justificacion: { type: String, default: '' },
    factores: [{ _id: false, grupo: String, nombre: String, valor: Number, detalle: String }],
    perfil: { type: mongoose.Schema.Types.Mixed, default: {} },
    minimos: [String], // reglas que fijaron un grado mínimo
    operaciones: { type: Number, default: 0 }, // actos considerados (12 meses)
    motivo: { type: String, enum: ['INICIAL', 'CAMBIO', 'REEVALUACION'], required: true },
    nota: { type: String, default: '' },
    usuario: { type: String, default: 'Sistema' },
    versionModelo: { type: Number, default: 0 },
  },
  { timestamps: true, minimize: false },
);

const prohibir = function () { throw new Error('El historial de riesgo no se puede modificar ni borrar.'); };
for (const op of ['deleteOne', 'deleteMany', 'findOneAndDelete', 'updateOne', 'updateMany', 'findOneAndUpdate']) evaluacionSchema.pre(op, prohibir);

module.exports = mongoose.model('EvaluacionRiesgo', evaluacionSchema);
