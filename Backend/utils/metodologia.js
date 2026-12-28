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
const AlertaCliente = require('../models/AlertaCliente');
const { PAISES_GAFI, PAISES_REGIMEN_PREFERENTE } = require('./paisesRiesgo');
const { detectarObligacion } = require('../pld/detectorObligacion');
const { ACTIVIDADES_PLD } = require('../pld/umbrales');
const { construirPersonas, norm } = require('./consolidado');

// delito: indicador específico de los arts. 400 Bis o 139 Quáter (art. 10 Septies 1)
const ind = (id, nombre, valor, delito) => ({ id, nombre, valor, ...(delito && { delito }) });
const LAVADO = '400 Bis';
const TERRORISMO = '139 Quáter';
const EN_EFECTIVO = ['EFECTIVO', 'METALES'];
const enPais = (lista) => { const n = new Set(lista.map(norm)); return (v) => n.has(norm(v)); };
const esGafi = enPais(PAISES_GAFI);
const esPreferente = enPais(PAISES_REGIMEN_PREFERENTE);
const esExtranjero = (p) => !!p.pais_nacionalidad && !['mexico', 'mexicana'].includes(norm(p.pais_nacionalidad));
const paisesDe = (p) => [p.pais_nacionalidad, p.pais_domicilio];
const vinculadoGafi = (a) => a.personas.some((p) => paisesDe(p).some(esGafi));
const VALOR_ACTO = { a: 2, b: 3, c_constitucion: 2, c_modificacion: 2, c_fusion: 2, c_escision: 2, c_acciones: 3, d: 3, c_cesion: 3, e: 3 };

const ELEMENTOS = ['actos', 'clientes', 'zonas', 'pagos'];
const mitigante = (nombre, efecto, elementos, evidencia) => ({ nombre, efecto, elementos: [...elementos], evidencia, aplicado: false });

// Propuesta inicial. Los valores y pesos los debe aprobar la notaría.
const PROCEDIMIENTO = `Identificación: se toman los actos vulnerables de los últimos 12 meses registrados en el sistema, con sus clientes, domicilios y formas de pago.
Medición: cada acto recibe en cada elemento el valor del indicador más alto que le aplica (1 bajo, 2 medio, 3 alto). El valor del elemento es el promedio de sus actos. El riesgo inherente es el promedio de los elementos según su peso.
Mitigación: cada mitigante que la notaría aplica reduce el valor de los elementos sobre los que actúa, hasta un máximo de 50 % por elemento. El resultado es el riesgo residual.
Niveles: hasta 1.66 bajo; hasta 2.33 medio; arriba de 2.33 alto.
Acciones según el resultado: BAJO, mantener los controles; MEDIO, plan de acción en un máximo de 6 meses sobre los elementos en medio o alto; ALTO, medidas reforzadas y plan de acción en un máximo de 3 meses, aprobado por el notario.
Revisión: al menos cada 12 meses, y además cuando se detecten riesgos nuevos, cuando cambie la Evaluación Nacional de Riesgos que la UIF dé a conocer, y antes de ofrecer un servicio o canal nuevo o de atender un nuevo tipo de cliente. Los cambios que resulten se aplican en un máximo de 12 meses.
Conservación: cada versión aprobada se guarda en el sistema al menos 10 años.`;

