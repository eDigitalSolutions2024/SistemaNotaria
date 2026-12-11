// Backend/utils/modeloRiesgo.js
// Fracc. IV (arts. 23 Bis a 23 Bis 4): grado de riesgo de cada Cliente.
// Funciones puras. Cada factor vale 1 (bajo), 2 (medio) o 3 (alto); el puntaje
// es el promedio ponderado, mitad características de la persona y mitad de sus
// operaciones, con grados mínimos para ciertos casos.
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const txt = (v) => String(v ?? '').trim();

const GRADOS = ['BAJO', 'MEDIO', 'ALTO'];
const MESES_REEVALUACION = { BAJO: 6, MEDIO: 4, ALTO: 3, '': 6 };

const FACTORES = {
  tipo: ['Persona', 'Tipo de persona'],
  edad: ['Persona', 'Edad o antigüedad'],
  actividad: ['Persona', 'Actividad u ocupación'],
  nacionalidad: ['Persona', 'Nacionalidad'],
  residencia: ['Persona', 'Lugar de residencia'],
  pep: ['Persona', 'Persona políticamente expuesta'],
  representante: ['Persona', 'Actúa por medio de representante'],
  ingresos: ['Persona', 'Fuente de los recursos'],
  proposito: ['Persona', 'Propósito de la relación'],
  actos: ['Operaciones', 'Tipo de actos'],
  numero: ['Operaciones', 'Número de actos en 12 meses'],
  monto: ['Operaciones', 'Monto en 12 meses'],
  pago: ['Operaciones', 'Forma de pago'],
  perfil: ['Operaciones', 'Apego a su perfil declarado'],
  listas: ['Operaciones', 'Consultas en listas'],
};

const configInicial = () => ({
  version: 0,
  paises: [],
  actividades: [],
  pesos: Object.fromEntries(Object.keys(FACTORES).map((k) => [k, 1])),
  corteBajo: 1.5,
  corteMedio: 2,
});

function leerConfig(e = {}) {
  const base = configInicial();
  const lista = (v) => [...new Set((Array.isArray(v) ? v : []).map(txt).filter(Boolean))].slice(0, 300);
  const pesos = { ...base.pesos };
  for (const k of Object.keys(pesos)) {
    if (e.pesos?.[k] !== undefined) pesos[k] = Number(e.pesos[k]);
    if (![0, 1, 2, 3].includes(pesos[k])) return { error: `El peso de "${FACTORES[k][1]}" debe ser 0, 1, 2 o 3.` };
  }
  const corteBajo = Number(e.corteBajo ?? base.corteBajo);
  const corteMedio = Number(e.corteMedio ?? base.corteMedio);
  if (!(corteBajo >= 1 && corteMedio > corteBajo && corteMedio < 3)) return { error: 'Los cortes deben cumplir 1 ≤ bajo < medio < 3.' };
  return { config: { paises: lista(e.paises), actividades: lista(e.actividades), pesos, corteBajo, corteMedio } };
}

