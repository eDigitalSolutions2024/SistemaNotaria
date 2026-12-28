// Backend/utils/consolidado.js
// Fracc. II: junta los actos de cada Cliente, acumula montos en periodos de
// seis meses (art. 19 de las Reglas) y genera alertas de perfil transaccional
// (arts. 23 Ter 1 y 2).
//
// La persona se identifica por CURP o RFC (cada visita crea un número de
// cliente distinto). Sin ninguno de los dos se agrupa por nombre y se marca
// "por confirmar".
const Cliente = require('../models/Cliente');
const ClienteGeneral = require('../models/ClienteGeneral');
const Escritura = require('../models/Escritura');
const Protocolito = require('../models/Protocolito');
const AvisoPLD = require('../models/AvisoPLD');
const AlertaCliente = require('../models/AlertaCliente');
const Recibo = require('../models/Recibo');
const ReciboLink = require('../models/ReciboLink');
const { detectarObligacion, calcularFechaVencimiento } = require('../pld/detectorObligacion');
const { ACTIVIDADES_PLD, calcularUmbralPesos } = require('../pld/umbrales');

const MESES = 6;
// La alerta de "perfil incompleto" aplica a actos desde que existe el perfil,
// para no llenar la pantalla con los anteriores.
const PERFIL_DESDE = new Date('2026-12-09T00:00:00Z');
const CAMPOS_PERFIL = [
  ['monto_mensual_estimado', 'perfil', 'monto mensual'],
  ['actos_mensuales_estimados', 'perfilActos', 'número de actos al mes'],
  ['origen_recursos', 'origen', 'origen de los recursos'],
  ['destino_recursos', 'destino', 'destino de los recursos'],
];
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const clavePersonal = (v) => {
  const s = String(v || '').toUpperCase().replace(/[^A-Z0-9Ñ&]/g, '');
  // Se ignoran los RFC genéricos (público en general / extranjeros).
  return s.length >= 10 && !/^(XAXX|XEXX)/.test(s) ? s : '';
};
const sumarMeses = (fecha, meses) => {
  const d = new Date(fecha);
  const dia = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + meses);
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimo));
  return d;
};
const dia = (f) => new Date(f).toISOString().slice(0, 10).split('-').reverse().join('/');
const pesos = (n) => `$${Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 })}`;

// Une los registros de datos generales que comparten CURP o RFC.
function agruparPersonas(generales) {
  const padre = generales.map((_, i) => i);
  const raiz = (i) => (padre[i] === i ? i : (padre[i] = raiz(padre[i])));
  const vistos = new Map();
  generales.forEach((g, i) => {
    for (const k of [clavePersonal(g.curp), clavePersonal(g.rfc)].filter(Boolean)) {
      if (vistos.has(k)) padre[raiz(i)] = raiz(vistos.get(k));
      else vistos.set(k, i);
    }
  });
  const grupos = new Map();
  generales.forEach((g, i) => grupos.set(raiz(i), [...(grupos.get(raiz(i)) || []), g]));
  return [...grupos.values()];
}

