// Aplica el modelo de riesgo a los clientes agrupados del consolidado, guarda el
// historial y deja el grado vigente en sus registros de datos generales.
const ClienteGeneral = require('../models/ClienteGeneral');
const EvaluacionRiesgo = require('../models/EvaluacionRiesgo');
const ModeloRiesgoConfig = require('../models/ModeloRiesgoConfig');
const MetodologiaRiesgo = require('../models/MetodologiaRiesgo');
const { parametrosBorrador } = require('./metodologia');
const { evaluar, configInicial, MESES_REEVALUACION } = require('./modeloRiesgo');
const { calcularUmbralPesos } = require('../pld/umbrales');

async function contexto(hoy = new Date()) {
  const [config, aprobada] = await Promise.all([
    ModeloRiesgoConfig.findOne().sort({ version: -1 }).lean(),
    MetodologiaRiesgo.findOne({ estado: 'APROBADA' }).sort({ version: -1 }).lean(),
  ]);
  return {
    config: config ? { ...configInicial(), ...config } : configInicial(),
    metodologia: aprobada?.parametros || parametrosBorrador(), // congruencia con la fracc. III
    umbralInmuebles: calcularUmbralPesos(8000),
    hoy,
  };
}

const clavesDe = (p) => [p.clave, p.curp && `CURP:${p.curp}`, p.rfc && `RFC:${p.rfc}`].filter(Boolean);
const perfilDe = (p) => ({ montoMensual: p.perfil ?? null, actosMensuales: p.perfilActos ?? null, origen: p.origen || '', destino: p.destino || '' });
const firma = (e) => JSON.stringify([e.grado, e.completo, e.obligatorio, e.ajusteManual, perfilDe2(e.perfil)]);
const perfilDe2 = (x = {}) => [x.montoMensual ?? null, x.actosMensuales ?? null, x.origen || '', x.destino || ''];

const renglon = (persona, r, ctx, extra) => ({
  persona: persona.clave, nombre: persona.nombre, grado: r.grado, calculado: r.calculado, puntaje: r.puntaje,
  completo: r.completo, obligatorio: r.obligatorio, ajusteManual: r.ajusteManual, justificacion: r.justificacion,
  factores: r.factores, perfil: perfilDe(persona), versionModelo: ctx.config.version || 0, ...extra,
});

// Devuelve Map clave → { ...resultado, base } (base: fecha de la última evaluación).
async function evaluarClientes(personas, hoy = new Date()) {
  const ctx = await contexto(hoy);
  const historial = await EvaluacionRiesgo.find({}).select('persona grado completo obligatorio ajusteManual perfil motivo createdAt').sort({ createdAt: 1 }).lean();
  const porPersona = new Map();
  for (const h of historial) porPersona.set(h.persona, [...(porPersona.get(h.persona) || []), h]);

  const salida = new Map();
  const nuevas = [];
  const cambios = [];
  for (const p of personas) {
    const r = evaluar(p, ctx);
    if (!p.registros?.length) { salida.set(p.clave, r); continue; } // sin expediente no se registra grado
    const previas = clavesDe(p).flatMap((k) => porPersona.get(k) || []).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    const ultima = previas[previas.length - 1];
    const fila = renglon(p, r, ctx, { motivo: ultima ? 'CAMBIO' : 'INICIAL' });
    if (!ultima || firma(ultima) !== firma(fila)) nuevas.push(fila);
    const base = previas.filter((x) => x.motivo !== 'CAMBIO').pop()?.createdAt || ultima?.createdAt || hoy;
    salida.set(p.clave, { ...r, base: new Date(base) });

    for (const g of p.registros) {
      const c = g.riesgo_calculado || {};
      if ((c.efectivo || '') !== r.grado || !!c.obligatorio !== r.obligatorio || (c.puntaje ?? null) !== r.puntaje) {
        const nuevo = { efectivo: r.grado, calculado: r.calculado, puntaje: r.puntaje, obligatorio: r.obligatorio, completo: r.completo };
        cambios.push({ updateOne: { filter: { _id: g._id }, update: { $set: { riesgo_calculado: nuevo } } } });
      }
    }
  }
  if (nuevas.length) await EvaluacionRiesgo.insertMany(nuevas);
  // directo a la colección: no es una modificación del expediente por una persona
  if (cambios.length) await ClienteGeneral.collection.bulkWrite(cambios);
  return salida;
}

// Reevaluación semestral (más seguida a mayor riesgo).
function alertaReevaluacion(persona, r, hoy = new Date()) {
  if (!r?.base || !persona.actos?.length) return null;
  const toca = new Date(r.base);
  toca.setUTCMonth(toca.getUTCMonth() + MESES_REEVALUACION[r.grado || '']);
  if (toca > hoy) return null;
  return {
    persona: persona.clave, nombre: persona.nombre, porConfirmar: !persona.identificado,
    tipo: 'EVALUACION_RIESGO',
    llave: `RIESGO|${persona.clave}|${r.base.toISOString().slice(0, 10)}`,
    monto: null, umbral: null, actos: [],
    mensaje: `Toca reevaluar su grado de riesgo (actual: ${r.grado || 'incompleto'}; cada ${MESES_REEVALUACION[r.grado || '']} meses). Revise sus datos y anote la conclusión.`,
  };
}

// Deja constancia de una reevaluación hecha por una persona.
async function registrarReevaluacion(persona, usuario, nota) {
  const ctx = await contexto();
  return EvaluacionRiesgo.create(renglon(persona, evaluar(persona, ctx), ctx, { motivo: 'REEVALUACION', usuario, nota }));
}

const historialDe = (persona) => EvaluacionRiesgo.find({ persona: { $in: clavesDe(persona) } }).sort({ createdAt: -1 }).limit(100).lean();

module.exports = { evaluarClientes, alertaReevaluacion, registrarReevaluacion, historialDe };
