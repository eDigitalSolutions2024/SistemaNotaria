// backend/models/Escritura.js
const { Schema, model } = require('mongoose');

// Helper: convierte a número o null
const numOrNull = (v) => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const EscrituraSchema = new Schema(
  {
    numeroControl: { type: Number, required: true, unique: true, index: true },
    tipoTramite: { type: String, required: true },

    // guarda el ID del cliente (en tu caso viene como string en el front)
    // si quieres que sea Number (porque en Compass tu _id es Number),
    // cambia a: { type: Number, required: true, index: true, set: numOrNull }
    cliente: { type: String, required: true, index: true },

    // Id real del Cliente (turno). `cliente` puede traer el nombre (legado);
    // este campo es el ancla estable del expediente digital.
    clienteId: { type: Number, default: null, index: true },

    fecha: { type: Date, required: true },
    abogado: { type: String, required: true, index: true },

    volumen: { type: String }, // si prefieres número, cambia a Number
    folioDesde: { type: Number },
    folioHasta: { type: Number },
    horaLecturaInicio: { type: String, default: null }, // "HH:mm"
    horaLecturaFin: { type: String, default: null }, // "HH:mm"

    // ===== CAMPOS (recibo/resumen) =====
    totalImpuestos: { type: Number, default: null, set: numOrNull },
    valorAvaluo: { type: Number, default: null, set: numOrNull },
    totalGastosExtra: { type: Number, default: null, set: numOrNull },
    totalHonorarios: { type: Number, default: null, set: numOrNull },

    // referencia al presupuesto usado para esta escritura
    presupuestoId: {
      type: Schema.Types.ObjectId,
      ref: 'Presupuesto',
      default: null,
      index: true,
    },

    // ===== Inspección IA del documento de Poder (al tomar número) =====
    // Informativo, no bloquea: el abogado ya trae el Word redactado con el
    // cliente y lo sube al tomar el número; Claude lo revisa y da un
    // porcentaje + sugerencias, pero la decisión de proceder es suya.
    poderInspeccion: {
      porcentaje: { type: Number, default: null },
      resumen: { type: String, default: '' },
      sugerencias: { type: [String], default: [] },
      comparacionDatos: {
        type: [{
          persona: { type: String, default: '' },
          campo: { type: String, default: '' },
          esperado: { type: String, default: '' },
          coincide: { type: Boolean, default: false },
          nota: { type: String, default: '' },
          _id: false,
        }],
        default: [],
      },
      archivoNombre: { type: String, default: '' },
      archivoPath: { type: String, default: '' },
      fecha: { type: Date, default: null },
    },

    // ===== CAMPOS operativos / estatus =====
    observaciones: { type: String, default: '' },
    estatus_entrega: {
      type: String,
      enum: ['Pendiente', 'Entregado'],
      default: 'Pendiente',
      index: true,
    },
    estatus_recibo: {
      type: String,
      enum: ['SIN_RECIBO', 'CON_RECIBO', 'JUSTIFICADO'],
      default: 'SIN_RECIBO',
      index: true,
    },

    // ===== Justificante =====
    justificante_text: { type: String },
    justificante_by: { type: String },
    justificante_at: { type: Date },

    // ==========================================================
    // ✅✅ NUEVO: CAMPOS DEL MODAL "ESTATUS" (para guardar todo)
    // ==========================================================

    // checks de documentación (objeto de booleans)
    // ejemplo:
    // { predial:true, agua:false, luz:true, ... }
    documentos: {
      type: Object,
      default: {},
    },

    // textarea: comentarios
    comentariosEstatus: { type: String, default: '' },

    // textarea: documentación faltante
    documentacionFaltante: { type: String, default: '' },

    // date: fecha envío NTD
    fechaEnvioNTD: { type: Date, default: null },

    // Cómo se pagó la operación y por qué canal se atendió (prevención de lavado)
    formasPagoOperacion: { type: [String], default: [] },
    canalAtencion: { type: String, default: '' },
    // { categoria, valor, pagos:[{forma,monto,fecha}], anticipado, historial } (Fracc. VI)
    pagoOperacion: { type: Schema.Types.Mixed, default: null },

    // ===== Folios cancelados =====
    // Marca puramente informativa: el número se tomó pero los folios quedaron
    // inutilizables. NO libera folios ni cambia ningún cálculo de volumen; solo
    // pinta el renglón en rojo y guarda quién/cuándo/por qué.
    foliosCancelados: {
      cancelado: { type: Boolean, default: false, index: true },
      justificacion: { type: String, default: '' },
      por: { type: String, default: '' },
      fecha: { type: Date, default: null },
    },

    // ===== Folios no entregados =====
    // Marca informativa: quien tenga el permiso `marcarFoliosNoEntregados`
    // señala que los folios de esta escritura aún no se le han entregado.
    // No bloquea nada ni cambia el volumen; guarda quién/cuándo/nota.
    foliosNoEntregados: {
      marcado: { type: Boolean, default: false, index: true },
      nota: { type: String, default: '' },
      por: { type: String, default: '' },
      fecha: { type: Date, default: null },
    },

    // ===== Trazabilidad =====
    createdBy: { type: String },
    updatedBy: { type: String },

    // ===== Custodia física del expediente (abogado ⇄ recepción) =====
    // Estado denormalizado para lectura rápida en tablas; el historial
    // completo e inmutable vive en la colección CustodiaEvento.
    custodia: {
      estado: {
        type: String,
        enum: ['CON_ABOGADO', 'ENVIADO_A_RECEPCION', 'EN_RECEPCION', 'ENTREGADO_PENDIENTE_CONFIRMACION'],
        default: 'CON_ABOGADO',
      },
      abogadoId: { type: Number, default: null },
      abogadoNombre: { type: String, default: '' },
      actualizadoEn: { type: Date, default: null },
      actualizadoPor: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

module.exports = model('Escritura', EscrituraSchema);
