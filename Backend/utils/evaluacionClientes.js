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
// Cada operación nueva o cambio de puntaje deja su evaluación, aunque el grado no cambie.
const firma = (e) => JSON.stringify([e.grado, e.completo, e.obligatorio, e.ajusteManual, perfilDe2(e.perfil), e.operaciones || 0, e.puntaje ?? null]);
const perfilDe2 = (x = {}) => [x.montoMensual ?? null, x.actosMensuales ?? null, x.origen || '', x.destino || ''];

const renglon = (persona, r, ctx, extra) => ({
  persona: persona.clave, nombre: persona.nombre, grado: r.grado, calculado: r.calculado, puntaje: r.puntaje,
  completo: r.completo, obligatorio: r.obligatorio, ajusteManual: r.ajusteManual, justificacion: r.justificacion,
  factores: r.factores, perfil: perfilDe(persona), minimos: r.minimos, operaciones: (persona.actos || []).length, versionModelo: ctx.config.version || 0, ...extra,
});

// Devuelve Map clave → { ...resultado, base } (base: fecha de la última evaluación).
async function evaluarClientes(personas, hoy = new Date()) {
  const ctx = await contexto(hoy);
  const historial = await EvaluacionRiesgo.find({}).select('persona grado puntaje completo obligatorio ajusteManual perfil operaciones motivo createdAt').sort({ createdAt: 1 }).lean();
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
      // factores, faltantes y mínimos se guardan para explicar el grado en pantalla
      const nuevo = { efectivo: r.grado, calculado: r.calculado, puntaje: r.puntaje, obligatorio: r.obligatorio, completo: r.completo,
        faltan: r.faltan, minimos: r.minimos, factores: r.factores.map(({ nombre, peso, valor, detalle }) => ({ nombre, peso, valor, detalle })) };
      const resumen = (x) => JSON.stringify([x.efectivo || '', x.calculado || '', x.puntaje ?? null, !!x.obligatorio, x.faltan || [], x.minimos || [],
        (x.factores || []).map((f) => [f.nombre, f.peso, f.valor, f.detalle])]);
      if (resumen(c) !== resumen(nuevo)) {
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

// Art. 23 Bis 3: avisa cuando una PEP mexicana opera más de lo que explican sus ingresos.
function alertaPep(persona, r) {
  if (!r?.pepExcede) return null;
  const dinero = (n) => `$${Number(n).toLocaleString('es-MX')}`;
  return {
    persona: persona.clave, nombre: persona.nombre, porConfirmar: !persona.identificado,
    tipo: 'PEP_INGRESOS',
    llave: `PEPING|${persona.clave}|${new Date().getUTCFullYear()}`,
    monto: r.pepExcede.operado, umbral: r.pepExcede.anual, actos: [],
    mensaje: `Persona políticamente expuesta mexicana: operó ${dinero(r.pepExcede.operado)} en 12 meses y sus ingresos anuales aproximados son ${dinero(r.pepExcede.anual)}. Revise si corresponde con sus funciones y el origen de los recursos.`,
  };
}

// Fracc. V: una alerta por cada acto de un cliente de riesgo alto, PEP, listado o de país de riesgo.
function alertasSeguimiento(persona, r, desde) {
  if (!r?.seguimiento?.length) return [];
  const constancia = r.grado === 'ALTO' && r.seguimiento.some((m) => m.includes('políticamente'));
  return persona.actos.filter((a) => !a.cancelado && new Date(a.fecha) >= desde).map((a) => ({
    persona: persona.clave, nombre: persona.nombre, porConfirmar: !persona.identificado,
    tipo: 'SEGUIMIENTO',
    llave: `SEGUI|${persona.clave}|${a.key}`,
    monto: a.monto, umbral: null, actos: [a.key],
    mensaje: `${a.tipo} ${a.control} (${a.tramite || a.actividad}): seguimiento reforzado por ${r.seguimiento.join('; ')}. Pida el cuestionario de origen y destino de los recursos y revise la operación${constancia ? '; además se requiere la constancia de aprobación' : ''}.`,
  }));
}

// Deja constancia de una reevaluación hecha por una persona.
async function registrarReevaluacion(persona, usuario, nota) {
  const ctx = await contexto();
  return EvaluacionRiesgo.create(renglon(persona, evaluar(persona, ctx), ctx, { motivo: 'REEVALUACION', usuario, nota }));
}

const historialDe = (persona) => EvaluacionRiesgo.find({ persona: { $in: clavesDe(persona) } }).sort({ createdAt: -1 }).limit(100).lean();

module.exports = { clavesDe, alertaPep, alertasSeguimiento, evaluarClientes, alertaReevaluacion, registrarReevaluacion, historialDe };