// Función pura: de los registros de la base a la lista de personas con sus actos.
function construirPersonas({ clientes = [], generales = [], escrituras = [], protocolitos = [], avisos = [], recibos = [], links = [] }) {
  const pagosDe = new Map(); // "Escritura:123" → formas de pago de sus recibos
  const reciboPorId = new Map(recibos.map((r) => [String(r._id), r]));
  const sumarPago = (r, control) => {
    const k = `${r.tipoTramite}:${control}`;
    pagosDe.set(k, [...(pagosDe.get(k) || []), ...(r.pagos || []).map((x) => x.forma)]);
  };
  recibos.forEach((r) => sumarPago(r, r.control));
  links.forEach((l) => { const r = reciboPorId.get(String(l.reciboId)); if (r) sumarPago(r, l.control); });

  const personas = new Map(); // clave → persona
  const porCliente = new Map(); // clienteId → [{ persona, rol }]
  const nombreCliente = new Map(clientes.map((c) => [Number(c._id), c.nombre || '']));

  const nueva = (clave, datos) => {
    if (!personas.has(clave)) personas.set(clave, { clave, rfc: '', curp: '', perfil: null, perfilActos: null, origen: '', destino: '', identificado: false, clienteIds: new Set(), actos: [], ...datos });
    return personas.get(clave);
  };
  const porNombre = (nombre) => nueva(`NOMBRE:${norm(nombre)}`, { nombre });

  for (const grupo of agruparPersonas(generales.filter((g) => !g.dado_de_baja && norm(g.nombre_completo)))) {
    const recientes = [...grupo].sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    const curp = grupo.map((g) => clavePersonal(g.curp)).filter(Boolean).sort()[0] || '';
    const rfc = grupo.map((g) => clavePersonal(g.rfc)).filter(Boolean).sort()[0] || '';
    const nombre = recientes[0].nombre_completo;
    const clave = curp ? `CURP:${curp}` : rfc ? `RFC:${rfc}` : `NOMBRE:${norm(nombre)}`;
    const p = nueva(clave, { nombre, curp, rfc, identificado: !!(curp || rfc) });
    for (const [campo, destino] of CAMPOS_PERFIL) {
      p[destino] = recientes.find((g) => (typeof g[campo] === 'number' ? g[campo] > 0 : String(g[campo] || '').trim()))?.[campo] ?? p[destino];
    }
    p.registros = [...(p.registros || []), ...grupo];
    for (const g of grupo) {
      p.clienteIds.add(Number(g.clienteId));
      const lista = porCliente.get(Number(g.clienteId)) || [];
      if (!lista.some((x) => x.persona === p)) porCliente.set(Number(g.clienteId), [...lista, { persona: p, rol: g.rol || '' }]);
    }
  }

  const agregar = (acto, referencia) => {
    const ref = String(referencia ?? '').trim();
    const id = acto.clienteId ?? (/^\d+$/.test(ref) ? Number(ref) : null);
    acto.clienteId = id;
    const dueños = id != null ? porCliente.get(Number(id)) : null;
    if (dueños?.length) {
      dueños.forEach(({ persona, rol }) => persona.actos.push({ ...acto, rol }));
      return;
    }
    const nombre = (/^\d+$/.test(ref) ? '' : ref) || nombreCliente.get(Number(id)) || '';
    if (!norm(nombre)) return;
    const p = porNombre(nombre);
    if (id != null) p.clienteIds.add(Number(id));
    p.actos.push({ ...acto, rol: '' });
  };

  const avisoDe = new Map();
  for (const a of avisos) {
    if (a.estado !== 'CANCELADO' && a.tipoAviso !== 'MODIFICATORIO') avisoDe.set(String(a.escrituraId), a);
  }
  const actividadDe = (inciso, tramite, fecha) =>
    ACTIVIDADES_PLD.find((x) => x.id === inciso) || detectarObligacion({ tipoTramite: tramite, fecha }).actividad;
  const datosActividad = (a) => ({
    inciso: a?.id || '',
    actividad: a?.nombre || '',
    umbral: a?.requiereMonto ? calcularUmbralPesos(a.umbralUMAs) : null,
  });

  for (const e of escrituras) {
    const aviso = avisoDe.get(String(e._id));
    // art. 17 fr. XII: cuenta el valor más alto que se haya capturado
    const monto = Math.max(0, ...[aviso?.monto, aviso?.montoPrellenado, e.valorAvaluo, e.pagoOperacion?.valor].map(Number).filter((m) => m > 0)) || null;
    agregar({
      key: `E:${e.numeroControl}`, tipo: 'Escritura', control: e.numeroControl, tramite: e.tipoTramite,
      fecha: e.fecha, abogado: e.abogado || '', clienteId: e.clienteId ?? null, monto,
      cancelado: !!e.foliosCancelados?.cancelado, avisoEstado: aviso?.estado || '',
      formas: [...(e.formasPagoOperacion || []), ...(pagosDe.get(`Escritura:${e.numeroControl}`) || [])],
      pago: e.pagoOperacion || null, formasOperacion: e.formasPagoOperacion || [],
      // marcado a mano como no vulnerable: no suma ni tiene límite
      ...datosActividad(aviso?.clasificacionManual?.inciso === 'NO_APLICA' ? null : actividadDe(aviso?.incisoLegal, e.tipoTramite, e.fecha)),
    }, e.cliente);
  }
  for (const t of protocolitos) {
    agregar({
      key: `P:${t.numeroTramite}`, tipo: 'Trámite', control: t.numeroTramite, tramite: t.tipoTramite,
      fecha: t.fecha, abogado: t.abogado || '', clienteId: t.clienteId ?? null, monto: null,
      cancelado: false, avisoEstado: '', formas: pagosDe.get(`Protocolito:${t.numeroTramite}`) || [],
      ...datosActividad(actividadDe('', t.tipoTramite, t.fecha)),
    }, t.cliente);
  }

  for (const p of personas.values()) p.actos.sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
  return [...personas.values()];
}

