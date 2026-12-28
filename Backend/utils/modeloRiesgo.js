// Backend/utils/modeloRiesgo.js
// Fracc. IV (arts. 23 Bis a 23 Bis 4): grado de riesgo de cada Cliente.
// Funciones puras. Modelo de la notaría: suma ponderada de seis factores, cada
// uno de 1 (bajo) a 3 (alto). Las alertas críticas dejan al cliente en alto y
// sin la información indispensable no se concluye que es bajo.
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const txt = (v) => String(v ?? '').trim();
const { PAISES_RIESGO, paisesDeRiesgo } = require('./paisesRiesgo');

const GRADOS = ['BAJO', 'MEDIO', 'ALTO'];
const MESES_REEVALUACION = { BAJO: 6, MEDIO: 4, ALTO: 3, '': 6 };

const FACTORES = {
  acto: ['Operación', 'Tipo de acto u operación'],
  perfil: ['Compareciente', 'Perfil del compareciente'],
  historial: ['Compareciente', 'Historial con la notaría'],
  monto: ['Operación', 'Monto y forma de pago'],
  area: ['Compareciente', 'Área geográfica'],
  pep: ['Alertas', 'PEP, listas y alertas'],
};

// Ponderación en por ciento; suma 100.
const PESOS = { acto: 25, perfil: 20, historial: 20, monto: 15, area: 10, pep: 10 };
// Se comparan como texto contenido en la ocupación o el giro capturado.
const ACTIVIDADES_RIESGO = ['casa de cambio', 'cambista', 'prestamista', 'casa de empeño', 'joyer', 'metales preciosos', 'vehiculos', 'lote de autos',
  'inmobiliaria', 'bienes raices', 'casino', 'apuestas', 'sorteos', 'blindaje', 'obras de arte', 'antigüedades', 'donataria', 'activos virtuales', 'criptomoneda'];

const configInicial = () => ({
  version: 0,
  paises: [...PAISES_RIESGO],
  actividades: [...ACTIVIDADES_RIESGO],
  pesos: { ...PESOS },
  corteBajo: 1.66,
  corteMedio: 2.33,
});

function leerConfig(e = {}) {
  const base = configInicial();
  const lista = (v) => [...new Set((Array.isArray(v) ? v : []).map(txt).filter(Boolean))].slice(0, 300);
  const pesos = {};
  for (const k of Object.keys(PESOS)) {
    pesos[k] = Number(e.pesos?.[k] ?? PESOS[k]);
    if (!(pesos[k] >= 0 && pesos[k] <= 100)) return { error: `La ponderación de "${FACTORES[k][1]}" debe estar entre 0 y 100.` };
  }
  const suma = Object.values(pesos).reduce((s, v) => s + v, 0);
  if (Math.round(suma * 100) !== 10000) return { error: `Las ponderaciones deben sumar 100 (suman ${suma}).` };
  const corteBajo = Number(e.corteBajo ?? base.corteBajo);
  const corteMedio = Number(e.corteMedio ?? base.corteMedio);
  if (!(corteBajo >= 1 && corteMedio > corteBajo && corteMedio < 3)) return { error: 'Los cortes deben cumplir 1 ≤ bajo < medio < 3.' };
  return { config: { paises: lista(e.paises), actividades: lista(e.actividades), pesos, corteBajo, corteMedio } };
}

// "25,000", "$25 mil", "1.2 millones anuales" → pesos al mes; null si no se entiende
function ingresoMensual(texto) {
  const t = String(texto || '').toLowerCase().replace(/[$,]/g, '');
  const m = t.match(/(\d+(?:\.\d+)?)\s*(mill[oó]n(?:es)?|mil)?/);
  if (!m) return null;
  const n = Number(m[1]) * (!m[2] ? 1 : m[2] === 'mil' ? 1000 : 1000000);
  return n > 0 ? (/anual|al año/.test(t) ? n / 12 : n) : null;
}

