// Avisos de 24 horas (art. 18, fr. VI LFPIORPI; arts. 26 Bis, 26 Bis 1 y 27 de
// las Reglas). Se conservan 10 años: no se pueden borrar.
const mongoose = require('mongoose');

const MOTIVOS = {
  SOSPECHA: 'Conducta o comportamiento inusitado del cliente (aviso por sospecha)',
  INDICIOS: 'Hechos o indicios conocidos por otras fuentes',
  LISTA_BLOQUEADOS: 'Cliente en la lista de Personas Bloqueadas',
};

const schema = new mongoose.Schema(
  {
    clienteId: { type: Number, required: true, index: true },
    clienteNombre: { type: String, default: '' },
    numeroControl: { type: Number, default: null }, // escritura relacionada, si la hay
    motivo: { type: String, enum: Object.keys(MOTIVOS), required: true },
    conocidoEn: { type: Date, required: true },
    venceEn: { type: Date, required: true },
    descripcion: { type: String, required: true },
    estado: { type: String, enum: ['PENDIENTE', 'PRESENTADO', 'DESCARTADO'], default: 'PENDIENTE', index: true },
    folio: { type: String, default: '' },
    presentadoEn: { type: Date, default: null },
    acusePath: { type: String, default: '' },
    xmlContenido: { type: String, default: '' },
    historial: [{ _id: false, fecha: Date, usuario: String, accion: String, nota: String }],
  },
  { timestamps: true },
);

const prohibir = function () { throw new Error('Los avisos de 24 horas no se pueden borrar.'); };
for (const op of ['deleteOne', 'deleteMany', 'findOneAndDelete']) schema.pre(op, prohibir);

const Aviso24h = mongoose.model('Aviso24h', schema);
Aviso24h.MOTIVOS = MOTIVOS;
module.exports = Aviso24h;
