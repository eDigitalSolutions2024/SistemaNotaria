// Backend/utils/metodologia.js
// Fracc. III: cálculo del riesgo de la notaría sobre los actos vulnerables de
// los últimos 12 meses. Cada acto cae en un indicador por elemento (el de mayor
// valor que le aplique); el elemento vale el promedio de sus actos.
const ClienteGeneral = require('../models/ClienteGeneral');
const Cliente = require('../models/Cliente');
const Escritura = require('../models/Escritura');
const Protocolito = require('../models/Protocolito');
const AvisoPLD = require('../models/AvisoPLD');
const Recibo = require('../models/Recibo');
const ReciboLink = require('../models/ReciboLink');
const { detectarObligacion } = require('../pld/detectorObligacion');
const { ACTIVIDADES_PLD } = require('../pld/umbrales');
const { construirPersonas, norm } = require('./consolidado');

const ind = (id, nombre, valor) => ({ id, nombre, valor });
const VALOR_ACTO = { a: 2, b: 3, c_constitucion: 2, c_modificacion: 2, c_fusion: 2, c_escision: 2, c_acciones: 3, d: 3, c_cesion: 3, e: 3 };

// Propuesta inicial. Los valores y pesos los debe aprobar la notaría.
const parametrosBorrador = () => ({
  elementos: [
    {
      id: 'actos', nombre: 'Actos u operaciones', peso: 35,
      relacion: 'Actos que permiten mover o disfrazar la titularidad de bienes y recursos.',
      indicadores: ACTIVIDADES_PLD.map((a) => ind(a.id, a.nombre, VALOR_ACTO[a.id] || 2)),
    },
    {
      id: 'clientes', nombre: 'Tipo de clientes', peso: 30,
      relacion: 'Clientes cuya naturaleza dificulta conocer al dueño real o el origen de los recursos.',
      indicadores: [
        ind('pf_nacional', 'Persona física mexicana', 1), ind('pm_nacional', 'Persona moral mexicana', 2),
        ind('extranjero', 'Extranjero (física o moral)', 2), ind('pep_extranjera', 'Persona políticamente expuesta extranjera', 3),
        ind('riesgo_alto', 'Cliente con grado de riesgo alto', 3), ind('sin_datos', 'Sin datos generales capturados', 3),
      ],
    },
    {
      id: 'zonas', nombre: 'Países y áreas geográficas', peso: 15,
      relacion: 'Domicilio del cliente respecto de la plaza de la notaría, zona fronteriza.',
      indicadores: [
        ind('chihuahua', 'Domicilio en Chihuahua', 1), ind('otro_estado', 'Domicilio en otro estado', 2),
        ind('extranjero', 'Domicilio en el extranjero', 3), ind('sin_datos', 'Sin domicilio capturado', 2),
      ],
    },
    {
      id: 'pagos', nombre: 'Transacciones y canales', peso: 20,
      relacion: 'Medios de pago que ocultan el origen de los recursos y trato sin presencia del cliente.',
      indicadores: [
        ind('EFECTIVO', 'Efectivo', 3), ind('METALES', 'Metales preciosos', 3), ind('CHEQUE', 'Cheque', 2),
        ind('TRANSFERENCIA', 'Transferencia', 1), ind('TARJETA', 'Tarjeta', 1), ind('OTRO', 'Otra forma de pago', 2),
        ind('no_presencial', 'Por representante o a distancia', 2), ind('sin_dato', 'Forma de pago sin capturar', 2),
      ],
    },
  ],
  mitigantes: [
    { nombre: 'Expediente único de identificación completo', efecto: 10, aplicado: false },
    { nombre: 'Monitoreo, acumulación y alertas por cliente', efecto: 10, aplicado: false },
    { nombre: 'Consulta de listas de personas', efecto: 5, aplicado: false },
    { nombre: 'Manual de Políticas Internas vigente', efecto: 10, aplicado: false },
    { nombre: 'Capacitación anual del personal', efecto: 5, aplicado: false },
    { nombre: 'Auditoría anual', efecto: 5, aplicado: false },
  ],
});

const MAX_MITIGACION = 50;
const nivel = (v) => (v == null ? '' : v <= 1.66 ? 'BAJO' : v <= 2.33 ? 'MEDIO' : 'ALTO');
const dos = (v) => (v == null ? null : Math.round(v * 100) / 100);

