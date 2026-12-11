// Versiones de la configuración del modelo de riesgo por cliente (fracc. IV).
// Cada guardado es una versión nueva; no se modifican ni se borran.
const mongoose = require('mongoose');

const configSchema = new mongoose.Schema(
  {
    version: { type: Number, required: true, unique: true },
    paises: [String], // países y jurisdicciones de riesgo que publica la UIF
    actividades: [String], // ocupaciones o giros que la notaría considera de riesgo
    pesos: { type: mongoose.Schema.Types.Mixed, default: {} },
    corteBajo: { type: Number, required: true },
    corteMedio: { type: Number, required: true },
    guardadoPor: { type: String, default: '' },
  },
  { timestamps: true, minimize: false },
);

const prohibir = function () { throw new Error('Las versiones del modelo no se pueden borrar.'); };
for (const op of ['deleteOne', 'deleteMany', 'findOneAndDelete']) configSchema.pre(op, prohibir);

module.exports = mongoose.model('ModeloRiesgoConfig', configSchema);
