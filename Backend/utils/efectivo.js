// Fracc. VI: pagos en efectivo y metales preciosos (arts. 32 y 33 LFPIORPI,
// reforma DOF 16-07-2025). Funciones puras.
const { UMA_VIGENTE } = require('../pld/motor/parametrosEconomicos');
const { FORMAS_PAGO } = require('./formasPago');

// Desde cuándo se exige la captura: no llena la pantalla con lo anterior.
const DESDE = new Date('2026-12-09T00:00:00Z');
const EN_EFECTIVO = ['EFECTIVO', 'METALES'];
// El límite se mide con la UMA del día de pago (vigente desde el 1 de febrero).
const UMAS = [['2023-02-01', 103.74], ['2024-02-01', 108.57], ['2025-02-01', 113.14], [UMA_VIGENTE.vigenciaDesde, UMA_VIGENTE.valorDiario]];
const umaDe = (fecha) => {
  const dia = new Date(fecha || Date.now()).toISOString().slice(0, 10);
  return (UMAS.filter(([desde]) => desde <= dia).pop() || UMAS[0])[1];
};

// Qué se transmite, para saber qué límite del art. 32 aplica.
const CATEGORIAS = {
  INMUEBLE: { nombre: 'Inmueble o derechos reales sobre inmuebles', umas: 8025, fraccion: 'I' },
  ACCIONES: { nombre: 'Acciones o partes sociales', umas: 3210, fraccion: 'VI' },
  OTRO: { nombre: 'Otro (sin límite de efectivo para este acto)', umas: null, fraccion: '' },
};
const UMAS_IDENTIFICAR = 8025; // art. 33: la forma de pago va en el instrumento

const pesos = (n) => `$${Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function categoriaDe(inciso, tramite) {
  if (inciso === 'c_acciones') return 'ACCIONES';
  if ((inciso === 'a' && !/donaci[oó]n/i.test(tramite || '')) || inciso === 'd') return 'INMUEBLE';
  return 'OTRO';
}

// acto: { tramite, fecha, inciso, monto (aviso o avalúo), formas, pago }
function evaluarPago(acto) {
  const pago = acto.pago || {};
  const pagos = pago.pagos || [];
  const categoria = CATEGORIAS[pago.categoria] ? pago.categoria : categoriaDe(acto.inciso, acto.tramite);
  const { umas } = CATEGORIAS[categoria];
  const fechas = pagos.map((p) => p.fecha).filter(Boolean).sort();
  const fechaPago = fechas[fechas.length - 1] || acto.fecha;
  const uma = umaDe(fechaPago);
  const suma = pagos.reduce((s, p) => s + (p.monto || 0), 0);
  // criterio propuesto: se toma el mayor entre precio, avalúo y lo pagado
  const valor = Math.max(pago.valor || 0, acto.monto || 0, suma) || null;
  const umbral = umas ? +(umas * uma).toFixed(2) : null;
  const identificar = +(UMAS_IDENTIFICAR * uma).toFixed(2);

  const formas = pagos.length ? pagos.map((p) => p.forma) : (acto.formas || []);
  const efectivo = pagos.filter((p) => EN_EFECTIVO.includes(p.forma)).reduce((s, p) => s + (p.monto || 0), 0);
  const usaEfectivo = formas.some((f) => EN_EFECTIVO.includes(f));
  const prohibido = !!(umbral && valor >= umbral && usaEfectivo);

  const faltan = [];
  if (categoria !== 'OTRO') {
    if (!pagos.length) faltan.push('la forma de pago y sus montos');
    if (!valor) faltan.push('el valor de la operación');
    else if (pagos.length && pago.valor && suma < pago.valor - 0.01) faltan.push(`${pesos(pago.valor - suma)} del precio sin forma de pago`);
  }

  return {
    categoria, categoriaNombre: CATEGORIAS[categoria].nombre, fraccion: CATEGORIAS[categoria].fraccion,
    uma, valor, umbral, suma, efectivo, usaEfectivo, prohibido, faltan,
    // arts. 32 y 33: aplican a los actos con límite, desde 8,025 UMA
    identificarEnInstrumento: categoria !== 'OTRO' && !!valor && valor >= identificar,
  };
}

const mensajeProhibido = (r) => `Se usó efectivo o metales preciosos${r.efectivo ? ` (${pesos(r.efectivo)})` : ''} en una operación de ${pesos(r.valor)} `
  + `(${r.categoriaNombre.toLowerCase()}). El art. 32, fr. ${r.fraccion}, lo prohíbe desde ${pesos(r.umbral)}.`;

// Alertas de las escrituras de una persona. "vistas" evita repetir la misma
// escritura en cada parte que interviene.
function alertasEfectivo(persona, vistas = new Set()) {
  const salida = [];
  for (const a of persona.actos) {
    if (a.tipo !== 'Escritura' || a.cancelado || vistas.has(a.key)) continue;
    vistas.add(a.key);
    // solo el pago de la operación: lo pagado a la notaría no cuenta aquí
    const r = evaluarPago({ ...a, formas: a.formasOperacion || [] });
    const base = { persona: persona.clave, nombre: persona.nombre, porConfirmar: !persona.identificado, actos: [a.key] };
    if (r.prohibido) {
      salida.push({
        ...base, tipo: 'EFECTIVO_PROHIBIDO', llave: `EFECTIVO|${a.key}`, monto: r.efectivo || null, umbral: r.umbral,
        mensaje: `Escritura ${a.control}: ${mensajeProhibido(r)}`,
      });
    } else if (r.faltan.length && new Date(a.fecha) >= DESDE) {
      salida.push({
        ...base, tipo: 'SIN_FORMA_PAGO', llave: `SINPAGO|${a.key}`, monto: null, umbral: null,
        mensaje: `Escritura ${a.control} (${a.tramite}): falta capturar ${r.faltan.join(' y ')}.`,
      });
    }
  }
  return salida;
}

// Revisa lo que manda la pantalla.
function leerPago(body = {}) {
  const categoria = CATEGORIAS[body.categoria] ? body.categoria : '';
  const valor = body.valor === '' || body.valor == null ? null : Number(body.valor);
  if (valor !== null && !(valor >= 0)) return { error: 'El valor de la operación no es válido.' };
  const lista = Array.isArray(body.pagos) ? body.pagos.slice(0, 30) : [];
  const pagos = lista.map((p) => ({
    forma: String(p?.forma || ''),
    monto: Number(p?.monto),
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(p?.fecha || '') ? p.fecha : '',
  }));
  if (pagos.some((p) => !FORMAS_PAGO[p.forma])) return { error: 'Seleccione la forma de cada pago.' };
  if (pagos.some((p) => !(p.monto > 0))) return { error: 'Indique el monto de cada pago.' };
  return { pago: { categoria, valor, pagos, anticipado: !!body.anticipado } };
}

module.exports = { CATEGORIAS, EN_EFECTIVO, umaDe, categoriaDe, evaluarPago, alertasEfectivo, mensajeProhibido, leerPago };
