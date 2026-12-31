const mongoose = require('mongoose');

const clienteSchema = new mongoose.Schema({
  _id: { type: Number },
  nombre: { type: String, required: true },
  // partes del nombre: con ellas se prellenan los datos generales
  nombres: { type: String, default: '' },
  primer_apellido: { type: String, default: '' },
  segundo_apellido: { type: String, default: '' },
  numero_telefono: { type: String, default: ''},
  hora_llegada: { type: Date, default: Date.now },
  abogado_asignado: { type: Number, ref: 'Abogado' },
  estado: { type: String, default: 'Asignado' } ,// puede ser "pendiente", "asignado", etc.
  en_espera:{type: Boolean, default: false},
  motivo: {type: String, default: ''},
  accion: {type: String, default: ''},
  servicio:{ type: String, default: ''},
  tieneCita: { type: Boolean, default: false},
  salaElegida: { type: String, default: '' }, // si queda en espera, entra a esta al desocuparse el abogado
  citaEventoId: { type: String, default: '' }, // cita del calendario con la que llegó
  abogado_preferido: { type: Number, default: null },  // ID numérico del abogado con el que tiene cita
  creadoPor: { type: String, default: '' },
  // Solo sirve para tomar número de escritura: no aparece en Expedientes
  // digitales ni se le exigen datos generales.
  sinExpediente: { type: Boolean, default: false },

},{_id: false});

module.exports = mongoose.model('Cliente', clienteSchema);