// Solo acepta cambios de valores, pesos, textos y mitigantes sobre la estructura fija.
function leerParametros(entrada = {}) {
  const base = parametrosBorrador();
  for (const el of base.elementos) {
    const dado = (entrada.elementos || []).find((x) => x.id === el.id) || {};
    if (dado.peso !== undefined) el.peso = Number(dado.peso);
    if (!(el.peso >= 0 && el.peso <= 100)) return { error: `Peso inválido en "${el.nombre}".` };
    if (typeof dado.relacion === 'string') el.relacion = dado.relacion.slice(0, 600);
    for (const i of el.indicadores) {
      const v = (dado.indicadores || []).find((x) => x.id === i.id)?.valor;
      if (v !== undefined) i.valor = Number(v);
      if (![1, 2, 3].includes(i.valor)) return { error: `El valor de "${i.nombre}" debe ser 1, 2 o 3.` };
    }
  }
  if (Array.isArray(entrada.mitigantes)) {
    base.mitigantes = entrada.mitigantes
      .map((m) => ({ nombre: String(m?.nombre || '').trim(), efecto: Number(m?.efecto), aplicado: !!m?.aplicado }))
      .filter((m) => m.nombre);
    if (base.mitigantes.some((m) => !(m.efecto >= 0 && m.efecto <= MAX_MITIGACION))) return { error: `Cada mitigante reduce entre 0 y ${MAX_MITIGACION} %.` };
  }
  return { parametros: base };
}

const sumaPesos = (p) => p.elementos.reduce((s, e) => s + e.peso, 0);

// Función pura. actos: [{ inciso, monto, personas: [...], formas: [...], canal }]
function calcular(parametros, actos) {
  const indicadoresDe = {
    actos: (a) => [a.inciso],
    clientes: (a) => (a.personas.length ? a.personas.flatMap((p) => {
      const extranjero = p.pais_nacionalidad && !['mexico', 'mexicana'].includes(norm(p.pais_nacionalidad));
      return [
        p.pep_extranjera && 'pep_extranjera',
        (p.grado_riesgo === 'ALTO' || p.riesgo_calculado?.efectivo === 'ALTO') && 'riesgo_alto',
        extranjero ? 'extranjero' : p.tipo_persona === 'MORAL' ? 'pm_nacional' : 'pf_nacional',
      ].filter(Boolean);
    }) : ['sin_datos']),
    zonas: (a) => {
      const lista = a.personas.map((p) => {
        const pais = norm(p.pais_domicilio);
        if (pais && pais !== 'mexico') return 'extranjero';
        const estado = norm(p.entidad_federativa);
        return !estado ? 'sin_datos' : estado === 'chihuahua' ? 'chihuahua' : 'otro_estado';
      });
      return lista.length ? lista : ['sin_datos'];
    },
    pagos: (a) => [
      ...(a.formas.length ? a.formas : ['sin_dato']),
      ...(['REPRESENTANTE', 'A_DISTANCIA'].includes(a.canal) ? ['no_presencial'] : []),
    ],
  };

  const elementos = parametros.elementos.map((el) => {
    const porId = new Map(el.indicadores.map((i) => [i.id, { ...i, actos: 0 }]));
    for (const a of actos) {
      const aplican = indicadoresDe[el.id](a).map((id) => porId.get(id)).filter(Boolean);
      if (!aplican.length) continue;
      aplican.reduce((m, x) => (x.valor > m.valor ? x : m)).actos += 1;
    }
    const indicadores = [...porId.values()];
    const total = indicadores.reduce((s, i) => s + i.actos, 0);
    const valor = total ? indicadores.reduce((s, i) => s + i.valor * i.actos, 0) / total : null;
    const sinDato = indicadores.filter((i) => i.id.startsWith('sin_')).reduce((s, i) => s + i.actos, 0);
    return { id: el.id, nombre: el.nombre, peso: el.peso, valor: dos(valor), nivel: nivel(valor), total, sinDato, indicadores };
  });

  const conDatos = elementos.filter((e) => e.valor != null && e.peso > 0);
  const pesos = conDatos.reduce((s, e) => s + e.peso, 0);
  const inherente = pesos ? conDatos.reduce((s, e) => s + e.valor * e.peso, 0) / pesos : null;
  const mitigacion = Math.min(MAX_MITIGACION, parametros.mitigantes.filter((m) => m.aplicado).reduce((s, m) => s + m.efecto, 0));
  const residual = inherente == null ? null : inherente * (1 - mitigacion / 100);

  return {
    elementos,
    inherente: dos(inherente),
    nivelInherente: nivel(inherente),
    mitigacion,
    residual: dos(residual),
    nivelResidual: nivel(residual),
  };
}