const parametrosBorrador = () => ({
  procedimiento: PROCEDIMIENTO,
  elementos: [
    {
      id: 'actos', nombre: 'Actos u operaciones', peso: 35,
      relacion: 'Actos que permiten mover o disfrazar la titularidad de bienes y recursos.',
      justificacion: 'Tiene el mayor peso porque el acto que se formaliza es el que da forma legal al movimiento de los recursos. Valor 3: actos que facilitan ocultar al dueño real (poder irrevocable, acciones, fideicomisos, cesiones y mutuos). Valor 2: actos que quedan en registro público (inmuebles, constitución y cambios de sociedades).',
      indicadores: [
        ...ACTIVIDADES_PLD.map((a) => ind(a.id, a.nombre, VALOR_ACTO[a.id] || 2)),
        ind('lav_inmueble_efectivo', 'Inmueble pagado con efectivo o metales preciosos', 3, LAVADO),
        ind('ft_acto_extranjero', 'Poder irrevocable, fideicomiso, cesión o mutuo con un extranjero', 3, TERRORISMO),
      ],
    },
    {
      id: 'clientes', nombre: 'Tipo de clientes', peso: 30,
      relacion: 'Clientes cuya naturaleza dificulta conocer al dueño real o el origen de los recursos.',
      justificacion: 'Segundo en peso: quién es el cliente determina si se puede conocer al dueño real y el origen de los recursos. Valor 3 para quienes exigen debida diligencia reforzada o coinciden con una lista.',
      indicadores: [
        ind('lav_pep_mexicana', 'Persona políticamente expuesta mexicana', 2, LAVADO),
        ind('ft_lista', 'Coincidencia con lista de Personas Bloqueadas, ONU u OFAC', 3, TERRORISMO),
        ind('pf_nacional', 'Persona física mexicana', 1), ind('pm_nacional', 'Persona moral mexicana', 2),
        ind('extranjero', 'Extranjero (física o moral)', 2), ind('pep_extranjera', 'Persona políticamente expuesta extranjera', 3, LAVADO),
        ind('riesgo_alto', 'Cliente con grado de riesgo alto', 3), ind('sin_datos', 'Sin datos generales capturados', 3),
      ],
    },
    {
      id: 'zonas', nombre: 'Países y áreas geográficas', peso: 15,
      relacion: 'Domicilio del cliente respecto de la plaza de la notaría, zona fronteriza.',
      justificacion: 'Pesa menos porque la mayoría de los clientes son locales. Se considera que la notaría está en zona fronteriza y los países que señalan el GAFI y la Ley del ISR.',
      indicadores: [
        ind('lav_regimen', 'Nacionalidad o domicilio en régimen fiscal preferente', 3, LAVADO),
        ind('ft_gafi', 'Nacionalidad o domicilio en país señalado por el GAFI', 3, TERRORISMO),
        ind('chihuahua', 'Domicilio en Chihuahua', 1), ind('otro_estado', 'Domicilio en otro estado', 2),
        ind('extranjero', 'Domicilio en el extranjero', 3), ind('sin_datos', 'Sin domicilio capturado', 2),
      ],
    },
    {
      id: 'pagos', nombre: 'Transacciones y canales', peso: 20,
      relacion: 'Medios de pago que ocultan el origen de los recursos y trato sin presencia del cliente.',
      justificacion: 'El efectivo y los metales no dejan rastro y por eso valen 3; la transferencia y la tarjeta quedan registradas en el sistema financiero y valen 1.',
      indicadores: [
        ind('ft_pago_pais', 'Pago de un cliente vinculado con país señalado por el GAFI', 3, TERRORISMO),
        ind('EFECTIVO', 'Efectivo', 3, LAVADO), ind('METALES', 'Metales preciosos', 3, LAVADO), ind('CHEQUE', 'Cheque', 2),
        ind('TRANSFERENCIA', 'Transferencia', 1), ind('TARJETA', 'Tarjeta', 1), ind('OTRO', 'Otra forma de pago', 2),
        ind('no_presencial', 'Por representante o a distancia', 2), ind('sin_dato', 'Forma de pago sin capturar', 2),
      ],
    },
  ],
  mitigantes: [
    mitigante('Expediente único de identificación completo', 10, ['clientes', 'zonas'],
      'Se aplica: antes de cada acto se integra el expediente de cada cliente y de su Beneficiario Controlador con los datos y documentos según su tipo de persona, y se actualiza al menos una vez al año anotando el motivo. Se comprueba: Expedientes digitales (datos y documentos faltantes, historial de cambios) y los PDF de datos generales firmados.'),
    mitigante('Monitoreo, acumulación y alertas por cliente', 10, ['actos', 'clientes', 'pagos'],
      'Se aplica: el sistema reúne los actos de cada cliente, acumula los de los últimos 6 meses y genera alertas por operaciones fuera de su perfil, frecuencia, efectivo y datos faltantes; las revisa cada día. Se comprueba: pantalla Consolidado y alertas, donde queda quién atendió cada alerta y el historial de grado de riesgo.'),
    mitigante('Consulta de listas de personas', 5, ['clientes', 'zonas'],
      'Se aplica: se busca a clientes y comparecientes al capturar la escritura o el trámite. SAT 69-B, OFAC y Naciones Unidas se actualizan solas cada día; Personas Bloqueadas (UIF) y PEP se cargan por archivo. Toda coincidencia se confirma o descarta. Se comprueba: Consolidado y alertas, Listas y búsqueda (fecha de cada lista y revisión de coincidencias).'),
    mitigante('Manual de Políticas Internas vigente', 10, ELEMENTOS,
      'Se aplica: el personal sigue el Manual de Políticas Internas para identificar clientes, clasificar su riesgo, conservar expedientes y presentar avisos. Se comprueba: manual firmado por el notario. Versión y fecha de aprobación: (por completar).'),
    mitigante('Capacitación anual del personal', 5, ELEMENTOS,
      'Se aplica: todo el personal que atiende clientes o integra expedientes se capacita al menos una vez al año en prevención de lavado de dinero y en el uso del sistema. Se comprueba: lista de asistencia, temario y constancias. Fecha de la última capacitación: (por completar).'),
    mitigante('Auditoría anual', 5, ELEMENTOS,
      'Se aplica: una vez al año un auditor revisa el mecanismo y la notaría atiende cada hallazgo. Se comprueba: informe de ARSA Business & Law del 20 de noviembre de 2026 y el registro de la atención a sus hallazgos.'),
  ],
});

