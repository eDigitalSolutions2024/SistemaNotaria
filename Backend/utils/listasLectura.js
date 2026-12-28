// Lectura de los archivos de las listas oficiales. Funciones puras: reciben el
// contenido y devuelven { publicada, entradas }.
const ExcelJS = require('exceljs');

// CSV con comillas (RFC 4180).
function leerCSV(texto, separador = ',') {
  const filas = [];
  let fila = [];
  let campo = '';
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c !== '"') campo += c;
      else if (texto[i + 1] === '"') { campo += '"'; i++; } else comillas = false;
    } else if (c === '"' && campo === '') comillas = true;
    else if (c === separador) { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += c;
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

const limpio = (v) => {
  const s = String(v ?? '').trim();
  return s === '-0-' ? '' : s;
};
const identificador = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9Ñ&]/g, '');
// UTF-8 si es válido; si no, Latin-1 (así publica el SAT y así guarda Excel).
function aTexto(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return buffer.toString('latin1');
  }
}

// pares nombre/valor que se muestran junto a la coincidencia; los vacíos se quitan
const pares = (lista) => lista.map(([nombre, valor]) => ({ nombre, valor: String(valor || '').replace(/\s+/g, ' ').trim().slice(0, 700) })).filter((d) => d.valor);

// [etapa, palabra en la columna del oficio, plural en la columna de la fecha]
const ETAPAS_SAT = [['Presunto', 'presunci', 'presuntos'], ['Desvirtuado', 'desvirtuaron', 'desvirtuados'], ['Definitivo', 'definitivos', 'definitivos'], ['Sentencia favorable', 'sentencia favorable', 'sentencia favorable']];
function datosSAT(cab, f) {
  const lista = [];
  for (const [etapa, clave, plural] of ETAPAS_SAT) {
    const de = (i) => (i >= 0 ? limpio(f[i]) : '');
    const fecha = de(cab.indexOf(`publicación dof ${plural}`)) || de(cab.indexOf(`publicación página sat ${plural}`));
    const oficio = de(cab.findIndex((c) => c.includes('oficio global') && c.includes(clave) && c.endsWith('sat')));
    lista.push([`${etapa}: publicado`, fecha], [`${etapa}: oficio`, oficio]);
  }
  return pares(lista);
}

function leerSAT(buffer) {
  const filas = leerCSV(aTexto(buffer));
  const inicio = filas.findIndex((f) => f.some((c) => c.trim() === 'RFC'));
  if (inicio < 0) throw new Error('El archivo del SAT no tiene la columna RFC.');
  const cab = filas[inicio].map((c) => c.trim().toLowerCase());
  const col = (texto) => cab.findIndex((c) => c.startsWith(texto));
  const [iRfc, iNombre, iSit] = [col('rfc'), col('nombre del contribuyente'), col('situaci')];
  if (iNombre < 0 || iSit < 0) throw new Error('El archivo del SAT cambió de columnas.');
  const publicada = /actualizada al ([^;"]+)/i.exec(filas[0]?.[0] || '')?.[1]?.trim() || '';
  const entradas = filas.slice(inicio + 1)
    .filter((f) => limpio(f[iNombre]))
    .map((f) => {
      const rfc = identificador(f[iRfc]);
      return {
        clave: rfc || limpio(f[iNombre]),
        nombre: limpio(f[iNombre]),
        alias: [],
        rfc: rfc && !/^X+$/.test(rfc) ? [rfc] : [],
        curp: [],
        situacion: limpio(f[iSit]),
        detalle: 'Contribuyente del artículo 69-B del CFF',
        datos: datosSAT(cab, f),
      };
    });
  return { publicada, entradas };
}

// SDN.CSV (nombres) y ALT.CSV (otros nombres); ninguno trae encabezados.
function leerOFAC(sdn, alt) {
  const porNumero = new Map();
  for (const f of leerCSV(aTexto(sdn))) {
    const numero = limpio(f[0]);
    const nombre = limpio(f[1]);
    if (!/^\d+$/.test(numero) || !nombre) continue;
    const notas = limpio(f[11]);
    const sacar = (re) => [...notas.matchAll(re)].map((m) => identificador(m[1])).filter(Boolean);
    porNumero.set(numero, {
      clave: numero,
      nombre,
      alias: [],
      rfc: sacar(/R\.F\.C\.\s+([A-ZÑ&0-9-]+)/g),
      curp: sacar(/C\.U\.R\.P\.\s+([A-Z0-9]+)/g),
      situacion: '',
      detalle: `Programa ${limpio(f[3])}`,
      datos: pares([
        ['Programa', limpio(f[3])],
        ['Tipo', { individual: 'Persona', vessel: 'Embarcación', aircraft: 'Aeronave' }[limpio(f[2])] || 'Empresa u organización'],
        ['Cargo', limpio(f[4])],
        ['Nacimiento', /\bDOB ([^;]+)/.exec(notas)?.[1]],
        ['Lugar de nacimiento', /\bPOB ([^;]+)/.exec(notas)?.[1]],
        ['Nacionalidad', /\b(?:nationality|citizen) ([^;.]+)/i.exec(notas)?.[1]],
        ['Notas de OFAC (en inglés)', notas],
      ]),
    });
  }
  for (const f of leerCSV(aTexto(alt || Buffer.alloc(0)))) {
    const entrada = porNumero.get(limpio(f[0]));
    if (entrada && limpio(f[3])) entrada.alias.push(limpio(f[3]));
  }
  return { publicada: '', entradas: [...porNumero.values()] };
}

const entidades = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const desescapar = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (todo, e) => {
  if (e[0] !== '#') return entidades[e] ?? todo;
  const codigo = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return codigo <= 0x10ffff ? String.fromCodePoint(codigo) : todo;
});
const valores = (bloque, etiqueta) => [...bloque.matchAll(new RegExp(`<${etiqueta}>([^<]*)</${etiqueta}>`, 'g'))]
  .map((m) => desescapar(m[1]).trim()).filter(Boolean);

const bloques = (xml, etiqueta) => [...xml.matchAll(new RegExp(`<${etiqueta}>([\\s\\S]*?)</${etiqueta}>`, 'g'))].map((m) => m[1]);
const unidos = (lista) => [...new Set(lista.filter(Boolean))].join('; ');
function datosONU(bloque) {
  const dentro = (etiqueta, campos) => unidos(bloques(bloque, etiqueta).map((b) => campos.map((c) => valores(b, c)[0]).filter(Boolean).join(' ')));
  return pares([
    ['Incluido el', valores(bloque, 'LISTED_ON')[0]],
    ['Nacionalidad', unidos(bloques(bloque, 'NATIONALITY').flatMap((b) => valores(b, 'VALUE')))],
    ['Nacimiento', unidos(bloques(bloque, 'INDIVIDUAL_DATE_OF_BIRTH').map((b) => valores(b, 'DATE')[0] || valores(b, 'YEAR')[0]))],
    ['Lugar de nacimiento', dentro('INDIVIDUAL_PLACE_OF_BIRTH', ['CITY', 'STATE_PROVINCE', 'COUNTRY'])],
    ['Cargo', unidos(bloques(bloque, 'DESIGNATION').flatMap((b) => valores(b, 'VALUE')))],
    ['Documento', dentro('INDIVIDUAL_DOCUMENT', ['TYPE_OF_DOCUMENT', 'NUMBER'])],
    ['Comentarios de la ONU (en inglés)', valores(bloque, 'COMMENTS1')[0]],
  ]);
}

function leerONU(buffer) {
  const xml = aTexto(buffer);
  if (!xml.includes('<CONSOLIDATED_LIST')) throw new Error('El archivo no es la lista consolidada de la ONU.');
  const publicada = /dateGenerated="([^"T]+)/.exec(xml)?.[1] || '';
  const entradas = [];
  for (const [, tipo, bloque] of xml.matchAll(/<(INDIVIDUAL|ENTITY)>([\s\S]*?)<\/\1>/g)) {
    const nombre = ['FIRST_NAME', 'SECOND_NAME', 'THIRD_NAME', 'FOURTH_NAME']
      .map((t) => valores(bloque, t)[0]).filter(Boolean).join(' ');
    if (!nombre) continue;
    entradas.push({
      clave: valores(bloque, 'DATAID')[0] || nombre,
      nombre,
      alias: valores(bloque, 'ALIAS_NAME'),
      rfc: [],
      curp: [],
      situacion: '',
      detalle: [tipo === 'ENTITY' ? 'Entidad' : 'Persona', valores(bloque, 'UN_LIST_TYPE')[0], valores(bloque, 'REFERENCE_NUMBER')[0]].filter(Boolean).join(' · '),
      datos: datosONU(bloque),
    });
  }
  return { publicada, entradas };
}