// Acumulación por actividad: periodos de hasta seis meses desde el primer acto.
// Los actos que solos ya alcanzan el umbral se avisan por separado y no se suman.
function acumulaciones(persona, hoy = new Date()) {
  const alcanzadas = [];
  const abiertas = [];
  const grupos = new Map();
  for (const a of persona.actos) {
    if (a.cancelado || !a.umbral || !a.monto || a.monto >= a.umbral) continue;
    grupos.set(a.inciso, [...(grupos.get(a.inciso) || []), a]);
  }
  for (const [inciso, actos] of grupos) {
    let ventana = null;
    for (const a of actos) {
      if (!ventana || new Date(a.fecha) >= ventana.hasta) {
        ventana = { inciso, actividad: a.actividad, umbral: a.umbral, desde: new Date(a.fecha), hasta: sumarMeses(a.fecha, MESES), total: 0, actos: [] };
      }
      ventana.actos.push(a);
      ventana.total += a.monto;
      if (ventana.total >= ventana.umbral) {
        alcanzadas.push(ventana);
        ventana = null;
      }
    }
    if (ventana && ventana.hasta > hoy) abiertas.push(ventana);
  }
  return { alcanzadas, abiertas };
}

// Parámetros del perfil por historial (propuesta que la notaría debe aprobar).
const VECES_PROMEDIO = 2; // monto inusual: más de 2 veces su promedio
const MIN_ACTOS_PREVIOS = 2; // con menos actos anteriores no hay costumbre que comparar
const EN_EFECTIVO = ['EFECTIVO', 'METALES'];
const formasDe = (a) => [...new Set([...(a.formas || []), ...((a.pago?.pagos || []).map((x) => x.forma))].filter(Boolean))];
const claseDe = (a) => a.inciso || norm(a.tramite);
const enOrden = (actos) => actos.filter((a) => !a.cancelado).sort((x, y) => new Date(x.fecha) - new Date(y.fecha) || Number(x.control) - Number(y.control));
const promedio = (actos) => (actos.length ? actos.reduce((s, a) => s + a.monto, 0) / actos.length : null);

// Actos que se apartan de lo que la persona había hecho antes (art. 23 Ter 2).
function inusuales(persona) {
  const actos = enOrden(persona.actos);
  const salida = [];
  actos.forEach((a, i) => {
    const previos = actos.slice(0, i);
    if (previos.length < MIN_ACTOS_PREVIOS || new Date(a.fecha) < PERFIL_DESDE) return;
    const nombre = `${a.tipo} ${a.control} (${a.tramite || a.actividad})`;
    const conMonto = previos.filter((x) => x.monto);
    const media = promedio(conMonto);
    if (conMonto.length >= MIN_ACTOS_PREVIOS && a.monto > VECES_PROMEDIO * media) {
      salida.push({ tipo: 'MONTO_INUSUAL', acto: a, monto: a.monto, umbral: Math.round(media * 100) / 100,
        mensaje: `${nombre}: ${pesos(a.monto)} es más de ${VECES_PROMEDIO} veces su promedio anterior (${pesos(media)}).` });
    }
    if (claseDe(a) && !previos.some((x) => claseDe(x) === claseDe(a))) {
      salida.push({ tipo: 'ACTO_INUSUAL', acto: a, monto: a.monto, umbral: null,
        mensaje: `${nombre}: es un tipo de acto que no había realizado en sus ${previos.length} actos anteriores.` });
    }
    if (formasDe(a).some((f) => EN_EFECTIVO.includes(f)) && !previos.some((x) => formasDe(x).some((f) => EN_EFECTIVO.includes(f)))) {
      salida.push({ tipo: 'EFECTIVO_INUSUAL', acto: a, monto: a.monto, umbral: null,
        mensaje: `${nombre}: primera vez que paga en efectivo o metales preciosos.` });
    }
  });
  return salida;
}

