'use strict';

// Personas que un aviso toma del expediente del cliente de la escritura:
// comparecientes, beneficiarios controladores y solicitante.
const ClienteGeneral = require('../models/ClienteGeneral');
const { datosComparecientePLD, beneficiariosPLD } = require('../utils/expedienteIdentificacion');

// Solo se completan avisos que todavía se pueden trabajar. Con XML generado,
// presentado o cancelado no se agrega nada.
const ESTADOS_COMPLETABLES = ['PENDIENTE', 'PENDIENTE_DECLARANOT', 'LISTO', 'NO_APLICA'];

function formatFechaPLD(date) {
  if (!date) return undefined;
  const d = new Date(date);
  if (isNaN(d)) return undefined;
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

// Las escrituras guardan el número en "clienteId" y el nombre en "cliente";
// las antiguas, el número en "cliente".
function clienteDe(escritura) {
  const n = Number(escritura?.clienteId ?? escritura?.cliente);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// nombre_completo se preserva sin inferencia de partes — separación confirmada por usuario en UI
function buildCompareciente(persona) {
  return {
    tipoPersona:      'FISICA',
    nombreCompleto:   persona.nombre_completo || undefined,
    fechaNacimiento:  formatFechaPLD(persona.fecha_nacimiento),
    rfc:              persona.rfc  || undefined,
    curp:             persona.curp || undefined,
    nacionalidad:     'MEXICANA',
    domicilio:        [persona.domicilio, persona.colonia].filter(Boolean).join(', ') || undefined,
    rol:              persona.rol  || undefined,
    clienteGeneralId: String(persona._id),
    ...datosComparecientePLD(persona, formatFechaPLD),
  };
}

async function personasDeAviso(escritura) {
  const clienteId = clienteDe(escritura);
  if (!clienteId) return { comparecientes: [], beneficiariosControladores: [], solicitante: undefined };
  const personas = await ClienteGeneral.find({ clienteId, dado_de_baja: { $ne: true } }).sort({ createdAt: 1 }).lean();
  const solicitantes = require('../utils/compareciente');
  return {
    comparecientes: personas.map(buildCompareciente),
    beneficiariosControladores: beneficiariosPLD(personas, formatFechaPLD),
    solicitante: solicitantes.solicitantePLD((await solicitantes.cargar(clienteId, personas)).datos, formatFechaPLD),
  };
}

const nombreDe = (c) => String(c.nombreCompleto || c.denominacionRazon || [c.nombre, c.apellidoPaterno, c.apellidoMaterno].filter(Boolean).join(' ')).trim().toUpperCase();

// Agrega lo que falte, sin tocar lo que ya está. Si alguien editó a mano los
// comparecientes, solo se agregan cuando lo pide ("forzar").
async function completarPersonas(aviso, escritura, usuario, { forzar = false, motivo = '' } = {}) {
  if (!ESTADOS_COMPLETABLES.includes(aviso.estado)) return { agregados: [] };
  const datos = await personasDeAviso(escritura);
  const agregados = [];
  const editadoAMano = aviso.historialEstados.some((h) => h.evento === 'COMPARECIENTES_ACTUALIZADOS');

  if (forzar || !editadoAMano) {
    const ids = new Set(aviso.comparecientes.map((c) => c.clienteGeneralId).filter(Boolean));
    const nombres = new Set(aviso.comparecientes.map((c) => nombreDe(c)).filter(Boolean));
    const nuevos = datos.comparecientes.filter((c) => !ids.has(c.clienteGeneralId) && !nombres.has(nombreDe(c)));
    if (nuevos.length) {
      aviso.comparecientes.push(...nuevos);
      agregados.push(`${nuevos.length} compareciente(s)`);
    }
  }
  if (!aviso.beneficiariosControladores.length && datos.beneficiariosControladores.length) {
    aviso.beneficiariosControladores = datos.beneficiariosControladores;
    agregados.push('beneficiario controlador');
  }
  if (!aviso.solicitante?.nombreCompleto && datos.solicitante) {
    aviso.solicitante = datos.solicitante;
    agregados.push('solicitante');
  }

  if (agregados.length) {
    aviso.historialEstados.push({
      estadoDesde: aviso.estado, estadoHasta: aviso.estado, evento: 'PERSONAS_COMPLETADAS',
      fecha: new Date(), usuario, motivo, nota: `Se tomó del expediente del cliente: ${agregados.join(', ')}.`,
    });
    aviso.updatedBy = usuario;
    await aviso.save();
  }
  return { agregados };
}

module.exports = { ESTADOS_COMPLETABLES, clienteDe, formatFechaPLD, buildCompareciente, personasDeAviso, completarPersonas };