async function filasDe(buffer, nombreArchivo) {
  if (/\.xlsx$/i.test(nombreArchivo)) {
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(buffer);
    const filas = [];
    libro.worksheets[0]?.eachRow((r) => {
      const fila = [];
      for (let i = 1; i <= r.cellCount; i++) fila.push(r.getCell(i).text);
      filas.push(fila);
    });
    return filas;
  }
  if (!/\.(csv|txt)$/i.test(nombreArchivo)) throw new Error('Use un archivo de Excel (.xlsx) o CSV.');
  const texto = aTexto(buffer).replace(/^﻿/, '');
  const primera = texto.split(/\r?\n/, 1)[0];
  return leerCSV(texto, primera.split(';').length > primera.split(',').length ? ';' : ',');
}

// Archivos que carga la notaría (Personas Bloqueadas, PEP): una columna
// "Nombre" y, si las hay, "RFC", "CURP" y "Detalle".
async function leerArchivo(buffer, nombreArchivo) {
  const filas = await filasDe(buffer, nombreArchivo);
  const normal = (c) => String(c).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const inicio = filas.findIndex((f) => f.some((c) => normal(c).startsWith('nombre')));
  if (inicio < 0) throw new Error('El archivo debe tener una columna llamada "Nombre".');
  const cab = filas[inicio].map(normal);
  const col = (texto) => cab.findIndex((c) => c.startsWith(texto));
  const [iNombre, iRfc, iCurp, iDetalle] = [col('nombre'), col('rfc'), col('curp'), col('detalle')];
  const titulos = filas[inicio];
  // cualquier otra columna del archivo también se guarda y se muestra
  const otras = titulos.map((t, i) => i).filter((i) => titulos[i] && ![iNombre, iRfc, iCurp, iDetalle].includes(i)).slice(0, 10);
  const entradas = filas.slice(inicio + 1)
    .filter((f) => limpio(f[iNombre]))
    .map((f) => {
      const nombre = limpio(f[iNombre]);
      const rfc = identificador(f[iRfc]);
      const curp = identificador(f[iCurp]);
      return {
        clave: rfc || curp || nombre.toUpperCase(),
        nombre,
        alias: [],
        rfc: rfc ? [rfc] : [],
        curp: curp ? [curp] : [],
        situacion: '',
        detalle: limpio(f[iDetalle]).slice(0, 300),
        datos: pares(otras.map((i) => [String(titulos[i]).trim(), limpio(f[i])])),
      };
    });
  return { publicada: '', entradas };
}

module.exports = { leerCSV, leerSAT, leerOFAC, leerONU, leerArchivo };