const MAX_MITIGACION = 50;
const nivel = (v) => (v == null ? '' : v <= 1.66 ? 'BAJO' : v <= 2.33 ? 'MEDIO' : 'ALTO');
const dos = (v) => (v == null ? null : Math.round(v * 100) / 100);

// Solo acepta cambios de valores, pesos, textos y mitigantes sobre la estructura fija.
function leerParametros(entrada = {}) {
  const base = parametrosBorrador();
  if (typeof entrada.procedimiento === 'string') base.procedimiento = entrada.procedimiento.slice(0, 6000);
  for (const el of base.elementos) {
    const dado = (entrada.elementos || []).find((x) => x.id === el.id) || {};
    if (dado.peso !== undefined) el.peso = Number(dado.peso);
    if (!(el.peso >= 0 && el.peso <= 100)) return { error: `Peso inválido en "${el.nombre}".` };
    if (typeof dado.relacion === 'string') el.relacion = dado.relacion.slice(0, 600);
    if (typeof dado.justificacion === 'string') el.justificacion = dado.justificacion.slice(0, 1500);
    for (const i of el.indicadores) {
      const v = (dado.indicadores || []).find((x) => x.id === i.id)?.valor;
      if (v !== undefined) i.valor = Number(v);
      if (![1, 2, 3].includes(i.valor)) return { error: `El valor de "${i.nombre}" debe ser 1, 2 o 3.` };
    }
  }
  if (Array.isArray(entrada.mitigantes)) {
    base.mitigantes = entrada.mitigantes
      .map((m) => ({
        nombre: String(m?.nombre || '').trim(), efecto: Number(m?.efecto), aplicado: !!m?.aplicado,
        // los guardados antes sin elementos actuaban sobre todos
        elementos: Array.isArray(m?.elementos) ? ELEMENTOS.filter((id) => m.elementos.includes(id)) : [...ELEMENTOS],
        evidencia: String(m?.evidencia || '').slice(0, 600),
      }))
      .filter((m) => m.nombre);
    if (base.mitigantes.some((m) => !(m.efecto >= 0 && m.efecto <= MAX_MITIGACION))) return { error: `Cada mitigante reduce entre 0 y ${MAX_MITIGACION} %.` };
  }
  return { parametros: base };
}

const sumaPesos = (p) => p.elementos.reduce((s, e) => s + e.peso, 0);

