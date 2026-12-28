// Fracc. V: listas oficialmente reconocidas. Descarga las públicas, guarda las
// que carga la notaría y busca en ellas por RFC, CURP y nombre. Solo se bajan
// archivos: ningún dato de clientes sale del servidor.
const crypto = require('crypto');
const axios = require('axios');
const ListaOficial = require('../models/ListaOficial');
const EntradaLista = require('../models/EntradaLista');
const { leerSAT, leerOFAC, leerONU, leerArchivo } = require('./listasLectura');

const OFAC = 'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports';
const LISTAS = {
  SAT69B: {
    nombre: 'SAT 69-B',
    pagina: 'https://www.sat.gob.mx/minisitio/DatosAbiertos/contribuyentes_publicados.html',
    urls: ['https://wu1agsprosta001.blob.core.windows.net/agsc-publicaciones/Datos_abiertos/Documents_AGAFF/Listado_completo_69-B.csv'],
    leer: leerSAT,
  },
  OFAC: { nombre: 'OFAC (Estados Unidos)', urls: [`${OFAC}/SDN.CSV`, `${OFAC}/ALT.CSV`], leer: leerOFAC },
  ONU: { nombre: 'Naciones Unidas', urls: ['https://scsanctions.un.org/resources/xml/en/consolidated.xml'], leer: leerONU },
  BLOQUEADOS: { nombre: 'Personas Bloqueadas (UIF)' },
  PEP: { nombre: 'Personas Políticamente Expuestas' },
};
// Situaciones del SAT que generan alerta; las demás ya quedaron aclaradas.
const SIN_ALERTA = /desvirtuado|sentencia/i;

/* ── Carga ── */

async function guardarLista(lista, { publicada, entradas }, meta) {
  if (!entradas.length) throw new Error('El archivo no tiene ningún nombre.');
  const version = await ListaOficial.create({ ...meta, lista, publicada, total: entradas.length, activa: false });
  for (let i = 0; i < entradas.length; i += 5000) {
    await EntradaLista.insertMany(entradas.slice(i, i + 5000).map((e) => ({ ...e, lista, version: version._id })), { lean: true });
  }
  await ListaOficial.updateMany({ lista, _id: { $ne: version._id } }, { activa: false });
  version.activa = true;
  await version.save();
  await EntradaLista.deleteMany({ lista, version: { $ne: version._id } });
  return version;
}

const activa = (lista) => ListaOficial.findOne({ lista, activa: true });

const bajarArchivo = async (url) => {
  const { data } = await axios.get(url, { responseType: 'arraybuffer', timeout: 120000, maxContentLength: 60 * 1024 * 1024 });
  return Buffer.from(data);
};

const LECTURA = 'con-datos-1';

async function actualizarLista(lista, { bajar = bajarArchivo, usuario = 'Sistema' } = {}) {
  const { urls, leer } = LISTAS[lista];
  const previa = await activa(lista);
  try {
    const archivos = [];
    for (const url of urls) archivos.push(await bajar(url));
    const huella = crypto.createHash('sha256').update(LECTURA).update(Buffer.concat(archivos)).digest('hex');
    if (previa?.huella === huella) {
      Object.assign(previa, { revisada: new Date(), error: '' });
      await previa.save();
      return { lista, cambio: false, total: previa.total };
    }
    const datos = leer(...archivos);
    // una descarga cortada o un cambio de formato no debe vaciar la lista
    if (previa && datos.entradas.length < previa.total / 2) {
      throw new Error(`La descarga trae ${datos.entradas.length} nombres y la vigente ${previa.total}; se conservó la vigente.`);
    }
    const nueva = await guardarLista(lista, datos, { origen: 'DESCARGA', usuario, huella });
    return { lista, cambio: true, total: nueva.total };
  } catch (e) {
    const error = `No se pudo actualizar: ${e.message}`.slice(0, 300);
    if (previa) await ListaOficial.updateOne({ _id: previa._id }, { error });
    else await ListaOficial.findOneAndUpdate({ lista, activa: false, total: 0 }, { lista, origen: 'DESCARGA', usuario, error, revisada: new Date() }, { upsert: true });
    return { lista, error };
  }
}

// Revisa las listas públicas. Sin "forzar", solo las no revisadas en 20 horas.
let enCurso = Promise.resolve();
function actualizarDescargas({ forzar = false, ...opciones } = {}) {
  const tarea = enCurso.catch(() => {}).then(async () => {
    const salida = [];
    for (const [lista, def] of Object.entries(LISTAS)) {
      if (!def.urls) continue;
      const previa = await activa(lista);
      if (!forzar && previa && Date.now() - new Date(previa.revisada) < 20 * 60 * 60 * 1000) continue;
      salida.push(await actualizarLista(lista, opciones));
    }
    return salida;
  });
  enCurso = tarea;
  return tarea;
}

async function importarArchivo(lista, buffer, archivo, usuario) {
  if (!LISTAS[lista] || LISTAS[lista].urls) throw new Error('Esa lista no se carga por archivo.');
  const datos = await leerArchivo(buffer, archivo);
  return guardarLista(lista, datos, { origen: 'ARCHIVO', usuario, archivo });
}