// Lo que realmente ha hecho en 12 meses, para compararlo con lo declarado.
function perfilReal(persona, hoy = new Date()) {
  const desde = sumarMeses(hoy, -12);
  const actos = enOrden(persona.actos).filter((a) => new Date(a.fecha) >= desde);
  const conMonto = actos.filter((a) => a.monto);
  const porMes = new Map();
  for (const a of actos) {
    const mes = new Date(a.fecha).toISOString().slice(0, 7);
    const m = porMes.get(mes) || { n: 0, monto: 0 };
    porMes.set(mes, { n: m.n + 1, monto: m.monto + (a.monto || 0) });
  }
  const meses = [...porMes.values()];
  return {
    actos: actos.length,
    total: conMonto.reduce((s, a) => s + a.monto, 0),
    promedio: promedio(conMonto),
    maximoMes: meses.length ? Math.max(...meses.map((m) => m.monto)) : null,
    actosMes: meses.length ? Math.max(...meses.map((m) => m.n)) : null,
    tipos: [...new Set(actos.map((a) => a.actividad || a.tramite).filter(Boolean))],
    formas: [...new Set(actos.flatMap(formasDe))],
  };
}

// Función pura: alertas que corresponden hoy a una persona.
function alertasDe(persona, hoy = new Date(), ultimaEvaluacion = null) {
  const base = { persona: persona.clave, nombre: persona.nombre, porConfirmar: !persona.identificado };
  const salida = [];

  for (const v of acumulaciones(persona, hoy).alcanzadas) {
    const ultimo = v.actos[v.actos.length - 1];
    salida.push({
      ...base,
      tipo: 'ACUMULACION',
      llave: `ACUM|${persona.clave}|${v.inciso}|${v.actos[0].key}`,
      monto: v.total,
      umbral: v.umbral,
      actos: v.actos.map((a) => a.key),
      mensaje: `${v.actividad}: ${v.actos.length} actos entre ${dia(v.desde)} y ${dia(ultimo.fecha)} suman ${pesos(v.total)} (umbral ${pesos(v.umbral)}). `
        + `Revise la presentación del aviso; fecha límite ${dia(calcularFechaVencimiento(ultimo.fecha))}.`,
    });
  }

  const vigentes = persona.actos.filter((a) => !a.cancelado);
  if (persona.perfil > 0) {
    const meses = new Map();
    for (const a of vigentes.filter((x) => x.monto)) {
      const mes = new Date(a.fecha).toISOString().slice(0, 7);
      meses.set(mes, [...(meses.get(mes) || []), a]);
    }
    for (const [mes, actos] of meses) {
      const total = actos.reduce((s, a) => s + a.monto, 0);
      if (total <= persona.perfil) continue;
      salida.push({
        ...base,
        tipo: 'PERFIL_EXCEDIDO',
        llave: `PERFIL|${persona.clave}|${mes}`,
        monto: total,
        umbral: persona.perfil,
        actos: actos.map((a) => a.key),
        mensaje: `En ${mes.split('-').reverse().join('/')} operó ${pesos(total)}, más que el máximo mensual que declaró (${pesos(persona.perfil)}).`,
      });
    }
  }

  const porMes = new Map();
  for (const a of vigentes) {
    const mes = new Date(a.fecha).toISOString().slice(0, 7);
    porMes.set(mes, [...(porMes.get(mes) || []), a]);
  }
  if (persona.perfilActos > 0) {
    for (const [mes, actos] of porMes) {
      if (actos.length <= persona.perfilActos) continue;
      salida.push({
        ...base,
        tipo: 'FRECUENCIA_EXCEDIDA',
        llave: `FREC|${persona.clave}|${mes}`,
        monto: null,
        umbral: null,
        actos: actos.map((a) => a.key),
        mensaje: `En ${mes.split('-').reverse().join('/')} realizó ${actos.length} actos; declaró un máximo de ${persona.perfilActos} al mes.`,
      });
    }
  }

  for (const x of inusuales(persona)) {
    salida.push({ ...base, tipo: x.tipo, llave: `${x.tipo}|${persona.clave}|${x.acto.key}`, monto: x.monto, umbral: x.umbral, actos: [x.acto.key], mensaje: x.mensaje });
  }

  const faltan = CAMPOS_PERFIL.filter(([, destino]) => !persona[destino]).map(([, , texto]) => texto);
  const nuevos = vigentes.filter((a) => new Date(a.fecha) >= PERFIL_DESDE);
  if (faltan.length && nuevos.length) {
    salida.push({
      ...base,
      tipo: 'SIN_PERFIL',
      llave: `SINPERFIL|${persona.clave}`,
      monto: null,
      umbral: null,
      actos: nuevos.map((a) => a.key),
      mensaje: `Falta capturar su perfil transaccional en datos generales: ${faltan.join(', ')}.`,
    });
  }

  // Evaluación semestral del perfil. Si solo hubo un acto, el perfil se
  // integra con lo de ese acto y no se reevalúa (art. 23 Ter 1, último párrafo).
  if (vigentes.length >= 2) {
    const desde = new Date(ultimaEvaluacion || vigentes[0].fecha);
    if (sumarMeses(desde, MESES) <= hoy) {
      salida.push({
        ...base,
        tipo: 'EVALUACION_PERFIL',
        llave: `EVAL|${persona.clave}|${desde.toISOString().slice(0, 10)}`,
        monto: null,
        umbral: null,
        actos: [],
        mensaje: `Toca evaluar el perfil transaccional (${ultimaEvaluacion ? 'última evaluación' : 'primer acto'}: ${dia(desde)}). `
          + 'Revise si cambia el monto mensual declarado y anote la conclusión al atender la alerta.',
      });
    }
  }
  return salida;
}

