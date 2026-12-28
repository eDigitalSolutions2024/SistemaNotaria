// Backend/models/ExpedienteDocumento.js
// Digitalización del expediente de una Escritura. Cada documento escaneado es
// un registro; los que se suben juntos comparten `lote` (una "sesión de
// escaneo"), lo que forma el historial. Nunca se borra físicamente: "anular"
// solo marca el registro (el archivo se conserva en disco) para no perder
// evidencia.
const { Schema, model } = require('mongoose');

const ExpedienteDocumentoSchema = new Schema(
  {
    // Raíz del expediente: el Cliente (turno). Los documentos creados antes de
    // esta columna se rellenan solos al consultar el expediente del cliente.
    clienteId: { type: Number, default: null, index: true },
    // Trámite al que pertenece. control=null → documento "general" del cliente.
    tramiteTipo: { type: String, enum: ['Escritura', 'Protocolito'], default: 'Escritura' },
    control: { type: Number, default: null, index: true }, // Escritura.numeroControl | Protocolito.numeroTramite
    // Persona (ClienteGeneral) a la que pertenece el documento, si aplica.
    personaId: { type: String, default: '' },
    personaNombre: { type: String, default: '' },
    // Carpeta en disco. Vacío = esquema anterior (carpeta = control).
    carpeta: { type: String, default: '' },
    lote: { type: String, required: true, index: true },    // id de la sesión de escaneo
    loteNota: { type: String, default: '' },

    categoria: { type: String, default: 'Otros' }, // ej. Identificación, Predial…
    nombreOriginal: { type: String, required: true },
    archivo: { type: String, required: true }, // nombre en disco (uuid.ext)
    mime: { type: String, required: true },
    bytes: { type: Number, required: true },
    sha256: { type: String, required: true, index: true },

    subidoPorId: { type: Number, default: null },
    subidoPorNombre: { type: String, default: '' },

    anulado: { type: Boolean, default: false },
    anuladoPorNombre: { type: String, default: '' },
    anuladoMotivo: { type: String, default: '' },
    anuladoAt: { type: Date, default: null },
  },
  { timestamps: true }
);

ExpedienteDocumentoSchema.index({ control: 1, tramiteTipo: 1, createdAt: -1 });
ExpedienteDocumentoSchema.index({ clienteId: 1, createdAt: -1 });

// se conservan 10 años: no se borran
for (const op of ['deleteOne', 'deleteMany', 'findOneAndDelete']) {
  ExpedienteDocumentoSchema.pre(op, function () { throw new Error('Los documentos del expediente no se pueden borrar.'); });
}

module.exports = model('ExpedienteDocumento', ExpedienteDocumentoSchema);
