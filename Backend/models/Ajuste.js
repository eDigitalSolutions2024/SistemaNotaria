// Ajustes generales del sistema (uno por clave), compartidos por todos los equipos.
const mongoose = require('mongoose');

const AjusteSchema = new mongoose.Schema(
  { clave: { type: String, required: true, unique: true }, valor: { type: String, required: true } },
  { timestamps: true }
);

module.exports = mongoose.model('Ajuste', AjusteSchema);
