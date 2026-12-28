// Backend/utils/compareciente.js
// Resuelve los datos del solicitante del instrumento. Art. 13 de las Reglas:
// Anexo 3, inciso a), numerales i), ii), ix) y x).
const Compareciente = require('../models/Compareciente');
const ClienteGeneral = require('../models/ClienteGeneral');
const { esMoral } = require('./expedienteIdentificacion');

const txt = (v) => String(v ?? '').trim();
const CAMPOS = ['nombres', 'primer_apellido', 'segundo_apellido', 'fecha_nacimiento', 'curp', 'rfc',
  'identificacion_nombre', 'identificacion_autoridad', 'identificacion_numero'];
const tomar = (o = {}) => Object.fromEntries(CAMPOS.map((c) => [c, o[c] ?? '']));

// Datos vigentes. De una persona moral se toma su representante. Devuelve null
// si la persona referida ya no existe (o está dada de baja).
function resolver(comp, personas = []) {
  if (!comp) return null;
  let datos;
  if (comp.origen === 'PERSONA') {
    const p = personas.find((x) => String(x._id) === comp.personaId);
    if (!p) return null;
    datos = tomar(esMoral(p) ? p.representante || {} : p);
    // registros anteriores sin nombre desglosado
    if (!txt(datos.nombres) && !esMoral(p)) datos.nombres = p.nombre_completo;
  } else {
    datos = tomar(comp);
  }
  return {
    ...datos,
    nombre_completo: [datos.nombres, datos.primer_apellido, datos.segundo_apellido].map(txt).filter(Boolean).join(' '),
    // bajo este id se guardan sus documentos en el expediente digital
    documentosId: comp.origen === 'PERSONA' ? comp.personaId : String(comp._id),
  };
}

// Lo que falta. CURP y RFC se piden solo "cuando cuente con ellas".
function pendientes(comp, datos, documentos) {
  if (!comp) return ['Indicar quién solicita el instrumento'];
  if (!datos) return ['La persona elegida ya no está en el expediente; vuelva a indicarla'];
  const faltan = [
    ['nombres', 'Nombre(s)'], ['primer_apellido', 'Primer apellido'], ['fecha_nacimiento', 'Fecha de nacimiento'],
    ['identificacion_nombre', 'Nombre de la identificación'], ['identificacion_autoridad', 'Autoridad emisora'],
    ['identificacion_numero', 'Número de identificación'],
  ].filter(([c]) => !txt(datos[c])).map(([, e]) => e);
  if (documentos && !documentos.some((d) => !d.anulado && d.personaId === datos.documentosId && d.categoria === 'Identificación')) {
    faltan.push('Copia de su identificación');
  }
  return faltan;
}

async function personasDe(clienteId) {
  return ClienteGeneral.find({ clienteId, dado_de_baja: { $ne: true } }).sort({ createdAt: 1 }).lean();
}

async function cargar(clienteId, personas) {
  const comp = await Compareciente.findOne({ clienteId }).lean();
  const lista = personas || (comp ? await personasDe(clienteId) : []);
  return { comp, datos: resolver(comp, lista) };
}

// Formato del Aviso PLD
function solicitantePLD(datos, formatearFecha) {
  if (!datos || !datos.nombre_completo) return undefined;
  return {
    nombreCompleto: datos.nombre_completo,
    fechaNacimiento: formatearFecha(datos.fecha_nacimiento),
    curp: txt(datos.curp) || undefined,
    rfc: txt(datos.rfc) || undefined,
    identificacionNombre: txt(datos.identificacion_nombre) || undefined,
    identificacionAutoridad: txt(datos.identificacion_autoridad) || undefined,
    identificacionNumero: txt(datos.identificacion_numero) || undefined,
  };
}

module.exports = { CAMPOS, resolver, pendientes, personasDe, cargar, solicitantePLD };
