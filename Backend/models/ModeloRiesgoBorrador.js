// Cambios al modelo de riesgo por cliente que todavía no se aprueban (un solo registro).
// No participan en ningún cálculo: eso solo lo hacen las versiones aprobadas (ModeloRiesgoConfig).
const mongoose = require('mongoose');

module.exports = mongoose.model('ModeloRiesgoBorrador', new mongoose.Schema(
  { parametros: { type: mongoose.Schema.Types.Mixed, default: {} }, guardadoPor: { type: String, default: '' } },
  { timestamps: true, minimize: false },
));
