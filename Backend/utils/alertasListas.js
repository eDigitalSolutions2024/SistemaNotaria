// Fracc. V: coincidencias de los clientes (y sus relacionados) con las listas.
const ClienteGeneral = require('../models/ClienteGeneral');
const Beneficiario = require('../models/Beneficiario');
const ExpedienteCambio = require('../models/ExpedienteCambio');
const { motivoDe } = require('./listasMotivo');
const { LISTAS, SIN_ALERTA, coincidencias, cargarIndice } = require('./listas');

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const completo = (x = {}) => [x.nombres, x.primer_apellido, x.segundo_apellido].filter(Boolean).join(' ').trim();

// A quién se busca por cada cliente: el cliente, su representante, sus
// beneficiarios controladores y los beneficiarios de sus actos.
function sujetosDe(persona, beneficiarios = new Map()) {
  const sujetos = new Map();
  const poner = (relacion, nombre, rfc = '', curp = '') => {
    if (!norm(nombre)) return;
    const k = `${relacion}|${norm(nombre)}|${rfc}|${curp}`;
    sujetos.set(k, { relacion, nombre, rfc, curp });
  };
  poner('', persona.nombre, persona.rfc, persona.curp);
  for (const g of persona.registros || []) {
    poner('', g.nombre_completo, g.rfc, g.curp);
    poner('Representante', completo(g.representante), g.representante?.rfc, g.representante?.curp);
    for (const b of g.beneficiarios_controladores || []) poner('Beneficiario controlador', completo(b), b.rfc, b.curp);
  }
  for (const id of persona.clienteIds || []) {
    for (const b of beneficiarios.get(Number(id)) || []) {
      poner('Beneficiario de un acto', b.nombre, b.datos?.rfc, b.datos?.curp);
    }
  }
  return [...sujetos.values()];
}

// Función pura: las alertas de coincidencia de una persona.
function alertasDeListas(persona, indice, beneficiarios) {
  const salida = new Map();
  const claves = [persona.clave, persona.curp && `CURP:${persona.curp}`, persona.rfc && `RFC:${persona.rfc}`, `NOMBRE:${norm(persona.nombre)}`].filter(Boolean);
  for (const s of sujetosDe(persona, beneficiarios)) {
    for (const { entrada, por } of coincidencias(indice, s)) {
      if (SIN_ALERTA.test(entrada.situacion || '')) continue;
      const quien = s.relacion ? norm(s.nombre) : '';
      const resto = [entrada.lista, entrada.clave, entrada.situacion || '', quien].join('|');
      const llave = `LISTA|${persona.clave}|${resto}`;
      if (salida.has(llave) && por.startsWith('nombre')) continue;
      const parcial = por === 'nombre parcial';
      const lista = LISTAS[entrada.lista]?.nombre || entrada.lista;
      salida.set(llave, {
        persona: persona.clave,
        nombre: persona.nombre,
        porConfirmar: !persona.identificado,
        tipo: 'COINCIDENCIA_LISTA',
        llave,
        equivalentes: claves.map((c) => `LISTA|${c}|${resto}`),
        monto: null,
        umbral: null,
        actos: [],
        coincidencia: {
          lista: entrada.lista, clave: entrada.clave, nombre: entrada.nombre, situacion: entrada.situacion || '',
          detalle: entrada.detalle || '', rfc: entrada.rfc || [], por, relacion: s.relacion, sujeto: s.nombre,
          motivo: motivoDe(entrada), datos: (entrada.datos || []).map((d) => ({ nombre: d.nombre, valor: d.valor })),
        },
        mensaje: `${parcial ? 'Aviso: coincidencia parcial de nombre (falta o sobra un apellido o nombre)' : `Posible coincidencia por ${por}`} en la lista ${lista}: ${s.relacion ? `${s.relacion.toLowerCase()} «${s.nombre}»` : `«${s.nombre}»`} `
          + `con «${entrada.nombre}»${entrada.situacion ? ` (${entrada.situacion})` : ''}. ${parcial ? 'No se puede saber si es la misma persona: capture el nombre completo y el RFC o CURP, y después confirme o descarte.' : 'Revise y confirme o descarte.'}`,
      });
    }
  }
  return [...salida.values()];
}

// Datos para buscar coincidencias en todas las personas de una corrida.
async function prepararCoincidencias() {
  const [indice, lista] = await Promise.all([
    cargarIndice(),
    Beneficiario.find({ dado_de_baja: { $ne: true } }).select('clienteId nombre datos').lean(),
  ]);
  const beneficiarios = new Map();
  for (const b of lista) beneficiarios.set(Number(b.clienteId), [...(beneficiarios.get(Number(b.clienteId)) || []), b]);
  return (persona) => alertasDeListas(persona, indice, beneficiarios);
}

// Coincidencia confirmada: queda en el expediente (con historial) y el modelo
// de riesgo la toma como grado alto.
async function confirmarEnExpediente(persona, alerta, user, nota) {
  const c = alerta.coincidencia || {};
  const consulta = {
    lista: c.lista,
    fecha: new Date().toISOString().slice(0, 10),
    resultado: 'COINCIDENCIA',
    notas: `${c.relacion ? `${c.relacion} ${c.sujeto}: ` : ''}${c.nombre}. ${nota}`.slice(0, 500),
  };
  const usuario = user?.nombre || '';
  for (const g of persona.registros || []) {
    await ClienteGeneral.updateOne({ _id: g._id }, { $push: { consultas_listas: consulta } });
    await ExpedienteCambio.create({
      personaId: String(g._id), clienteId: g.clienteId, personaNombre: g.nombre_completo,
      tipo: 'ACTUALIZACION', motivo: 'Coincidencia en lista confirmada', detalle: consulta.notas,
      usuarioId: user?.id != null ? Number(user.id) : null, usuarioNombre: usuario,
    });
  }
}

module.exports = { sujetosDe, alertasDeListas, prepararCoincidencias, confirmarEnExpediente };
