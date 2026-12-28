// Personas y empresas de la versión vigente de cada lista oficial. Es una copia
// de datos públicos o cargados: se reemplaza completa con cada versión.
const mongoose = require('mongoose');

const entradaSchema = new mongoose.Schema(
  {
    version: { type: mongoose.Schema.Types.ObjectId, required: true, index: true }, // ListaOficial
    lista: { type: String, required: true },
    clave: { type: String, required: true }, // identifica a la entrada entre versiones
    nombre: { type: String, required: true },
    alias: [String],
    rfc: [String],
    curp: [String],
    situacion: { type: String, default: '' },
    detalle: { type: String, default: '' },
    datos: [{ _id: false, nombre: String, valor: String }], // fechas, oficios, nacionalidad…
  },
  { versionKey: false },
);

module.exports = mongoose.model('EntradaLista', entradaSchema);