// Función pura. actos: [{ inciso, monto, personas: [...], formas: [...], canal }]
function calcular(parametros, actos) {
  const indicadoresDe = {
    // los específicos van primero: en empate de valor el acto se cuenta en ellos
    actos: (a) => [
      a.inciso === 'a' && a.formas.some((f) => EN_EFECTIVO.includes(f)) && 'lav_inmueble_efectivo',
      ['b', 'd', 'c_cesion', 'e'].includes(a.inciso) && a.personas.some(esExtranjero) && 'ft_acto_extranjero',
      a.inciso,
    ].filter(Boolean),
    clientes: (a) => (a.personas.length ? a.personas.flatMap((p) => {
      const extranjero = esExtranjero(p);
      return [
        p.en_lista && 'ft_lista',
        p.pep_mexicana && 'lav_pep_mexicana',
        p.pep_extranjera && 'pep_extranjera',
        (p.grado_riesgo === 'ALTO' || p.riesgo_calculado?.efectivo === 'ALTO') && 'riesgo_alto',
        extranjero ? 'extranjero' : ['MORAL', 'FIDEICOMISO'].includes(p.tipo_persona) ? 'pm_nacional' : 'pf_nacional',
      ].filter(Boolean);
    }) : ['sin_datos']),
    zonas: (a) => {
      const lista = a.personas.map((p) => {
        const pais = norm(p.pais_domicilio);
        if (pais && pais !== 'mexico') return 'extranjero';
        const estado = norm(p.entidad_federativa);
        return !estado ? 'sin_datos' : estado === 'chihuahua' ? 'chihuahua' : 'otro_estado';
      });
      const paises = a.personas.flatMap(paisesDe);
      return [
        paises.some(esGafi) && 'ft_gafi',
        paises.some(esPreferente) && 'lav_regimen',
        ...(lista.length ? lista : ['sin_datos']),
      ].filter(Boolean);
    },
    pagos: (a) => [
      ...(a.formas.length && vinculadoGafi(a) ? ['ft_pago_pais'] : []),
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
    const mitigacion = Math.min(MAX_MITIGACION, parametros.mitigantes
      .filter((m) => m.aplicado && (m.elementos || ELEMENTOS).includes(el.id)).reduce((s, m) => s + m.efecto, 0));
    const residual = valor == null ? null : valor * (1 - mitigacion / 100);
    return {
      id: el.id, nombre: el.nombre, peso: el.peso, valor: dos(valor), nivel: nivel(valor), total, sinDato, indicadores,
      mitigacion, residual: dos(residual), nivelResidual: nivel(residual), exacto: { valor, residual },
    };
  });

  const conDatos = elementos.filter((e) => e.valor != null && e.peso > 0);
  const pesos = conDatos.reduce((s, e) => s + e.peso, 0);
  const promedio = (campo) => (pesos ? conDatos.reduce((s, e) => s + e.exacto[campo] * e.peso, 0) / pesos : null);
  const inherente = promedio('valor');
  const residual = promedio('residual');
  const mitigacion = inherente ? Math.round((1 - residual / inherente) * 100) : 0;

  return {
    elementos: elementos.map(({ exacto, ...e }) => e),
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
  const [escrituras, protocolitos, avisos, generales, clientes, recibos, links, coincidencias] = await Promise.all([
    Escritura.find({ fecha: periodo }).lean(),
    Protocolito.find({ fecha: periodo }).lean(),
    AvisoPLD.find({}).select('escrituraId tipoAviso estado incisoLegal monto montoPrellenado').lean(),
    ClienteGeneral.find({}).lean(),
    Cliente.find({}).select('nombre').lean(),
    Recibo.find({ estatus: { $ne: 'Cancelado' }, tipoTramite: { $in: ['Escritura', 'Protocolito'] } }).select('tipoTramite control pagos').lean(),
    ReciboLink.find({}).lean(),
    AlertaCliente.find({ tipo: 'COINCIDENCIA_LISTA', estado: { $in: ['ABIERTA', 'ATENDIDA'] } }).select('nombre coincidencia').lean(),
  ]);
  // solo las listas de bloqueo y sanciones; las del SAT y PEP no son de terrorismo
  const enLista = new Set(coincidencias.filter((c) => /BLOQ|ONU|OFAC/i.test(c.coincidencia?.lista || '')).map((c) => norm(c.nombre)));

  const formasDe = new Map(); // "Escritura:123" → formas de pago de sus recibos
  const porId = new Map(recibos.map((r) => [String(r._id), r]));
  const sumar = (recibo, control) => {
    const k = `${recibo.tipoTramite}:${control}`;
    formasDe.set(k, [...(formasDe.get(k) || []), ...(recibo.pagos || []).map((p) => p.forma)]);
  };
  recibos.forEach((r) => sumar(r, r.control));
  links.forEach((l) => { const r = porId.get(String(l.reciboId)); if (r) sumar(r, l.control); });

  const avisoDe = new Map(avisos.filter((a) => a.estado !== 'CANCELADO' && a.tipoAviso !== 'MODIFICATORIO').map((a) => [String(a.escrituraId), a]));
  const vigentes = generales.filter((g) => !g.dado_de_baja).map((g) => ({ ...g, en_lista: enLista.has(norm(g.nombre_completo)) }));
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
      // el valor más alto capturado, igual que en el consolidado (art. 10 Septies 2, fr. I)
      monto: Math.max(0, ...[aviso?.monto, aviso?.montoPrellenado, e.valorAvaluo, e.pagoOperacion?.valor].map(Number).filter((m) => m > 0)) || null,
      personas: personasDe(e.clienteId, e.cliente),
      formas: [...new Set([...(e.formasPagoOperacion || []), ...(formasDe.get(`Escritura:${e.numeroControl}`) || []),
        ...(e.pagoOperacion?.pagos || []).map((p) => p.forma)].filter(Boolean))],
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