// Actos vulnerables de los 12 meses anteriores, con sus clientes y formas de pago.
async function cargarDatos(hoy = new Date()) {
  const desde = new Date(hoy);
  desde.setUTCFullYear(desde.getUTCFullYear() - 1);
  const periodo = { $gte: desde, $lte: hoy };
  const [escrituras, protocolitos, avisos, generales, clientes, recibos, links] = await Promise.all([
    Escritura.find({ fecha: periodo }).lean(),
    Protocolito.find({ fecha: periodo }).lean(),
    AvisoPLD.find({}).select('escrituraId tipoAviso estado incisoLegal monto montoPrellenado').lean(),
    ClienteGeneral.find({}).lean(),
    Cliente.find({}).select('nombre').lean(),
    Recibo.find({ estatus: { $ne: 'Cancelado' }, tipoTramite: { $in: ['Escritura', 'Protocolito'] } }).select('tipoTramite control pagos').lean(),
    ReciboLink.find({}).lean(),
  ]);

  const formasDe = new Map(); // "Escritura:123" → formas de pago de sus recibos
  const porId = new Map(recibos.map((r) => [String(r._id), r]));
  const sumar = (recibo, control) => {
    const k = `${recibo.tipoTramite}:${control}`;
    formasDe.set(k, [...(formasDe.get(k) || []), ...(recibo.pagos || []).map((p) => p.forma)]);
  };
  recibos.forEach((r) => sumar(r, r.control));
  links.forEach((l) => { const r = porId.get(String(l.reciboId)); if (r) sumar(r, l.control); });

  const avisoDe = new Map(avisos.filter((a) => a.estado !== 'CANCELADO' && a.tipoAviso !== 'MODIFICATORIO').map((a) => [String(a.escrituraId), a]));
  const vigentes = generales.filter((g) => !g.dado_de_baja);
  const personasDe = (id, referencia) => {
    const ref = String(referencia ?? '').trim();
    const n = id ?? (/^\d+$/.test(ref) ? Number(ref) : null);
    return n == null ? [] : vigentes.filter((g) => Number(g.clienteId) === Number(n));
  };

  const actos = [];
  let sinClasificar = 0;
  const agregar = (inciso, datos) => {
    if (!inciso) { sinClasificar += 1; return; }
    actos.push({ inciso, ...datos });
  };
  const incisoDe = (tramite, fecha) => detectarObligacion({ tipoTramite: tramite, fecha }).actividad?.id;

  const escriturasVigentes = escrituras.filter((e) => !e.foliosCancelados?.cancelado);
  for (const e of escriturasVigentes) {
    const aviso = avisoDe.get(String(e._id));
    agregar(aviso?.incisoLegal || incisoDe(e.tipoTramite, e.fecha), {
      monto: [aviso?.monto, aviso?.montoPrellenado, e.valorAvaluo].find((m) => m > 0) ?? null,
      personas: personasDe(e.clienteId, e.cliente),
      formas: [...(e.formasPagoOperacion || []), ...(formasDe.get(`Escritura:${e.numeroControl}`) || [])],
      canal: e.canalAtencion || '',
    });
  }
  for (const t of protocolitos) {
    agregar(incisoDe(t.tipoTramite, t.fecha), {
      monto: null,
      personas: personasDe(t.clienteId, t.cliente),
      formas: formasDe.get(`Protocolito:${t.numeroTramite}`) || [],
      canal: '',
    });
  }

  const numeroClientes = construirPersonas({ clientes, generales, escrituras: escriturasVigentes, protocolitos, avisos })
    .filter((p) => p.actos.some((a) => ACTIVIDADES_PLD.some((x) => x.id === a.inciso))).length;
  const primera = [...escriturasVigentes, ...protocolitos].map((x) => new Date(x.fecha).getTime()).sort((a, b) => a - b)[0];

  return {
    desde,
    hasta: hoy,
    actos,
    totales: {
      actos: actos.length,
      clientes: numeroClientes,
      monto: actos.reduce((s, a) => s + (a.monto || 0), 0),
      sinClasificar,
    },
    // menos de 12 meses de historia: la metodología es inicial (art. 10 Septies 2)
    historiaCompleta: !!primera && primera <= desde.getTime() + 31 * 24 * 60 * 60 * 1000,
  };
}

async function evaluar(parametros, hoy) {
  const { actos, ...datos } = await cargarDatos(hoy);
  return { ...datos, ...calcular(parametros, actos) };
}

module.exports = { parametrosBorrador, leerParametros, sumaPesos, calcular, cargarDatos, evaluar };
