// Cada carga de una lista oficial (Fracc. V). Queda como constancia de qué
// versión se usó y cuándo; las anteriores se marcan inactivas.
const mongoose = require('mongoose');

const listaSchema = new mongoose.Schema(
  {
    lista: { type: String, enum: ['SAT69B', 'OFAC', 'ONU', 'BLOQUEADOS', 'PEP'], required: true, index: true },
    activa: { type: Boolean, default: false },
    origen: { type: String, enum: ['DESCARGA', 'ARCHIVO'], required: true },
    usuario: { type: String, default: '' },
    archivo: { type: String, default: '' },
    publicada: { type: String, default: '' }, // fecha que declara la propia lista
    total: { type: Number, default: 0 },
    huella: { type: String, default: '' }, // para no recargar un archivo igual
    revisada: { type: Date, default: Date.now }, // última vez que se consultó la fuente
    error: { type: String, default: '' }, // último intento de descarga fallido
  },
  { timestamps: true },
);

module.exports = mongoose.model('ListaOficial', listaSchema);
