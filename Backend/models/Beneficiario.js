// Backend/models/Beneficiario.js
// Beneficiarios designados en un acto (art. 15 de las Reglas LFPIORPI). Se
// anotan al celebrar el acto; su expediente (los mismos datos que un cliente)
// se integra cuando se presentan a ejercer sus derechos. No se borran.
const mongoose = require('mongoose');

const TIPOS = ['HEREDERO', 'LEGATARIO', 'FIDEICOMISARIO', 'OTRO'];

const beneficiarioSchema = new mongoose.Schema({
  clienteId: { type: Number, required: true, index: true },
  nombre: { type: String, required: true, trim: true },
  tipo_beneficiario: { type: String, enum: TIPOS, required: true },
  presentado: { type: Boolean, default: false },
  fecha_presentacion: { type: Date, default: null },
  // Expediente de identificación, con la misma forma que ClienteGeneral
  datos: { type: mongoose.Schema.Types.Mixed, default: null },
  dado_de_baja: { type: Boolean, default: false },
  ultima_actualizacion: {
    fecha: { type: Date, default: null },
    usuario: { type: String, default: '' },
    motivo: { type: String, default: '' },
    detalle: { type: String, default: '' },
  },
}, { timestamps: true, minimize: false });

module.exports = mongoose.model('Beneficiario', beneficiarioSchema);
module.exports.TIPOS = TIPOS;