async function estado() {
  const cargas = await ListaOficial.find({}).sort({ createdAt: -1 }).lean();
  return Object.entries(LISTAS).map(([clave, def]) => {
    const vigente = cargas.find((c) => c.lista === clave && c.activa);
    const fallo = vigente || cargas.find((c) => c.lista === clave);
    return {
      clave,
      nombre: def.nombre,
      porArchivo: !def.urls,
      total: vigente?.total || 0,
      publicada: vigente?.publicada || '',
      cargada: vigente?.createdAt || null,
      revisada: vigente?.revisada || null,
      usuario: vigente?.usuario || '',
      archivo: vigente?.archivo || '',
      error: fallo?.error || '',
    };
  });
}

/* ── Búsqueda ── */

const VACIAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'EL', 'Y', 'THE', 'OF', 'AND', 'SA', 'CV', 'SC', 'AC', 'SAPI', 'SAB', 'SRL', 'RL', 'SPR']);
// Palabras de un nombre, sin acentos, conectores ni tipo de sociedad. El orden
// no importa: las listas escriben "APELLIDOS, Nombre" o al revés. Una palabra
// repetida cuenta cada vez: "Hernández Hernández" no es lo mismo que un Hernández.
const palabras = (nombre) => {
  const veces = new Map();
  return new Set(
    String(nombre || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/[^A-Z0-9]+/)
      .filter((p) => p.length > 1 && !VACIAS.has(p))
      .map((p) => { const n = (veces.get(p) || 0) + 1; veces.set(p, n); return n > 1 ? `${p}#${n}` : p; }),
  );
};
const identificador = (v) => {
  const s = String(v || '').toUpperCase().replace(/[^A-Z0-9Ñ&]/g, '');
  return s.length >= 10 && !/^(XAXX|XEXX)/.test(s) ? s : '';
};
const agregarA = (mapa, k, v) => { const l = mapa.get(k); if (l) l.push(v); else mapa.set(k, [v]); };

function indexar(entradas) {
  const indice = { entradas, nombres: [], porPalabra: new Map(), porRfc: new Map(), porCurp: new Map() };
  for (const e of entradas) {
    for (const r of e.rfc || []) agregarA(indice.porRfc, r, e);
    for (const c of e.curp || []) agregarA(indice.porCurp, c, e);
    for (const nombre of [e.nombre, ...(e.alias || [])]) {
      const set = palabras(nombre);
      if (!set.size) continue;
      const i = indice.nombres.push({ entrada: e, n: set.size }) - 1;
      for (const p of set) agregarA(indice.porPalabra, p, i);
    }
  }
  return indice;
}

const comunes = (indice, set) => {
  const cuenta = new Map();
  for (const p of set) for (const i of indice.porPalabra.get(p) || []) cuenta.set(i, (cuenta.get(i) || 0) + 1);
  return cuenta;
};

// Coincidencias de un sujeto: [{ entrada, por }]. Por nombre se exige que sean
// las mismas palabras, o que uno contenga al otro con al menos tres.
function coincidencias(indice, { nombre, rfc, curp }) {
  const hallados = new Map();
  const poner = (entrada, por) => { if (!hallados.has(entrada)) hallados.set(entrada, por); };
  const r = identificador(rfc);
  const c = identificador(curp);
  if (r) {
    for (const e of indice.porRfc.get(r) || []) poner(e, 'RFC');
    if (r.length === 13) for (const e of indice.porRfc.get(r.slice(0, 10)) || []) poner(e, 'RFC sin homoclave');
  }
  if (c) for (const e of indice.porCurp.get(c) || []) poner(e, 'CURP');
  const set = palabras(nombre);
  if (set.size >= 2) {
    for (const [i, n] of comunes(indice, set)) {
      const menor = Math.min(set.size, indice.nombres[i].n);
      const iguales = set.size === indice.nombres[i].n;
      if (n === menor && (iguales ? menor >= 2 : menor >= 3)) poner(indice.nombres[i].entrada, iguales ? 'nombre' : 'nombre parcial');
    }
  }
  return [...hallados].map(([entrada, por]) => ({ entrada, por }));
}

// Búsqueda manual: todas las palabras escritas, o el RFC/CURP completo.
function buscarTexto(indice, texto, limite = 100) {
  const salida = new Map();
  const poner = (entrada, por) => { if (!salida.has(entrada)) salida.set(entrada, por); };
  const id = identificador(texto);
  if (id && /\d/.test(id)) {
    for (const e of indice.porRfc.get(id) || []) poner(e, 'RFC');
    if (id.length === 13) for (const e of indice.porRfc.get(id.slice(0, 10)) || []) poner(e, 'RFC sin homoclave');
    for (const e of indice.porCurp.get(id) || []) poner(e, 'CURP');
  }
  const set = palabras(texto);
  if (set.size) {
    for (const [i, n] of comunes(indice, set)) if (n === set.size) poner(indice.nombres[i].entrada, 'nombre');
  }
  return { total: salida.size, resultados: [...salida].slice(0, limite).map(([entrada, por]) => ({ entrada, por })) };
}

// El índice se rehace solo cuando cambia la versión de alguna lista.
let cache = { firma: null, indice: indexar([]) };
async function cargarIndice() {
  const versiones = (await ListaOficial.find({ activa: true }).select('_id').lean()).map((v) => v._id);
  const firma = versiones.map(String).sort().join();
  if (firma !== cache.firma) {
    const entradas = await EntradaLista.find({ version: { $in: versiones } }).lean();
    cache = { firma, indice: indexar(entradas) };
  }
  return cache.indice;
}

module.exports = {
  LISTAS, SIN_ALERTA, palabras, indexar, coincidencias, buscarTexto, cargarIndice,
  guardarLista, actualizarLista, actualizarDescargas, importarArchivo, estado,
};