async function cargarPersonas() {
  const [clientes, generales, escrituras, protocolitos, avisos, recibos, links] = await Promise.all([
    Cliente.find({}).select('nombre abogado_asignado abogado_preferido').lean(),
    ClienteGeneral.find({}).lean(),
    Escritura.find({}).select('numeroControl tipoTramite fecha abogado cliente clienteId valorAvaluo foliosCancelados formasPagoOperacion pagoOperacion').lean(),
    Protocolito.find({}).select('numeroTramite tipoTramite fecha abogado cliente clienteId').lean(),
    AvisoPLD.find({}).select('escrituraId tipoAviso estado incisoLegal monto montoPrellenado clasificacionManual').lean(),
    Recibo.find({ estatus: { $ne: 'Cancelado' }, tipoTramite: { $in: ['Escritura', 'Protocolito'] } }).select('tipoTramite control pagos').lean(),
    ReciboLink.find({}).lean(),
  ]);
  return { clientes, personas: construirPersonas({ clientes, generales, escrituras, protocolitos, avisos, recibos, links }) };
}

const mismos = (a = [], b = []) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

async function sincronizar(hoy) {
  const datos = await cargarPersonas();
  // se carga aquí para no crear una dependencia circular con la metodología
  const { evaluarClientes, alertaReevaluacion, alertaPep, alertasSeguimiento } = require('./evaluacionClientes');
  datos.evaluaciones = await evaluarClientes(datos.personas, hoy);
  const deListas = await require('./alertasListas').prepararCoincidencias();
  const { alertasEfectivo } = require('./efectivo');
  const escriturasVistas = new Set();
  const existentes = await AlertaCliente.find({});
  const porLlave = new Map(existentes.map((a) => [a.llave, a]));

  const evaluadas = new Map(); // persona → fecha de la última evaluación
  for (const a of existentes) {
    if (a.tipo !== 'EVALUACION_PERFIL' || a.estado !== 'ATENDIDA') continue;
    const fecha = a.historial.filter((h) => h.accion === 'ATENDIDA').pop()?.fecha;
    if (fecha && !(evaluadas.get(a.persona) > fecha)) evaluadas.set(a.persona, fecha);
  }

  const vigentes = new Set();
  for (const persona of datos.personas) {
    const evaluacion = datos.evaluaciones.get(persona.clave);
    const reevaluar = alertaReevaluacion(persona, evaluacion, hoy);
    const porPep = alertaPep(persona, evaluacion);
    for (const n of [...alertasDe(persona, hoy, evaluadas.get(persona.clave)), ...(reevaluar ? [reevaluar] : []), ...(porPep ? [porPep] : []), ...alertasSeguimiento(persona, evaluacion, PERFIL_DESDE), ...deListas(persona), ...alertasEfectivo(persona, escriturasVistas)]) {
      vigentes.add(n.llave);
      const previa = porLlave.get(n.llave);
      if (!previa) {
        // ya revisada cuando la persona se agrupaba con otra clave
        if ((n.equivalentes || []).some((k) => ['ATENDIDA', 'DESCARTADA'].includes(porLlave.get(k)?.estado))) continue;
        await AlertaCliente.create({ ...n, historial: [{ usuario: 'Sistema', accion: 'GENERADA', nota: n.mensaje }] });
        continue;
      }
      const cambioActos = !mismos([...previa.actos], n.actos);
      const reabrir = previa.estado === 'SIN_EFECTO' || (cambioActos && previa.estado !== 'ABIERTA');
      Object.assign(previa, { persona: n.persona, nombre: n.nombre, mensaje: n.mensaje, monto: n.monto, umbral: n.umbral, actos: n.actos, porConfirmar: n.porConfirmar });
      if (n.coincidencia && JSON.stringify(previa.coincidencia) !== JSON.stringify(n.coincidencia)) previa.coincidencia = n.coincidencia;
      if (reabrir) {
        previa.estado = 'ABIERTA';
        previa.historial.push({ usuario: 'Sistema', accion: 'REABIERTA', nota: n.mensaje });
      }
      if (previa.isModified()) await previa.save();
    }
  }

  for (const a of existentes) {
    if (a.estado !== 'ABIERTA' || vigentes.has(a.llave)) continue;
    a.estado = 'SIN_EFECTO';
    a.historial.push({ usuario: 'Sistema', accion: 'SIN_EFECTO', nota: 'Los datos que la originaron cambiaron.' });
    await a.save();
  }
  return datos;
}

// Un recálculo a la vez: dos pantallas abiertas no deben duplicar alertas.
let enCurso = Promise.resolve();
function sincronizarAlertas(hoy = new Date()) {
  const tarea = enCurso.catch(() => {}).then(() => sincronizar(hoy));
  enCurso = tarea;
  return tarea;
}

// Revisión automática: al arrancar el backend y una vez al día. Primero se
// actualizan las listas públicas.
function programarRevisionDiaria() {
  const revisar = () => require('./listas').actualizarDescargas()
    .then((r) => r.filter((x) => x.error).forEach((x) => console.error(`Lista ${x.lista}: ${x.error}`)))
    .catch((e) => console.error('Actualización de listas:', e.message))
    .then(() => require('../pld/pldService').completarAvisos())
    .then(() => sincronizarAlertas())
    .catch((e) => console.error('Revisión de alertas:', e.message));
  setTimeout(revisar, 60 * 1000).unref();
  setInterval(revisar, 24 * 60 * 60 * 1000).unref();
}

module.exports = {
  inusuales, perfilReal, formasDe, norm, construirPersonas, acumulaciones, alertasDe, cargarPersonas, sincronizarAlertas, programarRevisionDiaria };