// persona: { registros (datos generales), actos, perfil, perfilActos, origen }
function evaluar(persona, { config = configInicial(), metodologia, umbralInmuebles = 0, hoy = new Date() } = {}) {
  const registros = [...(persona.registros || [])].sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
  const dato = (campo) => registros.find((r) => txt(r[campo]))?.[campo] || '';
  const alguno = (campo) => registros.some((r) => r[campo]);
  const enLista = (v, lista) => !!norm(v) && lista.some((x) => norm(x) === norm(v));
  const esMexico = (v) => ['mexico', 'mexicana'].includes(norm(v));

  const moral = dato('tipo_persona') === 'MORAL';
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
  const f = (id, valor, detalle) => factores.push({ id, grupo: FACTORES[id][0], nombre: FACTORES[id][1], valor, detalle });
  if (registros.length) {
    f('tipo', moral ? 2 : 1, moral ? 'Persona moral' : 'Persona física');
    if (anios == null) f('edad', 2, 'Sin fecha capturada');
    else if (moral) f('edad', anios < 2 ? 3 : 1, `${Math.floor(anios)} año(s) de constituida`);
    else f('edad', anios < 25 || anios > 70 ? 2 : 1, `${Math.floor(anios)} años`);
    f('actividad', !ocupacion ? 2 : config.actividades.some((x) => norm(ocupacion).includes(norm(x))) ? 3 : 1, ocupacion || 'Sin capturar');
    f('nacionalidad', enLista(nacionalidad, config.paises) ? 3 : !nacionalidad ? 2 : esMexico(nacionalidad) ? 1 : 2, nacionalidad || 'Sin capturar');
    f('residencia', enLista(paisResidencia, config.paises) ? 3 : noResidente ? 2 : !estado ? 2 : norm(estado) === 'chihuahua' ? 1 : 2,
      noResidente ? paisResidencia : estado || 'Sin capturar');
    f('pep', alguno('pep_extranjera') || alguno('pep_mexicana') ? 3 : 1,
      alguno('pep_extranjera') ? 'PEP extranjera' : alguno('pep_mexicana') ? `PEP mexicana: ${dato('pep_cargo') || 'sin cargo capturado'}` : 'No');
    f('representante', alguno('actua_como_apoderado') ? 2 : 1, alguno('actua_como_apoderado') ? 'Sí' : 'No');
    f('ingresos', persona.origen ? 1 : 2, persona.origen || 'Sin capturar');
    f('proposito', dato('proposito_relacion') ? 1 : 2, dato('proposito_relacion') || 'Sin capturar');
  }
  if (actos.length) {
    const tipos = actos.map((a) => valorDe('actos', a.inciso)).filter(Boolean);
    f('actos', tipos.length ? Math.max(...tipos) : 1, [...new Set(actos.map((a) => a.actividad || 'Acto no vulnerable'))].join(', '));
    f('numero', actos.length > 5 ? 3 : actos.length > 2 ? 2 : 1, `${actos.length} acto(s)`);
    f('monto', umbralInmuebles && monto >= 3 * umbralInmuebles ? 3 : umbralInmuebles && monto >= umbralInmuebles ? 2 : 1, `$${monto.toLocaleString('es-MX')}`);
    const valores = formas.map((x) => valorDe('pagos', x)).filter(Boolean);
    f('pago', valores.length ? Math.max(...valores) : 2, formas.length ? [...new Set(formas)].join(', ').toLowerCase() : 'Sin capturar');
    f('perfil', fueraDePerfil ? 3 : 1, fueraDePerfil ? 'Rebasó lo declarado' : 'Dentro de lo declarado o sin declarar');
  }
  if (consultas.length) {
    const hit = consultas.some((c) => c.resultado === 'COINCIDENCIA');
    f('listas', hit ? 3 : 1, hit ? 'Con coincidencia' : 'Sin coincidencia');
  }

  const promedio = (grupo) => {
    const g = factores.filter((x) => x.grupo === grupo && config.pesos[x.id] > 0);
    const p = g.reduce((s, x) => s + config.pesos[x.id], 0);
    return p ? g.reduce((s, x) => s + x.valor * config.pesos[x.id], 0) / p : null;
  };
  const partes = [promedio('Persona'), promedio('Operaciones')].filter((v) => v != null);
  const puntaje = partes.length ? Math.round((partes.reduce((s, v) => s + v, 0) / partes.length) * 100) / 100 : null;
  let calculado = puntaje == null ? '' : puntaje <= config.corteBajo ? 'BAJO' : puntaje <= config.corteMedio ? 'MEDIO' : 'ALTO';
  const minimos = [];
  const minimo = (grado, motivo) => {
    minimos.push(motivo);
    if (GRADOS.indexOf(grado) > GRADOS.indexOf(calculado)) calculado = grado;
  };

  // Riesgo alto por Reglas (art. 23 Bis 4): no se puede bajar.
  let obligatorio = '';
  if (alguno('pep_extranjera')) obligatorio = 'Persona políticamente expuesta extranjera';
  else if (noResidente && (enLista(paisResidencia, config.paises) || enLista(nacionalidad, config.paises))) obligatorio = 'No residente vinculado con un país o jurisdicción de riesgo';
  if (obligatorio) minimo('ALTO', obligatorio);
  // Criterios propuestos de la notaría.
  if (consultas.some((c) => c.resultado === 'COINCIDENCIA')) minimo('ALTO', 'Coincidencia en una lista');
  if (alguno('pep_mexicana')) minimo('MEDIO', 'Persona políticamente expuesta mexicana');
  if (formas.some((x) => ['EFECTIVO', 'METALES'].includes(x))) minimo('MEDIO', 'Pago en efectivo o metales preciosos');

  const faltan = !registros.length ? ['Datos generales'] : [
    !nacionalidad && 'Nacionalidad',
    !estado && !noResidente && 'Domicilio',
    !ocupacion && 'Actividad u ocupación',
    !persona.origen && 'Origen de los recursos',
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

  return { grado, calculado, puntaje, completo, faltan, obligatorio: !!obligatorio, minimos, ajusteManual, justificacion, factores };
}

module.exports = { GRADOS, FACTORES, MESES_REEVALUACION, configInicial, leerConfig, evaluar };
