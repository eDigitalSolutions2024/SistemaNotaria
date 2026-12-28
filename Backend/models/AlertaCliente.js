// Alertas del consolidado por cliente (Fracc. II). Se conservan como registro
// histórico: no se borran, solo cambian de estado.
const mongoose = require('mongoose');

const alertaSchema = new mongoose.Schema(
  {
    llave: { type: String, required: true, unique: true }, // identifica la misma alerta entre recálculos
    tipo: { type: String, enum: ['ACUMULACION', 'PERFIL_EXCEDIDO', 'FRECUENCIA_EXCEDIDA', 'SIN_PERFIL', 'EVALUACION_PERFIL', 'EVALUACION_RIESGO', 'COINCIDENCIA_LISTA', 'EFECTIVO_PROHIBIDO', 'SIN_FORMA_PAGO', 'MONTO_INUSUAL', 'ACTO_INUSUAL', 'EFECTIVO_INUSUAL', 'PEP_INGRESOS', 'SEGUIMIENTO'], required: true },
    persona: { type: String, required: true, index: true }, // clave de la persona agrupada
    nombre: { type: String, default: '' },
    mensaje: { type: String, default: '' },
    monto: { type: Number, default: null },
    umbral: { type: Number, default: null },
    actos: [String],
    coincidencia: { type: mongoose.Schema.Types.Mixed, default: null }, // entrada de la lista (Fracc. V)
    porConfirmar: { type: Boolean, default: false }, // agrupada solo por nombre
    estado: { type: String, enum: ['ABIERTA', 'ATENDIDA', 'DESCARTADA', 'SIN_EFECTO'], default: 'ABIERTA', index: true },
    historial: [{ _id: false, fecha: { type: Date, default: Date.now }, usuario: String, accion: String, nota: String }],
  },
  { timestamps: true },
);

const prohibir = function () { throw new Error('Las alertas no se pueden borrar.'); };
for (const op of ['deleteOne', 'deleteMany', 'findOneAndDelete']) alertaSchema.pre(op, prohibir);

module.exports = mongoose.model('AlertaCliente', alertaSchema);