// persona: { registros (datos generales), actos, perfil, perfilActos, origen }
function evaluar(persona, { config = configInicial(), metodologia, umbralInmuebles = 0, hoy = new Date() } = {}) {
  const registros = [...(persona.registros || [])].sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
  const dato = (campo) => registros.find((r) => txt(r[campo]))?.[campo] || '';
  const alguno = (campo) => registros.some((r) => r[campo]);
  const enLista = (v, lista) => !!norm(v) && lista.some((x) => norm(x) === norm(v));
  const esMexico = (v) => ['mexico', 'mexicana'].includes(norm(v));

  const moral = ['MORAL', 'FIDEICOMISO'].includes(dato('tipo_persona'));
  const nacionalidad = dato('pais_nacionalidad');
  const paisResidencia = dato('pais_domicilio');
  const estado = dato('entidad_federativa');
  const noResidente = !!paisResidencia && !esMexico(paisResidencia);
  const ocupacion = dato('ocupacion');
  const fecha = registros.find((r) => (moral ? r.fecha_constitucion : r.fecha_nacimiento))?.[moral ? 'fecha_constitucion' : 'fecha_nacimiento'];
  const anios = fecha ? (hoy - new Date(fecha)) / (365.25 * 24 * 3600 * 1000) : null;

  const desde = new Date(hoy);
  desde.setUTCFullYear(desde.getUTCFullYear() - 1);
  const actos = (persona.actos || []).filter((a) => !a.cancelado && new Date(a.fecha) >= desde);
  const monto = actos.reduce((s, a) => s + (a.monto || 0), 0);
  const valorDe = (elemento, id) => metodologia?.elementos.find((e) => e.id === elemento)?.indicadores.find((i) => i.id === id)?.valor;
  const formas = actos.flatMap((a) => a.formas || []);
  const consultas = registros.flatMap((r) => r.consultas_listas || []);

  const porMes = new Map();
  for (const a of actos) {
    const mes = new Date(a.fecha).toISOString().slice(0, 7);
    const m = porMes.get(mes) || { n: 0, monto: 0 };
    porMes.set(mes, { n: m.n + 1, monto: m.monto + (a.monto || 0) });
  }
  const fueraDePerfil = [...porMes.values()].some((m) => (persona.perfil > 0 && m.monto > persona.perfil) || (persona.perfilActos > 0 && m.n > persona.perfilActos));

  const factores = [];
  const f = (id, valor, detalle) => factores.push({ id, grupo: FACTORES[id][0], nombre: FACTORES[id][1], peso: Number(config.pesos?.[id] ?? PESOS[id]), valor, detalle });
  const hit = consultas.some((c) => c.resultado === 'COINCIDENCIA');
  const enZonaRiesgo = enLista(nacionalidad, config.paises) || enLista(paisResidencia, config.paises);

  if (actos.length) {
    const tipos = actos.map((a) => valorDe('actos', a.inciso)).filter(Boolean);
    f('acto', tipos.length ? Math.max(...tipos) : 1, [...new Set(actos.map((a) => a.actividad || 'Acto no vulnerable'))].join(', '));
  }
  if (registros.length) {
    const actividadRiesgo = !!ocupacion && config.actividades.some((x) => norm(ocupacion).includes(norm(x)));
    const motivos = [
      moral && 'persona moral o fideicomiso',
      moral && anios != null && anios < 2 && 'menos de 2 años de constituida',
      alguno('actua_como_apoderado') && 'actúa por representante',
      !ocupacion && 'sin actividad capturada',
      !persona.origen && 'sin origen de recursos',
    ].filter(Boolean);
    f('perfil', actividadRiesgo ? 3 : motivos.length ? 2 : 1,
      actividadRiesgo ? `Actividad de riesgo: ${ocupacion}` : motivos.join(', ') || ocupacion);
    f('historial', actos.length > 5 || fueraDePerfil ? 3 : actos.length > 2 ? 2 : 1,
      `${actos.length} acto(s) en 12 meses${fueraDePerfil ? ', rebasó lo declarado' : ''}`);
  }
  // monto: el mayor entre lo operado en 12 meses y lo declarado al mes
  const declarado = Number(persona.perfil) || 0;
  if (actos.length || declarado) {
    const base = Math.max(monto, declarado);
    const efectivo = formas.some((x) => ['EFECTIVO', 'METALES'].includes(x));
    const desdeUmbral = !!umbralInmuebles && base >= umbralInmuebles;
    const muyAlto = !!umbralInmuebles && base >= 3 * umbralInmuebles;
    f('monto', muyAlto || (efectivo && desdeUmbral) ? 3 : efectivo || desdeUmbral || (actos.length && !formas.length) ? 2 : 1,
      `operado $${monto.toLocaleString('es-MX')}${declarado ? `, declarado $${declarado.toLocaleString('es-MX')} al mes` : ''}, pago: ${formas.length ? [...new Set(formas)].join(', ').toLowerCase() : 'sin capturar'}`);
  }
  // criterio propuesto: operar en 12 meses más que su ingreso anual no corresponde
  const ingreso = alguno('pep_mexicana') ? ingresoMensual(dato('pep_ingresos')) : null;
  const pepExcede = ingreso && monto > ingreso * 12 ? { operado: monto, anual: Math.round(ingreso * 12) } : null;

  if (registros.length) {
    const foraneo = noResidente || (!!nacionalidad && !esMexico(nacionalidad)) || norm(estado) !== 'chihuahua';
    f('area', enZonaRiesgo ? 3 : foraneo ? 2 : 1, noResidente ? paisResidencia : estado || 'Sin capturar');
    f('pep', alguno('pep_extranjera') || hit || pepExcede ? 3 : alguno('pep_mexicana') ? 2 : 1,
      [alguno('pep_extranjera') && 'PEP extranjera', alguno('pep_mexicana') && 'PEP mexicana', hit && 'coincidencia en lista', pepExcede && 'opera más que su ingreso anual'].filter(Boolean).join(', ') || 'Sin alertas');
  }

  // suma ponderada; lo que aún no existe (por ejemplo, sin operación) no cuenta
  const peso = (id) => Number(config.pesos?.[id] ?? PESOS[id]);
  const total = factores.reduce((s, x) => s + peso(x.id), 0);
  const puntaje = total ? Math.round((factores.reduce((s, x) => s + x.valor * peso(x.id), 0) / total) * 100) / 100 : null;
  let calculado = puntaje == null ? '' : puntaje <= config.corteBajo ? 'BAJO' : puntaje <= config.corteMedio ? 'MEDIO' : 'ALTO';
  const minimos = [];
  const minimo = (grado, motivo) => {
    minimos.push(motivo);
    if (GRADOS.indexOf(grado) > GRADOS.indexOf(calculado)) calculado = grado;
  };

  // Riesgo alto por Reglas (art. 23 Bis 4): no se puede bajar.
  let obligatorio = '';
  if (alguno('pep_extranjera')) obligatorio = 'Persona políticamente expuesta extranjera';
  else if (noResidente && enZonaRiesgo) obligatorio = 'No residente vinculado con un país o jurisdicción de riesgo';
  if (obligatorio) minimo('ALTO', obligatorio);
  if (hit) minimo('ALTO', 'Alerta crítica: coincidencia confirmada en lista');

  const faltan = !registros.length ? ['Datos generales'] : [
    !nacionalidad && 'Nacionalidad',
    !estado && !noResidente && 'Domicilio',
    !ocupacion && 'Actividad u ocupación',
    !persona.origen && 'Origen de los recursos',
    alguno('pep_mexicana') && !dato('pep_cargo') && 'Cargo de la persona políticamente expuesta',
    alguno('pep_mexicana') && !ingreso && 'Ingresos mensuales de la persona políticamente expuesta',
  ].filter(Boolean);

  // El ajuste manual del expediente: subir siempre vale; bajar exige justificación.
  const manual = registros.find((r) => r.grado_riesgo)?.grado_riesgo || '';
  const justificacion = registros.find((r) => r.grado_riesgo)?.justificacion_riesgo || '';
  const completo = !faltan.length;
  // con datos faltantes no se declara "bajo"
  let grado = !completo && calculado === 'BAJO' ? '' : calculado;
  let ajusteManual = '';
  if (manual && !obligatorio && (txt(justificacion) || GRADOS.indexOf(manual) >= GRADOS.indexOf(calculado))) {
    grado = manual;
    ajusteManual = manual;
  } else if (manual === 'ALTO') grado = 'ALTO';

  // Fracc. V: razones para dar seguimiento a cada acto que celebre
  const enPaises = paisesDeRiesgo(registros, config.paises);
  const seguimiento = [
    grado === 'ALTO' && 'grado de riesgo alto',
    alguno('pep_extranjera') ? 'persona políticamente expuesta extranjera' : alguno('pep_mexicana') && 'persona políticamente expuesta mexicana',
    hit && 'coincidencia confirmada en lista',
    enPaises.length && `vínculo con país de riesgo (${enPaises.join(', ')})`,
  ].filter(Boolean);

  return { seguimiento, pepExcede, grado, calculado, puntaje, completo, faltan, obligatorio: !!obligatorio, minimos, ajusteManual, justificacion, factores };
}

module.exports = { ingresoMensual, GRADOS, FACTORES, MESES_REEVALUACION, configInicial, leerConfig, evaluar };
