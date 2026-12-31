// routes/escrituras.js
const express = require('express');
const router = express.Router();
const path = require('path');
const multer = require('multer');
const fs = require('fs');

const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const xlsx = require('xlsx');

const Escritura = require('../models/Escritura');
const { FORMAS_PAGO, CANALES } = require('../utils/formasPago');
const Abogado = require('../models/Abogado');
const Anuncio = require('../models/Anuncio');
const Presupuesto = require('../models/Presupuesto');
const Recibo = require('../models/Recibo');
const EscrituraConfig = require('../models/EscrituraConfig');
const VolumenSkip = require('../models/VolumenSkip');

const ReciboLink = require('../models/ReciboLink');

const auth = require('../middleware/auth');
const { registrar } = require('../utils/bitacora');
const { diffTramite } = require('../utils/diffTramite');

// (Opcional) si tienes modelo Cliente; si no, no pasa nada
let Cliente = null;
try { Cliente = require('../models/Cliente'); } catch { /* opcional */ }

const ClienteGeneral = require('../models/ClienteGeneral');
const { equipoDe } = require('../utils/equipo');

const pldService = require('../pld/pldService');
const { revisarDatos } = require('../utils/candadoDatos');
const { inspeccionarPoder, esTramitePoder, buildPoderContexto } = require('../services/poderInspeccionService');

const PODERES_DIR = path.join(__dirname, '..', 'PoderesAdjuntos');





// --- helpers ---

// === Folios por volumen ===
const MAX_FOLIOS_POR_VOLUMEN = 300;

// NO se usan: 1,2,299,300  => Usables: 3..298
const MIN_FOLIO_USABLE = 3;
const MAX_FOLIO_USABLE = 298; // (MAX_FOLIOS_POR_VOLUMEN - 2)

// Normaliza un rango (si solo mandan folio, lo tomamos como desde=hasta=folio)
function rangoDe(r) {
  const d = r.folioDesde ?? r.folio_inicio ?? r.folioStart ?? r.folio ?? null;
  const h = r.folioHasta ?? r.folio_fin ?? r.folioEnd ?? r.folio ?? null;
  if (d == null && h == null) return null;
  const desde = Number(d);
  const hasta = Number(h ?? d);
  if (!Number.isFinite(desde) || !Number.isFinite(hasta)) return null;
  return { desde, hasta };
}

// ¿Traslapa?
function traslapa(a, b) {
  return a && b && a.desde <= b.hasta && b.desde <= a.hasta;
}

// Intenta incrementar etiqueta de volumen (“5” => “6”, “Libro 3” => “Libro 4”)
function incVolumenTag(vol) {
  const s = String(vol ?? '').trim();
  if (!s) return null;
  const m = s.match(/^(.*?)(\d+)\s*$/); // captura dígitos finales
  if (m) return `${m[1]}${Number(m[2]) + 1}`;
  if (/^\d+$/.test(s)) return String(Number(s) + 1);
  // si no hay número, no sabemos incrementar
  return null;
}

// >>> TESTAMENTO — utilidades HH:mm
function parseHHMM(s) {
  const m = String(s || '').trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  return { h: Number(m[1]), m: Number(m[2]) };
}
function toMinutes(s) {
  const p = parseHHMM(s);
  return p ? (p.h * 60 + p.m) : null;
}
function validRangeHHMM(inicio, fin) {
  const a = toMinutes(inicio), b = toMinutes(fin);
  return a != null && b != null && a < b;
}



// --- Helpers de usuario / recibos pendientes ---

function getUserNameFromReq(req) {
  const u = req.user || {};
  return (
    u.nombre ||
    u.name ||
    u.fullName ||
    u.username ||
    u.userName ||
    ''
  ).trim();
}

function getUserRolesFromReq(req) {
  const u = req.user || {};
  const roles = [];
  if (Array.isArray(u.roles)) roles.push(...u.roles);
  if (u.rol) roles.push(u.rol);
  if (u.role) roles.push(u.role);
  return roles.map(r => String(r).toUpperCase());
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* ---------------------------------------------------------------------- */
/* Candado de "solo lectura": ADMIN puede deshabilitar la toma/edición de  */
/* escrituras mientras se autorizan casos especiales. Deshabilitado       */
/* bloquea a TODOS, incluido ADMIN — la única acción que sigue viva es    */
/* volver a habilitarlo.                                                  */
/* ---------------------------------------------------------------------- */
async function getEscrituraConfig() {
  const cfg = await EscrituraConfig.findById('singleton').lean();
  return { habilitado: cfg ? cfg.habilitado !== false : true };
}

async function bloquearSiDeshabilitado(req, res, next) {
  try {
    const { habilitado } = await getEscrituraConfig();
    if (!habilitado) {
      return res.status(423).json({
        mensaje: 'Escrituras está deshabilitado temporalmente por administración. El sistema está en modo solo lectura.',
      });
    }
    next();
  } catch (err) {
    console.error('ESCRITURAS CANDADO ERROR:', err);
    next(); // un error de infraestructura aquí no debe tumbar la escritura
  }
}

router.get('/config', async (req, res) => {
  try {
    const data = await getEscrituraConfig();
    res.json({ ok: true, data });
  } catch (err) {
    console.error('ESCRITURAS CONFIG GET ERROR:', err);
    res.status(500).json({ ok: false, mensaje: 'Error obteniendo configuración' });
  }
});

// La operación recién guardada actualiza alertas y grado de riesgo.
// Un error aquí no impide guardar la escritura.
const evaluarRiesgo = () => require('../utils/consolidado').sincronizarAlertas()
  .catch((e) => console.error('Evaluación de riesgo:', e.message));

router.patch('/config', auth, async (req, res) => {
  try {
    const role = String(req.user?.role || req.user?.rol || '').toUpperCase();
    if (role !== 'ADMIN') {
      return res.status(403).json({ ok: false, mensaje: 'Solo un administrador puede modificar la configuración de Escrituras' });
    }

    if (typeof req.body?.habilitado !== 'boolean') {
      return res.status(400).json({ ok: false, mensaje: 'Falta el campo habilitado (boolean)' });
    }

    const cfg = await EscrituraConfig.findByIdAndUpdate(
      'singleton',
      {
        habilitado: req.body.habilitado,
        actualizadoPorId: req.user?.id != null ? Number(req.user.id) : null,
        actualizadoPorNombre: req.user?.nombre || '',
      },
      { upsert: true, new: true }
    ).lean();

    const data = { habilitado: cfg.habilitado !== false };
    req.app.get('io')?.emit('escrituras:config', data);

    res.json({ ok: true, data });
  } catch (err) {
    console.error('ESCRITURAS CONFIG PATCH ERROR:', err);
    res.status(500).json({ ok: false, mensaje: 'Error actualizando configuración' });
  }
});

/**
 * Cuenta cuántas escrituras sin recibo / justificante tiene
 * un abogado (según el campo `abogado` en la colección).
 *
 * Criterio "pendiente":
 *   - estatus_recibo NO está en ['CON_RECIBO', 'JUSTIFICADO']  (o no existe)
 *   - y los folios NO están cancelados: una escritura con folios cancelados
 *     ya no necesita recibo, así que no cuenta para el candado.
 */
async function countEscriturasSinReciboPorAbogado(nombreAbogado) {
  if (!nombreAbogado) return 0;

  //const regexAbogado = new RegExp(escapeRegex(nombreAbogado), 'i');

  const filter = {
    abogado: { $regex: `^${escapeRegex(nombreAbogado)}$`, $options: 'i' },
    'foliosCancelados.cancelado': { $ne: true },

    $or: [
      { estatus_recibo: { $exists: false } },
      { estatus_recibo: { $nin: ['CON_RECIBO', 'JUSTIFICADO'] } },
    ],
  };

  return Escritura.countDocuments(filter);
}


/**
 * Candado por folios no entregados: si el usuario 1008 (o quien tenga el permiso)
 * marcó una escritura porque faltan folios, el abogado responsable y su equipo
 * no pueden tomar nuevos números de escritura hasta que la marca se quite.
 * Devuelve los # de control de las escrituras que lo bloquean (vacío = libre).
 */
async function foliosNoEntregadosQueBloquean(user) {
  const marcadas = await Escritura.find({
    'foliosNoEntregados.marcado': true,
    'foliosCancelados.cancelado': { $ne: true },
  }).select('numeroControl abogado').lean();
  if (!marcadas.length) return [];

  const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\./g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const eq = await equipoDe(user?.id);
  const mios = [...new Set([user?.nombre, ...eq.nombres].map(norm).filter((n) => n.length > 3))];
  if (!mios.length) return [];

  return marcadas
    .filter((e) => {
      const ab = norm(e.abogado);
      return ab.length > 3 && mios.some((n) => n === ab || n.includes(ab) || ab.includes(n));
    })
    .map((e) => e.numeroControl);
}

// ¿traslapan rangos [a,b) y [c,d)?
function overlapped(aIni, aFin, bIni, bFin) {
  return aIni < bFin && bIni < aFin;
}
// <<< TESTAMENTO

// Montos numéricos (acepta '', null, undefined)
const numOrNull = (v) => {
  if (v === undefined) return undefined;   // "no tocar"
  if (v === null || v === '') return null; // limpiar
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};


// ⬇️ PEGA AQUÍ
function parseYMDLocal(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const y = +m[1], mo = +m[2] - 1, d = +m[3];
  return new Date(y, mo, d);
}

function parseFechaLoose(v) {
  if (!v) return null;
  if (v instanceof Date && !isNaN(v)) return v;

  const localYMD = parseYMDLocal(v);
  if (localYMD) return localYMD;

  const iso = new Date(v);
  if (!isNaN(iso)) return iso;

  const s = String(v).trim();
  const rx = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?(?:[ .]*([ap]\.?m?\.?))?$/i;
  const m = s.match(rx);
  if (!m) return null;

  let d  = parseInt(m[1], 10);
  let mo = parseInt(m[2], 10) - 1;
  let y  = parseInt(m[3], 10);
  let hh = parseInt(m[4] || '0', 10);
  let mi = parseInt(m[5] || '0', 10);
  let ss = parseInt(m[6] || '0', 10);
  const ampm = (m[7] || '').toLowerCase();

  if (ampm.startsWith('p') && hh < 12) hh += 12;
  if (ampm.startsWith('a') && hh === 12) hh = 0;

  return new Date(y < 100 ? 2000 + y : y, mo, d, hh, mi, ss);
}
// --- Helpers para Presupuesto ---

// mismos conceptos que usas al auto-llenar en POST /escrituras
const PRES_IMPUESTOS_KEYS = [
  'isr', 'isrAdquisicion',
  'traslacionDominio', 'traslacionDominio2', 'traslacionDominioRecargos',
  'ivaLocalComerc', 'actosJuridicos',
  'impuestoCedular', 'impuestoPredial',
];

const PRES_GASTOS_KEYS = [
  'registroPublico', 'registroPubVtaHip', 'registroPubPoderes',
  'registroPubOtros', 'registroPublicoRecargos',
  'solicPermiso', 'avisoPermiso', 'costoAvaluo', 'gastosGestiones',
  'tramiteForaneo', 'otrosConceptos',
  'certificados1', 'certificados2', 'certificados3',
];

function sumKeys(obj, keys) {
  return keys.reduce((acc, k) => acc + (Number(obj?.[k]) || 0), 0);
}

function numSafe(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function normText(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function isTestamentoTipo(tipo) {
  return /testamento/i.test(String(tipo || ''));
}

const TRAMITES_CON_MONTOS_PATTERNS = [
  /\besc\b/,
  /\bescr\b/,
  /\bescrit\b/,
  /\bescritura\b/,
  /\besscritura\b/,
  /\bcompra\s*venta\b/,
  /\bcompraventa\b/,
  /\bcompra\b/,
  /\bventa\b/,
  /\bcv\b/,
  /\bc\s+v\b/,
  /\bproto\b/,
  /\bprotocolizacion\b/,
  /\bdon\b/,
  /\bdonacion\b/,
  /\badj\b/,
  /\badjudicacion\b/,
];

// Tipo de sociedad que el frontend agrega al final de "SOCIEDAD": su "CV"
// chocaba con el patrón /\bcv\b/ (compraventa) y pedía presupuesto.
const RX_TIPO_SOCIEDAD = /\s+(SA DE CV|SRL DE CV|SA|AC)$/i;

function isTramiteConMontos(tipo) {
  const tipoStr = String(tipo || '');
  const sinSociedad = /sociedad/i.test(tipoStr)
    ? tipoStr.replace(RX_TIPO_SOCIEDAD, '')
    : tipoStr;

  const t = normText(sinSociedad)
    .replace(/[./-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!t) return false;
  if (isTestamentoTipo(t)) return false;

  return TRAMITES_CON_MONTOS_PATTERNS.some((rx) => rx.test(t));
}

function mapPresupuestoToRow(p) {
  const cargos = p.cargos || {};
  const honor  = p.honorariosCalc || {};

  // === AVALÚO / VALOR OPERACIÓN ===
  const valorAvaluo =
    // primero intenta campos planos camel / snake
    (p.valorAvaluo != null || p.valor_avaluo != null)
      ? numSafe(p.valorAvaluo ?? p.valor_avaluo)
      : (p.avaluo != null && p.avaluo !== 0)
        ? numSafe(p.avaluo)
        : numSafe(p.valorOperacion ?? p.valor_operacion);

  // === IMPUESTOS (acepta camel + snake) ===
  const totalImpuestos =
    (p.totalImpuestos != null || p.total_impuestos != null)
      ? numSafe(p.totalImpuestos ?? p.total_impuestos)
      : sumKeys(cargos, PRES_IMPUESTOS_KEYS);

  // === GASTOS EXTRA (camel + snake) ===
  const totalGastosExtra =
    (p.totalGastosExtra != null || p.total_gastos_extra != null)
      ? numSafe(p.totalGastosExtra ?? p.total_gastos_extra)
      : sumKeys(cargos, PRES_GASTOS_KEYS);

  // === HONORARIOS (camel + snake, plano o en honorariosCalc) ===
  const totalHonorarios =
    (p.totalHonorarios != null || p.total_honorarios != null ||
     honor.totalHonorarios != null || honor.total_honorarios != null)
      ? numSafe(
          p.totalHonorarios ??
          p.total_honorarios ??
          honor.totalHonorarios ??
          honor.total_honorarios
        )
      : (() => {
          const porc = Number(p.porcentajeHonorarios);
          if (Number.isFinite(porc) && porc > 0) {
            return numSafe(valorAvaluo * (porc / 100));
          }
          return 0;
        })();

  // === TEXTO / FECHA (mas campos) ===
  const descripcion =
    p.descripcion ||
    p.concepto ||
    p.observaciones ||
    p.tipoTramite ||
    '';

  const fecha = p.fecha || p.createdAt || null;

  return {
    _id: p._id,
    id: String(p._id),       // para DataGrid
    cliente: p.cliente,      // número de cliente
    fecha,
    descripcion,
    totalImpuestos,
    valorAvaluo,
    totalGastosExtra,
    totalHonorarios,
  };
}






// Calcula el máximo folio usado en un volumen
async function maxFolioUsado(volumen, excludeId = null) {
  const filter = { volumen: volumen };
  if (excludeId) filter._id = { $ne: excludeId };

  const docs = await Escritura.find(filter, {
    folioDesde: 1, folioHasta: 1, folio: 1, folio_inicio: 1, folio_fin: 1
  }).lean();

  let max = 0;
  for (const d of docs) {
    const r = rangoDe(d);
    if (r && r.hasta >= MIN_FOLIO_USABLE && r.hasta <= MAX_FOLIO_USABLE) {
      max = Math.max(max, r.hasta);
    }
  }

  // Un ADMIN pudo haber cerrado este volumen a propósito ("Brincar volumen")
  // dejando los folios restantes sin usar — para todo efecto de cálculo, el
  // volumen cuenta como agotado a partir de ese momento.
  const skip = await VolumenSkip.findOne({ volumen }).select('_id').lean();
  if (skip) max = Math.max(max, MAX_FOLIO_USABLE);

  return max;
}

async function siguienteSlot(volumen, len = 1, excludeId = null) {
  len = Math.max(1, Number(len) || 1);
  let vol = volumen;
  if (!vol) return { volumen: null, desde: null };

  const maxUsado = await maxFolioUsado(vol, excludeId);

  // si no hay folios o está antes del mínimo usable, arrancamos en 3
  const candidato = Math.max(MIN_FOLIO_USABLE, maxUsado + 1);

  // si cabe dentro del rango usable (3..298)
  if (candidato + len - 1 <= MAX_FOLIO_USABLE) {
    return { volumen: vol, desde: candidato };
  }

  // no cabe, saltamos a siguiente volumen y empezamos en 3
  const next = incVolumenTag(vol);
  if (!next) return { volumen: vol, desde: candidato }; // no sabemos incrementar
  return { volumen: next, desde: MIN_FOLIO_USABLE };
}

// Para el contador de folios: volumen de la escritura más reciente y cuántos
// folios usables (3..298) quedan libres en ese volumen antes de saltar al
// siguiente. Reusa siguienteSlot(), la misma lógica ya validada que se usa
// para sugerir el próximo folio al capturar una escritura nueva.
async function computeFolioActual() {
  const last = await Escritura
    .findOne({}, { numeroControl: 1, volumen: 1 })
    .sort({ numeroControl: -1 })
    .lean();

  const volumenActual = last?.volumen || null;
  const ultimoNumeroControl = Number(last?.numeroControl) || 0;

  if (!volumenActual) {
    return {
      volumenActual: null,
      siguienteFolio: MIN_FOLIO_USABLE,
      foliosRestantes: MAX_FOLIO_USABLE - MIN_FOLIO_USABLE + 1,
      ultimoNumeroControl,
    };
  }

  const slot = await siguienteSlot(volumenActual, 1);
  const mismoVolumen = slot.volumen === volumenActual;
  const foliosRestantes = mismoVolumen ? Math.max(0, MAX_FOLIO_USABLE - slot.desde + 1) : 0;

  return { volumenActual, siguienteFolio: slot.desde, foliosRestantes, ultimoNumeroControl };
}


// Verifica traslape en un volumen con un rango dado
async function hayTraslape(volumen, rango, excludeId = null) {
  if (!rango) return false;
  const filter = { volumen: volumen };
  if (excludeId) filter._id = { $ne: excludeId };
  const docs = await Escritura.find(filter, {
    folioDesde: 1, folioHasta: 1, folio: 1, folio_inicio: 1, folio_fin: 1
  }).lean();

  for (const d of docs) {
    const r = rangoDe(d);
    if (traslapa(rango, r)) return true;
  }
  return false;
}

// Ajusta automáticamente (rollover) un rango a 1300 por volumen
async function ajustarRangoAuto({ volumen, desde, hasta, excludeId }) {
  if (!volumen || !Number.isFinite(desde) || !Number.isFinite(hasta))
    return { volumen, desde, hasta };

  const len = Math.max(1, hasta - desde + 1);

  // Colocar en el siguiente hueco disponible (respetando 1300)
  const slot = await siguienteSlot(volumen, len, excludeId);
  if (!slot.volumen || !slot.desde) return { volumen, desde, hasta };

  let v = slot.volumen;
  let d = slot.desde;
  let h = d + len - 1;

  // antes: if (h > MAX_FOLIOS_POR_VOLUMEN) ...
if (h > MAX_FOLIO_USABLE) {
  const next = incVolumenTag(v);
  if (next) { v = next; d = MIN_FOLIO_USABLE; h = d + len - 1; }
}

  return { volumen: v, desde: d, hasta: h };
}

const upload = multer({
  dest: path.join(__dirname, '../tmp'),
  limits: { fileSize: 10 * 1024 * 1024 }
});

// POST /escrituras/poder/inspeccionar
// Vista previa: el abogado sube el .docx del Poder ANTES de confirmar que
// toma el número, ve el porcentaje/sugerencias de Claude, y decide si
// corrige o continúa. No crea ni modifica nada — es de solo análisis.
router.post('/poder/inspeccionar', auth, upload.single('documento'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ mensaje: 'Sube el documento de Word del poder.' });
    }

    const buffer = fs.readFileSync(req.file.path);
    const contexto = await buildPoderContexto(req.body.clienteId, req.body.tipoTramite);
    const resultado = await inspeccionarPoder(buffer, contexto);
    res.json({ ok: true, data: resultado });
  } catch (e) {
    console.error('INSPECCIONAR PODER ERROR:', e);
    const mensaje = e.code === 'NO_API_KEY'
      ? 'La inspección por IA no está configurada todavía (falta la API key en el servidor).'
      : (e.code === 'SIN_TEXTO' ? e.message : 'No se pudo analizar el documento.');
    res.status(500).json({ mensaje, detalle: e.message });
  } finally {
    if (req.file?.path) { try { fs.unlinkSync(req.file.path); } catch {} }
  }
});

const pick = (obj, keys) =>
  keys.reduce((acc, k) => (obj[k] !== undefined ? (acc[k] = obj[k], acc) : acc), {});

async function nextNumeroControl() {
  const last = await Escritura.findOne({}, { numeroControl: 1 }).sort({ numeroControl: -1 }).lean();
  return (last?.numeroControl || 0) + 1;
}

// Normalizadores de folios
function normVolumen(v) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s || null; // volumen puede ser texto (Libro "A", "2024-2", etc.)
}
function normFolio(n) {
  if (n === undefined || n === null || n === '') return null;
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
}
function hasRange(volumen, desde, hasta) {
  return volumen && desde != null && hasta != null;
}

function invalidRange(desde, hasta) {
  return !(
    Number.isFinite(desde) &&
    Number.isFinite(hasta) &&
    desde >= MIN_FOLIO_USABLE &&
    hasta <= MAX_FOLIO_USABLE &&
    desde <= hasta
  );
}


function overlapQuery(volumen, desde, hasta, excludeId) {
  const q = {
    volumen,
    folioDesde: { $ne: null },
    folioHasta: { $ne: null },
    $expr: {
      // (folioDesde <= hasta) && (folioHasta >= desde)
      $and: [
        { $lte: ['$folioDesde', hasta] },
        { $gte: ['$folioHasta', desde] }
      ]
    }
  };
  if (excludeId) q._id = { $ne: excludeId };
  return q;
}

// ====== Rutas ======





// GET /escrituras/search?q=texto
// Sugerencias (datalist) devolviendo SOLO los números de escritura (strings)
router.get('/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ data: [] });

    // Búsqueda por prefijo/contiene en numeroControl convirtiéndolo a string,
    // y también por cliente/abogado si hace falta.
    const findFilter = {
      $and: [
        { tipoTramite: { $regex: 'escritura', $options: 'i' } },
        {
          $or: [
            { $expr: { $regexMatch: { input: { $toString: '$numeroControl' }, regex: q, options: 'i' } } },
            { cliente: { $regex: q, $options: 'i' } },
            { abogado: { $regex: q, $options: 'i' } },
          ]
        }
      ]
    };

    const rows = await Escritura.find(findFilter, { numeroControl: 1 })
      .sort({ numeroControl: -1 })
      .limit(50)
      .lean();

    // devolver como array de strings para el datalist
    const list = [...new Set(rows.map(r => String(r.numeroControl)))];
    res.json({ data: list });
  } catch (e) {
    res.status(500).json({ msg: 'Error en búsqueda de escrituras', detalle: e.message });
  }
});



// GET /escrituras
router.get('/', async (req, res) => {
  try {
    const { q, volumen } = req.query || {};
    const filter = {};
    if (q) {
      const n = Number(q);
      const or = [
        { cliente: { $regex: q, $options: 'i' } },
        { tipoTramite: { $regex: q, $options: 'i' } },
        { abogado: { $regex: q, $options: 'i' } },
        { volumen: { $regex: q, $options: 'i' } },
      ];
      if (!Number.isNaN(n)) {
        or.push({ numeroControl: n });
        or.push({ folioDesde: n });
        or.push({ folioHasta: n });
      }
      filter.$or = or;
    }
    if (volumen) filter.volumen = { $regex: String(volumen), $options: 'i' };

    const items = await Escritura
      .find(filter)
      .sort({ fecha: -1, numeroControl: -1 })
      .lean();

    res.json(items);
  } catch (e) {
    res.status(500).json({ mensaje: 'Error listando escrituras', detalle: e.message });
  }
});



function buildEscriturasSummary(docs = []) {
  const resumenPorAbogado = new Map();

  let totalHonorariosGlobal = 0;
  let totalImpuestosGlobal = 0;

  let conPresupuesto = 0;
  let sinPresupuesto = 0;

  for (const d of docs) {
    const abogado = String(d.abogado || 'Sin abogado').trim() || 'Sin abogado';
    const honorarios = Number(d.totalHonorarios) || 0;
    const impuestos = Number(d.totalImpuestos) || 0;

    totalHonorariosGlobal += honorarios;
    totalImpuestosGlobal += impuestos;

    // Consideraremos que "tiene presupuesto" si trae cualquiera de estos montos > 0
    const tienePresupuesto =
      (Number(d.totalHonorarios) || 0) > 0 ||
      (Number(d.totalImpuestos) || 0) > 0 ||
      (Number(d.totalGastosExtra) || 0) > 0 ||
      (Number(d.valorAvaluo) || 0) > 0;

    if (tienePresupuesto) conPresupuesto++;
    else sinPresupuesto++;

    if (!resumenPorAbogado.has(abogado)) {
  resumenPorAbogado.set(abogado, {
    abogado,
    tramites: 0,
    conPresupuesto: 0,
    sinPresupuesto: 0,
    totalHonorarios: 0,
    totalImpuestos: 0,
  });
}

const item = resumenPorAbogado.get(abogado);
item.tramites += 1;
item.totalHonorarios += honorarios;
item.totalImpuestos += impuestos;

if (tienePresupuesto) item.conPresupuesto += 1;
else item.sinPresupuesto += 1;
  }

  return {
    porAbogado: Array.from(resumenPorAbogado.values()).sort((a, b) =>
      a.abogado.localeCompare(b.abogado, 'es', { sensitivity: 'base' })
    ),
    totalHonorariosGlobal,
    totalImpuestosGlobal,
    conPresupuesto,
    sinPresupuesto,
    totalTramites: docs.length,
  };
}


function formatDateDMYUTC(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';

  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();

  return `${dd}/${mm}/${yyyy}`;
}

function formatDateYMDUTC(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';

  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();

  return `${yyyy}-${mm}-${dd}`;
}



// GET /escrituras/export?format=excel|pdf&from=YYYY-MM-DD&to=YYYY-MM-DD&cliente=...&abogado=...&volumen=...
router.get('/export', async (req, res) => {
  try {
    const PDFDocument = require('pdfkit');
    const dayjs = require('dayjs');
    const fs = require('fs');
    const path = require('path');
    const ExcelJS = require('exceljs');

    const { format = 'excel', from, to, cliente, abogado, volumen } = req.query || {};

    /* ===================== FILTRO ===================== */
    const filter = {};

    if (from || to) {
  filter.fecha = {};

  if (from) {
    filter.fecha.$gte = new Date(`${from}T00:00:00.000Z`);
  }

  if (to) {
    filter.fecha.$lte = new Date(`${to}T23:59:59.999Z`);
  }
}
    if (cliente) filter.cliente = { $regex: String(cliente).trim(), $options: 'i' };

    // Si tu abogado en Escritura es string, esto está bien:
    if (abogado) filter.abogado = { $regex: String(abogado).trim(), $options: 'i' };

    if (volumen) filter.volumen = { $regex: String(volumen).trim(), $options: 'i' };

  const docs = await Escritura.aggregate([
  { $match: filter },
  { $sort: { numeroControl: 1 } },

  // 1) Recibo directo (por control)
  {
    $lookup: {
      from: 'recibos',
      let: { ctrl: '$numeroControl' },
      pipeline: [
        { $match: { $expr: { $eq: ['$control', '$$ctrl'] }, estatus: 'Activo' } },
        { $sort: { fecha: -1, createdAt: -1 } },
        { $limit: 1 },
        { $project: { _id: 1, control: 1, fecha: 1 } }
      ],
      as: 'reciboDirecto'
    }
  },
  { $addFields: { reciboDirecto: { $arrayElemAt: ['$reciboDirecto', 0] } } },

  // 2) Link (por control) -> trae reciboId
  {
    $lookup: {
      from: 'recibolinks',
      let: { ctrl: '$numeroControl' },
      pipeline: [
        { $match: { $expr: { $eq: ['$control', '$$ctrl'] } } },
        { $sort: { createdAt: -1 } },
        { $limit: 1 },
        { $project: { reciboId: 1, control: 1 } }
      ],
      as: 'reciboLink'
    }
  },
  { $addFields: { reciboLink: { $arrayElemAt: ['$reciboLink', 0] } } },

  // 3) Recibo por link (por _id)
  {
    $lookup: {
      from: 'recibos',
      let: { rid: '$reciboLink.reciboId' },
      pipeline: [
        { $match: { $expr: { $eq: ['$_id', '$$rid'] }, estatus: 'Activo' } },
        { $project: { _id: 1, control: 1, fecha: 1 } }
      ],
      as: 'reciboVinculado'
    }
  },
  { $addFields: { reciboVinculado: { $arrayElemAt: ['$reciboVinculado', 0] } } },

  // 4) Elegir reciboFinal + bandera vinculado
 {
  $addFields: {
    reciboFinal: { $ifNull: ['$reciboDirecto', '$reciboVinculado'] },

    reciboEsVinculado: {
      $cond: [
        {
          $and: [
            { $eq: [ { $ifNull: ['$reciboDirecto', null] }, null ] },     // no hay directo
            { $ne: [ { $ifNull: ['$reciboVinculado', null] }, null ] }    // sí hay vinculado
          ]
        },
        true,
        false
      ]
    }
  }
}

]);
const summary = buildEscriturasSummary(docs);
    /* ===================== PDF ===================== */
    if (String(format).toLowerCase() === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="escrituras_${dayjs().format('YYYYMMDD_HHmm')}.pdf"`);

      const doc = new PDFDocument({ margin: 36 });
      doc.pipe(res);

      // --- logo opcional (igual a protocolito) ---
      const LOGO_CANDIDATES = [
        path.join(__dirname, '..', '..', 'frontend', 'public', 'logo-n17.png'),
        path.join(process.cwd(), 'frontend', 'public', 'logo-n17.png'),
      ];
      const LOGO_PATH = LOGO_CANDIDATES.find(p => { try { return fs.existsSync(p); } catch { return false; } });

      const PAGE = {
        left: doc.page.margins.left,
        right: doc.page.width - doc.page.margins.right,
        top: doc.page.margins.top,
        bottom: doc.page.height - doc.page.margins.bottom,
        width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
      };

      const PADDING_X = 4;
      const HEADER_H = 18;
      const CELL_FONT_SIZE = 9;
      const HEADER_FONT_SIZE = 9;

      const moneyFmt = (n) =>
        `$${Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

      // Mapeo a filas “planas” para tabla
      const rows = docs.map(r => {
        const fecha = formatDateDMYUTC(r.fecha);
        const folioStr =
          (r.folioDesde != null && r.folioHasta != null) ? `${r.folioDesde} a ${r.folioHasta}` : '—';

        const montos = [
          `Imp: ${moneyFmt(r.totalImpuestos)}`,
          `Avalúo: ${moneyFmt(r.valorAvaluo)}`,
          `Extras: ${moneyFmt(r.totalGastosExtra)}`,
          `Honor: ${moneyFmt(r.totalHonorarios)}`,
        ].join(' · ');


        const REC_STATUS = String(r.estatus_recibo || '').toUpperCase();

// Número corto del recibo (como ya lo estabas haciendo)
const reciboNumero = r.reciboFinal?._id
  ? String(r.reciboFinal._id).slice(-5).toUpperCase()
  : null;

const tagVinc = r.reciboEsVinculado ? '*' : '';


// Lógica de la celda "Recibo / Just."
const reciboJustificante =
  (REC_STATUS === 'CON_RECIBO')
    ? (reciboNumero ? `${reciboNumero}${tagVinc}` : '—')
    : (REC_STATUS === 'JUSTIFICADO')
      ? (r.justificante_text ? String(r.justificante_text).trim() : '—')
      : '—';




        return {
          numeroControl: r.numeroControl ?? '',
          fecha,
          cliente: r.cliente ?? '',
          tipoTramite: r.tipoTramite ?? '',
          abogado: r.abogado ?? '',
          volumen: r.volumen ?? '',
          folio: folioStr,
          montos,
          reciboJustificante,
          estatus_entrega: r.estatus_entrega ?? '',
          estatus_recibo: r.estatus_recibo ?? '',
          observaciones: r.observaciones ?? '',
        };
      });

      // Columnas (ajusta porcentajes a tu gusto)
      const COLS = [
        { key: 'numeroControl', title: '#', width: Math.round(PAGE.width * 0.05) },
        { key: 'fecha',         title: 'Fecha',    width: Math.round(PAGE.width * 0.10) },
        { key: 'cliente',       title: 'Cliente',  width: Math.round(PAGE.width * 0.17) },
        { key: 'tipoTramite',   title: 'Tipo',     width: Math.round(PAGE.width * 0.14) },
        { key: 'abogado',       title: 'Abogado',  width: Math.round(PAGE.width * 0.14) },
        { key: 'volumen',       title: 'Vol.',     width: Math.round(PAGE.width * 0.06) },
        { key: 'folio',         title: 'Folio',    width: Math.round(PAGE.width * 0.10) },
        { key: 'reciboJustificante', title: 'Recibo/Just.', width: Math.round(PAGE.width * 0.11) },

        { key: 'montos',        title: 'Montos',   width: PAGE.width }, // corrige abajo
      ];
      const sumExceptLast = COLS.slice(0, -1).reduce((a, c) => a + c.width, 0);
      COLS[COLS.length - 1].width = PAGE.width - sumExceptLast;

      function drawLogoLeft(yStart) {
        const MAX_W = Math.min(140, PAGE.width * 0.22);
        const MAX_H = 86;

        try {
          if (LOGO_PATH && fs.existsSync(LOGO_PATH)) {
            const x = PAGE.left;
            const y = yStart + 4;
            doc.image(LOGO_PATH, x, y, { fit: [MAX_W, MAX_H] });
            return { top: yStart, height: MAX_H + 8, bandWidth: MAX_W };
          }
        } catch (e) {
          // noop
        }
        return { top: yStart, height: 0, bandWidth: MAX_W };
      }

      function drawPageHeader() {
        const TITLE_SIZE = 20;
        const SUB_SIZE = 11;

        const logo = drawLogoLeft(PAGE.top);

        const gap = 14;
        const xRight = PAGE.left + logo.bandWidth + gap;
        const wRight = PAGE.right - xRight;

        let yRight = PAGE.top + 14;
        doc.fillColor('black')
          .fontSize(TITLE_SIZE)
          .text('Reporte Escrituras', xRight, yRight, { width: wRight, align: 'left' });

        const titleBottom = doc.y + 2;
        const accentW = Math.min(90, wRight * 0.25);
        doc.moveTo(xRight, titleBottom).lineTo(xRight + accentW, titleBottom)
          .lineWidth(2).strokeColor('#999').stroke();
        doc.strokeColor('black').lineWidth(1);

        yRight = titleBottom + 6;

        const filtroTxt1 = [
          from ? `Desde: ${dayjs(from).format('DD/MM/YYYY')}` : null,
          to   ? `Hasta: ${dayjs(to).format('DD/MM/YYYY')}` : null,
        ].filter(Boolean).join('   |   ');

        const filtroTxt2 = [
          cliente ? `Cliente: ${cliente}` : null,
          abogado ? `Abogado: ${abogado}` : null,
          volumen ? `Volumen: ${volumen}` : null,
        ].filter(Boolean).join('   |   ');

        const emitido = `Emitido: ${dayjs().format('DD/MM/YYYY HH:mm')}`;

        doc.fontSize(SUB_SIZE).fillColor('#666');
        if (filtroTxt1) { doc.text(filtroTxt1, xRight, yRight, { width: wRight }); yRight = doc.y + 2; }
        if (filtroTxt2) { doc.text(filtroTxt2, xRight, yRight, { width: wRight }); yRight = doc.y + 2; }
        doc.fillColor('#888').text(emitido, xRight, yRight, { width: wRight });

        const textBottom = doc.y;
        const headerBottom = Math.max(PAGE.top + logo.height, textBottom) + 12;

        doc.moveTo(PAGE.left, headerBottom).lineTo(PAGE.right, headerBottom)
          .lineWidth(0.8).strokeColor('#bbb').stroke();
        doc.strokeColor('black').lineWidth(1);

        return headerBottom + 8;
      }

      function drawTableHeader(y) {
        doc.fontSize(HEADER_FONT_SIZE).fillColor('#000');
        let x = PAGE.left;
        COLS.forEach(col => {
          doc.rect(x, y, col.width, HEADER_H).stroke();
          doc.text(col.title, x + PADDING_X, y + 4, { width: col.width - 2 * PADDING_X, align: 'left' });
          x += col.width;
        });
        return y + HEADER_H;
      }

      function cellHeight(text, width) {
        const h = doc.heightOfString(String(text ?? ''), {
          width: width - 2 * PADDING_X,
          align: 'left',
          fontSize: CELL_FONT_SIZE,
        });
        return Math.max(h + 6, 16);
      }

      function drawRow(y, row) {
        doc.fontSize(CELL_FONT_SIZE).fillColor('#000');

        const rowH = Math.max(...COLS.map(col => cellHeight(row[col.key], col.width)));

        if (y + rowH > PAGE.bottom) {
          doc.addPage();
          const yHeader = drawPageHeader();
          y = drawTableHeader(yHeader + 8);
        }

        let x = PAGE.left;
        COLS.forEach(col => {
          doc.rect(x, y, col.width, rowH).stroke();
          doc.text(String(row[col.key] ?? ''), x + PADDING_X, y + 3, {
            width: col.width - 2 * PADDING_X,
            align: 'left',
          });
          x += col.width;
        });

        return y + rowH;
      }

      // Render
      const yHeader = drawPageHeader();
let y = drawTableHeader(yHeader);
rows.forEach(r => { y = drawRow(y, r); });

// =====================
// RESUMEN FINAL PDF
// =====================
function ensureSpace(heightNeeded = 120) {
  if (y + heightNeeded > PAGE.bottom) {
    doc.addPage();
    y = drawPageHeader();
  }
}



ensureSpace(180);

y += 14;
doc.fontSize(13).fillColor('#000').text('Resumen general', PAGE.left, y);
y = doc.y + 8;

doc.fontSize(10).fillColor('#222');
doc.text(`Total de trámites: ${summary.totalTramites}`, PAGE.left, y);
y = doc.y + 4;
doc.text(`Con presupuesto: ${summary.conPresupuesto}`, PAGE.left, y);
y = doc.y + 4;
doc.text(`Sin presupuesto: ${summary.sinPresupuesto}`, PAGE.left, y);
y = doc.y + 4;
doc.text(`Suma total honorarios: ${moneyFmt(summary.totalHonorariosGlobal)}`, PAGE.left, y);
y = doc.y + 4;
doc.text(`Suma total impuestos: ${moneyFmt(summary.totalImpuestosGlobal)}`, PAGE.left, y);
y = doc.y + 10;

doc.fontSize(12).fillColor('#000').text('Detalle por abogado', PAGE.left, y);
y = doc.y + 8;

// mini tabla
const summaryCols = [
  { title: 'Abogado', key: 'abogado', width: Math.round(PAGE.width * 0.28) },
  { title: 'Trámites', key: 'tramites', width: Math.round(PAGE.width * 0.10) },
  { title: 'Con pres.', key: 'conPresupuesto', width: Math.round(PAGE.width * 0.12) },
  { title: 'Sin pres.', key: 'sinPresupuesto', width: Math.round(PAGE.width * 0.12) },
  { title: 'Honorarios', key: 'totalHonorarios', width: Math.round(PAGE.width * 0.19) },
  { title: 'Impuestos', key: 'totalImpuestos', width: Math.round(PAGE.width * 0.19) },
];

const summaryHeaderH = 18;

const drawSummaryHeader = () => {
  let x = PAGE.left;
  doc.fontSize(9).fillColor('#000');
  summaryCols.forEach(col => {
    doc.rect(x, y, col.width, summaryHeaderH).stroke();
    doc.text(col.title, x + 4, y + 4, { width: col.width - 8 });
    x += col.width;
  });
  y += summaryHeaderH;
};

const drawSummaryRow = (row) => {
  const values = {
  abogado: row.abogado,
  tramites: String(row.tramites),
  conPresupuesto: String(row.conPresupuesto),
  sinPresupuesto: String(row.sinPresupuesto),
  totalHonorarios: moneyFmt(row.totalHonorarios),
  totalImpuestos: moneyFmt(row.totalImpuestos),
};

  const rowH = 18;

  if (y + rowH > PAGE.bottom) {
    doc.addPage();
    y = drawPageHeader();
    drawSummaryHeader();
  }

  let x = PAGE.left;
  summaryCols.forEach(col => {
    doc.rect(x, y, col.width, rowH).stroke();
    doc.text(String(values[col.key] ?? ''), x + 4, y + 4, {
      width: col.width - 8,
    });
    x += col.width;
  });
  y += rowH;
};

drawSummaryHeader();
summary.porAbogado.forEach(drawSummaryRow);

doc.end();
return;
    }

    /* ===================== EXCEL (igual que ya tenías) ===================== */
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Escrituras');
    ws.columns = [
      { header: '# Control', key: 'numeroControl', width: 12 },
      { header: 'Fecha', key: 'fecha', width: 12 },
      { header: 'Cliente', key: 'cliente', width: 32 },
      { header: 'Tipo de trámite', key: 'tipoTramite', width: 28 },
      { header: 'Abogado', key: 'abogado', width: 18 },
      { header: 'Volumen', key: 'volumen', width: 14 },
      { header: 'Folio desde', key: 'folioDesde', width: 14 },
      { header: 'Folio hasta', key: 'folioHasta', width: 14 },
      { header: 'Total impuestos', key: 'totalImpuestos', width: 16 },
      { header: 'Valor avalúo', key: 'valorAvaluo', width: 16 },
      { header: 'Gastos extra', key: 'totalGastosExtra', width: 16 },
      { header: 'Honorarios', key: 'totalHonorarios', width: 16 },
      { header: 'Estatus entrega', key: 'estatus_entrega', width: 16 },
      { header: 'Estatus recibo', key: 'estatus_recibo', width: 16 },
      { header: 'Observaciones', key: 'observaciones', width: 50 },
      { header: 'Recibo', key: 'recibo', width: 12 },
{ header: 'Recibo vinculado', key: 'reciboVinculado', width: 16 },

    ];
//const reciboNumero = r.reciboFinalDoc?._id ? String(r.reciboFinalDoc._id).slice(-5).toUpperCase() : '';

    docs.forEach(r => {
  const reciboNumero = r.reciboFinal?._id
    ? String(r.reciboFinal._id).slice(-5).toUpperCase()
    : '';

  ws.addRow({
    numeroControl: r.numeroControl,
    fecha: formatDateYMDUTC(r.fecha),
    cliente: r.cliente,
    tipoTramite: r.tipoTramite,
    abogado: r.abogado,
    volumen: r.volumen ?? '',
    folioDesde: r.folioDesde ?? '',
    folioHasta: r.folioHasta ?? '',
    totalImpuestos: r.totalImpuestos ?? '',
    valorAvaluo: r.valorAvaluo ?? '',
    totalGastosExtra: r.totalGastosExtra ?? '',
    totalHonorarios: r.totalHonorarios ?? '',
    estatus_entrega: r.estatus_entrega ?? '',
    estatus_recibo: r.estatus_recibo ?? '',
    observaciones: r.observaciones || '',
    recibo: reciboNumero
      ? (r.reciboEsVinculado ? `${reciboNumero} (VINC)` : reciboNumero)
      : '',
    reciboVinculado: r.reciboEsVinculado ? 'SI' : '',
  });
});

    // =====================
// RESUMEN FINAL EXCEL
// =====================
const moneyNumFmt = '$#,##0.00';

ws.addRow([]);
ws.addRow(['RESUMEN GENERAL']);
ws.addRow(['Total de trámites', summary.totalTramites]);
ws.addRow(['Con presupuesto', summary.conPresupuesto]);
ws.addRow(['Sin presupuesto', summary.sinPresupuesto]);
ws.addRow(['Suma total honorarios', summary.totalHonorariosGlobal]);
ws.addRow(['Suma total impuestos', summary.totalImpuestosGlobal]);

// formato moneda a las filas de totales
ws.getCell(`B${ws.lastRow.number - 1}`).numFmt = moneyNumFmt; // honorarios
ws.getCell(`B${ws.lastRow.number}`).numFmt = moneyNumFmt;     // impuestos

ws.addRow([]);
ws.addRow(['DETALLE POR ABOGADO']);
ws.addRow([
  'Abogado',
  'Trámites',
  'Con presupuesto',
  'Sin presupuesto',
  'Total honorarios',
  'Total impuestos'
]);

summary.porAbogado.forEach(item => {
  const row = ws.addRow([
    item.abogado,
    item.tramites,
    item.conPresupuesto,
    item.sinPresupuesto,
    item.totalHonorarios,
    item.totalImpuestos,
  ]);
  row.getCell(5).numFmt = moneyNumFmt;
  row.getCell(6).numFmt = moneyNumFmt;
});

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="escrituras.xlsx"');
    await wb.xlsx.write(res);
    res.end();

  } catch (e) {
    console.error(e);
    res.status(500).json({ mensaje: 'Error exportando', detalle: e.message });
  }
});


// POST /escrituras/import
router.post('/import', auth, upload.single('file'), bloquearSiDeshabilitado, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ mensaje: 'Sube un archivo .xlsx o .csv' });

    const buf = fs.readFileSync(req.file.path);
    const wb = xlsx.read(buf, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' });

    let recibidas = rows.length, procesadas = 0, insertadas = 0, actualizadas = 0, errores = [];

    for (const r of rows) {
      try {
        const numeroControl = Number(r.numeroControl || r.control || r['#control'] || r['# Control']);
        const volumen = normVolumen(r.volumen || r.libro || r['Volumen'] || r['Libro']);
        const folioDesde = normFolio(r.folioDesde || r['Folio desde'] || r.folio_inicio || r.folioStart);
        const folioHasta = normFolio(r.folioHasta || r['Folio hasta'] || r.folio_fin || r.folioEnd);

        // Montos desde Excel/CSV (acepta headers alternos)
        const mTotalImpuestos  = numOrNull(r.totalImpuestos  ?? r['Total impuestos']  ?? r.total_impuestos);
        const mValorAvaluo     = numOrNull(r.valorAvaluo     ?? r['Valor avalúo']     ?? r.valor_avaluo);
        const mGastosExtra     = numOrNull(r.totalGastosExtra ?? r['Gastos extra']     ?? r.total_gastos_extra);
        const mHonorarios      = numOrNull(r.totalHonorarios  ?? r['Honorarios']       ?? r.total_honorarios);

        const data = {
          numeroControl,
          tipoTramite: String(r.tipoTramite || r.tipo || r['Tipo de trámite'] || '—'),
          cliente: String(r.cliente || r['Cliente'] || '—'),
          fecha: r.fecha ? (parseYMDLocal(r.fecha) || parseFechaLoose(r.fecha) || new Date(r.fecha)) : new Date(),
          abogado: String(r.abogado || r['Abogado'] || '—'),
          observaciones: String(r.observaciones || ''),
          volumen,
          folioDesde,
          folioHasta,
          ...(mTotalImpuestos  !== undefined ? { totalImpuestos: mTotalImpuestos }   : {}),
          ...(mValorAvaluo     !== undefined ? { valorAvaluo: mValorAvaluo }         : {}),
          ...(mGastosExtra     !== undefined ? { totalGastosExtra: mGastosExtra }     : {}),
          ...(mHonorarios      !== undefined ? { totalHonorarios: mHonorarios }       : {}),
        };
        if (!data.numeroControl || !data.tipoTramite || !data.cliente || !data.fecha || !data.abogado) {
          throw new Error('Fila incompleta');
        }
        if (hasRange(data.volumen, data.folioDesde, data.folioHasta) && invalidRange(data.folioDesde, data.folioHasta)) {
          throw new Error('Rango de folio inválido');
        }
        if (hasRange(data.volumen, data.folioDesde, data.folioHasta)) {
          const clash = await Escritura.findOne(overlapQuery(data.volumen, data.folioDesde, data.folioHasta));
          if (clash) throw new Error(`Traslape de folio con #${clash.numeroControl}`);
        }

        const exists = await Escritura.findOne({ numeroControl: data.numeroControl });
        if (exists) {
          const antes = exists.toObject();
          await Escritura.updateOne({ _id: exists._id }, { $set: data });
          actualizadas++;
          const cambios = diffTramite(antes, data);
          if (cambios) await registrar(req, {
            accion: 'IMPORTAR_ACTUALIZACION_ESCRITURA', entidad: 'Escritura', entidadId: data.numeroControl, clienteId: exists.clienteId,
            detalle: `Escritura #${data.numeroControl} actualizada por importación. ${cambios}`,
          });
        } else {
          await Escritura.create(data);
          insertadas++;
          await registrar(req, {
            accion: 'CREAR_ESCRITURA', entidad: 'Escritura', entidadId: data.numeroControl,
            detalle: `Escritura #${data.numeroControl} creada por importación — ${data.cliente}`,
          });
        }
        procesadas++;
      } catch (err) {
        errores.push({ fila: procesadas + insertadas + actualizadas + 1, error: err.message });
      }
    }

    res.json({ recibidas, procesadas, insertadas, actualizadas, errores });
  } catch (e) {
    res.status(500).json({ mensaje: 'Error importando', detalle: e.message });
  } finally {
    try { fs.unlinkSync(req.file.path); } catch {}
  }
});

// GET /escrituras/folio/next?volumen=V&len=K
/* ---------------------------------------------------------------------- */
/* GET /api/escrituras/folio-actual                                        */
/* Para el contador de la esquina superior: cuántos folios quedan libres    */
/* en el volumen vigente antes de saltar al siguiente.                     */
/* ---------------------------------------------------------------------- */
router.get('/folio-actual', async (req, res) => {
  try {
    const data = await computeFolioActual();
    res.json({ ok: true, data });
  } catch (e) {
    console.error('ESCRITURAS FOLIO-ACTUAL ERROR:', e);
    res.status(500).json({ ok: false, mensaje: 'Error calculando el folio actual' });
  }
});

router.get('/folio/next', async (req, res) => {
  try {
    const volumen = String(req.query.volumen || '').trim();
    const len = Number(req.query.len || 1);
    if (!volumen) return res.json({ volumen: null, siguienteDesde: null });

    const slot = await siguienteSlot(volumen, len);
    return res.json({
      volumen: slot.volumen,
      siguienteDesde: slot.desde,
      recomendacion: slot.desde ? `${slot.volumen} · ${slot.desde} a ${slot.desde + Math.max(1, len) - 1}` : null
    });
  } catch (e) {
    res.status(500).json({ mensaje: 'Error obteniendo siguiente folio', detalle: e.message });
  }
});

// POST /escrituras/brincar-volumen
// Solo ADMIN. Cierra a propósito el volumen vigente (deja sin usar los
// folios que falten) y salta al siguiente — solo cuando ya casi no quedan
// folios utilizables, para no desperdiciar un volumen completo por error.
const LIMITE_FOLIOS_PARA_BRINCAR = 15;

router.post('/brincar-volumen', auth, async (req, res) => {
  try {
    const roles = getUserRolesFromReq(req);
    if (!roles.includes('ADMIN')) {
      return res.status(403).json({ mensaje: 'Solo un administrador puede brincar de volumen.' });
    }

    const { motivo } = req.body || {};
    if (!motivo || !String(motivo).trim()) {
      return res.status(400).json({ mensaje: 'Debes indicar el motivo del brinco de volumen.' });
    }

    const estado = await computeFolioActual();
    if (!estado.volumenActual) {
      return res.status(400).json({ mensaje: 'Todavía no hay ningún volumen en uso.' });
    }

    if (estado.foliosRestantes > LIMITE_FOLIOS_PARA_BRINCAR) {
      return res.status(400).json({
        mensaje: `Solo puedes brincar de volumen cuando quedan ${LIMITE_FOLIOS_PARA_BRINCAR} folios o menos (quedan ${estado.foliosRestantes}).`,
      });
    }

    const volumenNuevo = incVolumenTag(estado.volumenActual);
    if (!volumenNuevo) {
      return res.status(400).json({ mensaje: 'No se pudo calcular el siguiente volumen automáticamente.' });
    }

    const yaExiste = await VolumenSkip.findOne({ volumen: estado.volumenActual }).lean();
    if (yaExiste) {
      return res.status(409).json({ mensaje: 'Este volumen ya fue cerrado antes.' });
    }

    await VolumenSkip.create({
      volumen: estado.volumenActual,
      folioDesde: estado.siguienteFolio,
      folioHasta: MAX_FOLIO_USABLE,
      volumenNuevo,
      motivo: String(motivo).trim(),
      hechoPorId: req.user?.id != null ? Number(req.user.id) : null,
      hechoPorNombre: req.user?.nombre || '',
    });

    const nuevoEstado = await computeFolioActual();
    req.app.get('io')?.emit('escrituras:folio', nuevoEstado);

    res.json({ ok: true, data: nuevoEstado });
  } catch (e) {
    console.error('BRINCAR VOLUMEN ERROR:', e);
    res.status(500).json({ mensaje: 'Error al brincar de volumen', detalle: e.message });
  }
});

// POST /escrituras
router.post('/', auth, bloquearSiDeshabilitado, upload.single('documento'), async (req, res) => {
  let base = null;
  try {
    // 🔐 Candado: máximo 5 escrituras sin recibo por abogado
    const userName = getUserNameFromReq(req);
    const roles = getUserRolesFromReq(req);
    const isAdmin = roles.includes('ADMIN');

    // permiso especial del panel de administrador: sin límite de escrituras sin recibo
    const exento = userName && !isAdmin
      && (await Abogado.findById(req.user?.id).select('permisosEspeciales').lean())?.permisosEspeciales?.escriturasSinRecibo === true;

    if (userName && !isAdmin && !exento) {
      const pendientes = await countEscriturasSinReciboPorAbogado(userName);
      if (pendientes >= 5) {
        return res.status(403).json({
          mensaje:
            `No puedes tomar un nuevo número de escritura: ` +
            `ya tienes ${pendientes} escrituras sin recibo o justificante a tu nombre.`,
        });
      }
    }

    // 🔐 Candado: folios que el usuario 1008 marcó como no entregados
    if (!isAdmin) {
      const bloquean = await foliosNoEntregadosQueBloquean(req.user);
      if (bloquean.length) {
        return res.status(403).json({
          codigo: 'FOLIOS_NO_ENTREGADOS',
          mensaje:
            `No puedes tomar un nuevo número de escritura: faltan por devolver los folios de la(s) escritura(s) #${bloquean.join(', #')}. ` +
            `Entrega esos folios; cuando se confirme, se te habilitará de nuevo.`,
        });
      }
    }

    const { clienteId, clienteNumero, presupuestoId } = req.body || {};// ✅ clienteNumero opcional

    // 🔒 Clientes nuevos: sin datos completos no se entrega número
    const falta = await revisarDatos(clienteId, req.user, req.body.tipoTramite);
    if (falta) return res.status(403).json(falta);

    const now = new Date();

    base = {
      numeroControl: await nextNumeroControl(),
      tipoTramite: 'Por definir',
      cliente: '—',
      fecha: now,
      abogado: '—',
    };

    // =========================
    // 1) Datos desde Cliente (si viene clienteId)
    // =========================
    let clienteNumParaPresupuesto = null;

    if (clienteId && Cliente) {
      const cli = await Cliente.findById(clienteId).lean();
      if (cli) {
        // Ancla del expediente digital: id real del Cliente (no altera `cliente`, que se sigue mostrando como hoy).
        if (Number.isFinite(Number(cli._id))) base.clienteId = Number(cli._id);
        // ⚠️ IMPORTANTE:
        // Para presupuesto necesitas el número de cliente (idCliente).
        // Tu sistema hoy guarda en Escritura "cliente" como string.
        // Aquí lo mejor es guardar el número como string para que todo sea consistente.
        const num = Number(cli.idCliente || cli.idClienteNumero || cli.numeroCliente || cli.id);
        if (Number.isFinite(num)) {
          base.cliente = String(num); // ✅ queda "2679"
          clienteNumParaPresupuesto = num;
        } else {
          // fallback (si no hay número en el cliente)
          base.cliente = cli.nombre || base.cliente;
        }

        base.abogado = cli.abogado || base.abogado;
        base.tipoTramite =
          cli.motivo || cli.tipoTramite || cli.servicio || cli.accion || base.tipoTramite;
        base.fecha = cli.hora_llegada
  ? (parseYMDLocal(cli.hora_llegada) || parseFechaLoose(cli.hora_llegada) || new Date(cli.hora_llegada))
  : base.fecha;
      }
    }

    // =========================
    // 2) Si el frontend manda clienteNumero, úsalo (por si no hay Cliente model o no trae idCliente)
    // =========================
    if (!clienteNumParaPresupuesto && clienteNumero != null && clienteNumero !== '') {
      const num = Number(clienteNumero);
      if (Number.isFinite(num)) {
        base.cliente = String(num);
        clienteNumParaPresupuesto = num;
      }
    }



        // =========================
    // 2.5) Candado backend: trámites con montos requieren presupuesto
    // =========================
    const tipoFinal = String(base.tipoTramite || '').trim();
    const requierePresupuesto = isTramiteConMontos(tipoFinal);

    let presupuestoDoc = null;

    if (requierePresupuesto) {
      if (!presupuestoId) {
        return res.status(400).json({
          mensaje: 'Este trámite requiere seleccionar un presupuesto antes de tomar número de escritura.'
        });
      }

      presupuestoDoc = await Presupuesto.findById(presupuestoId).lean();
      if (!presupuestoDoc) {
        return res.status(400).json({
          mensaje: 'El presupuesto seleccionado no existe.'
        });
      }

    }

    // =========================
    // 2.6) Candado: Poder requiere el Word ya redactado + inspección IA.
    // Obligatorio subirlo; el PUNTAJE no bloquea (si la IA falla, p.ej. sin
    // API key configurada todavía, tampoco bloquea — solo queda sin
    // calificar, para no tumbar la toma de números mientras se configura).
    //
    // ⚠️ TEMPORAL (14/10/2026, a pedido del notario): PODER_DOC_OBLIGATORIO
    // en .env permite desactivar el bloqueo de "sube el Word" sin tocar el
    // resto del candado — si el abogado SÍ sube el archivo, igual se analiza
    // y se guarda normal. Para reactivar el bloqueo: PODER_DOC_OBLIGATORIO=true
    // (o quitar la variable) y reiniciar.
    // =========================
    const poderDocObligatorio = String(process.env.PODER_DOC_OBLIGATORIO ?? 'true').toLowerCase() !== 'false';
    if (esTramitePoder(tipoFinal) && poderDocObligatorio && !req.file) {
      return res.status(400).json({
        mensaje: 'Para tomar número de un Poder debes subir el documento de Word ya redactado.',
      });
    }

    if (esTramitePoder(tipoFinal) && req.file) {
      // Si el frontend ya mandó el resultado de la vista previa (caso
      // normal), lo reusamos en vez de llamar a la IA otra vez — es
      // informativo, no un dato que necesite re-verificarse, y así no se
      // duplica el tiempo de espera ni el costo por cada Poder.
      let resultadoIA = null;
      if (typeof req.body.poderInspeccionJSON === 'string' && req.body.poderInspeccionJSON.trim()) {
        try {
          const parsed = JSON.parse(req.body.poderInspeccionJSON);
          const porcentajeNum = Number(parsed.porcentaje);
          resultadoIA = {
            porcentaje: Number.isFinite(porcentajeNum) ? Math.max(0, Math.min(100, Math.round(porcentajeNum))) : null,
            resumen: String(parsed.resumen || '').trim(),
            sugerencias: Array.isArray(parsed.sugerencias)
              ? parsed.sugerencias.map(s => String(s || '').trim()).filter(Boolean)
              : [],
            comparacionDatos: Array.isArray(parsed.comparacionDatos)
              ? parsed.comparacionDatos.map(d => ({
                  persona: String(d?.persona || '').trim(),
                  campo: String(d?.campo || '').trim(),
                  esperado: String(d?.esperado || '').trim(),
                  coincide: Boolean(d?.coincide),
                  nota: String(d?.nota || '').trim(),
                })).filter(d => d.persona && d.campo)
              : [],
          };
        } catch { resultadoIA = null; }
      }

      if (!resultadoIA) {
        // Respaldo: no vino ya analizado (llamada directa a la API, o la
        // vista previa falló) — se calcula aquí.
        try {
          const buffer = fs.readFileSync(req.file.path);
          const contexto = await buildPoderContexto(clienteId, tipoFinal);
          resultadoIA = await inspeccionarPoder(buffer, contexto);
        } catch (e) {
          console.error('INSPECCION PODER (al crear) ERROR:', e.message);
          resultadoIA = { porcentaje: null, resumen: 'No se pudo completar la revisión automática.', sugerencias: [], comparacionDatos: [] };
        }
      }

      if (!fs.existsSync(PODERES_DIR)) fs.mkdirSync(PODERES_DIR, { recursive: true });
      const archivoGuardado = `Poder_${base.numeroControl}.docx`;
      fs.copyFileSync(req.file.path, path.join(PODERES_DIR, archivoGuardado));

      base.poderInspeccion = {
        ...resultadoIA,
        archivoNombre: req.file.originalname || archivoGuardado,
        archivoPath: archivoGuardado,
        fecha: new Date(),
      };
    }

    // =========================
    // 3) Folios (igual que ya tenías)
    // =========================
    const volumen = normVolumen(req.body.volumen);
    const folioDesde = normFolio(req.body.folioDesde);
    const folioHasta = normFolio(req.body.folioHasta);

    if (hasRange(volumen, folioDesde, folioHasta)) {
      if (invalidRange(folioDesde, folioHasta)) {
        return res.status(400).json({ mensaje: 'Rango de folio inválido' });
      }
      // 🔒 un rango no puede empezar y terminar en el mismo folio
      if (folioDesde === folioHasta) return res.status(400).json({ mensaje: 'Folios inválidos: "Folio desde" y "Folio hasta" no pueden ser el mismo número.' });
      const clash = await Escritura.findOne(overlapQuery(volumen, folioDesde, folioHasta));
      if (clash) return res.status(409).json({ mensaje: `Traslape de folio con #${clash.numeroControl}` });

      base.volumen = volumen;
      base.folioDesde = folioDesde;
      base.folioHasta = folioHasta;
    }

    // =========================
    // 4) Testamento (igual que ya tenías)
    // =========================
    const tipo = String(req.body.tipoTramite ?? base.tipoTramite ?? '').toLowerCase();
    if (tipo.includes('testamento')) {
      const inicioRaw =
        req.body.horaLecturaInicio ??
        req.body.horaLectura ??
        req.body.horaInicio ??
        req.body.hora_inicio ??
        null;

      const finRaw =
        req.body.horaLecturaFin ??
        req.body.horaFin ??
        req.body.hora_fin ??
        null;

      const inicio = (typeof inicioRaw === 'string') ? inicioRaw.trim() : inicioRaw;
      const fin    = (typeof finRaw === 'string') ? finRaw.trim() : finRaw;

      if (inicio && fin) {
        if (!validRangeHHMM(inicio, fin)) {
          return res.status(400).json({ mensaje: 'Rango de lectura inválido (HH:mm)' });
        }
        base.horaLecturaInicio = inicio;
        base.horaLecturaFin = fin;
      } else if (inicio && !fin) {
        base.horaLecturaInicio = inicio;
      }
    }

    // =========================
    // 5) Montos (si vienen del frontend, se respetan)
    // =========================
    const totalImpuestos   = numOrNull(req.body.totalImpuestos ?? req.body.total_impuestos);
    const valorAvaluo      = numOrNull(req.body.valorAvaluo ?? req.body.valor_avaluo);
    const totalGastosExtra = numOrNull(req.body.totalGastosExtra ?? req.body.total_gastos_extra);
    const totalHonorarios  = numOrNull(req.body.totalHonorarios ?? req.body.total_honorarios);

    const montosYaVienen =
      totalImpuestos !== undefined ||
      valorAvaluo !== undefined ||
      totalGastosExtra !== undefined ||
      totalHonorarios !== undefined;

    if (montosYaVienen) {
      if (totalImpuestos !== undefined) base.totalImpuestos = totalImpuestos;
      if (valorAvaluo !== undefined) base.valorAvaluo = valorAvaluo;
      if (totalGastosExtra !== undefined) base.totalGastosExtra = totalGastosExtra;
      if (totalHonorarios !== undefined) base.totalHonorarios = totalHonorarios;
    }

        // =========================
    // 6) ✅ AUTO-LLENADO DESDE EL PRESUPUESTO SELECCIONADO
    // =========================
    if (!montosYaVienen && presupuestoDoc) {
      const pres = presupuestoDoc;
      const cargos = pres.cargos || {};
      const honor = pres.honorariosCalc || {};

      const impuestosKeys = [
        'isr', 'isrAdquisicion',
        'traslacionDominio', 'traslacionDominio2', 'traslacionDominioRecargos',
        'ivaLocalComerc', 'actosJuridicos',
        'impuestoCedular', 'impuestoPredial',
      ];

      const gastosKeys = [
        'registroPublico', 'registroPubVtaHip', 'registroPubPoderes', 'registroPubOtros', 'registroPublicoRecargos',
        'solicPermiso', 'avisoPermiso', 'costoAvaluo', 'gastosGestiones',
        'tramiteForaneo', 'otrosConceptos',
        'certificados1', 'certificados2', 'certificados3',
      ];

      base.valorAvaluo = numOrNull(
        pres.valorAvaluo ??
        pres.valor_avaluo ??
        pres.avaluo ??
        pres.valorOperacion ??
        0
      );

      base.totalHonorarios = numOrNull(
        pres.totalHonorarios ??
        pres.total_honorarios ??
        honor.totalHonorarios ??
        honor.total_honorarios ??
        0
      );

      base.totalImpuestos = numOrNull(
        pres.totalImpuestos ??
        pres.total_impuestos ??
        sumKeys(cargos, impuestosKeys)
      );

      base.totalGastosExtra = numOrNull(
        pres.totalGastosExtra ??
        pres.total_gastos_extra ??
        sumKeys(cargos, gastosKeys)
      );

      // opcional: guardar referencia al presupuesto
      base.presupuestoId = pres._id;
    }


    console.log('POST req.body.fecha:', req.body.fecha);

console.log('POST base.fecha final:', base.fecha);


let presupuestoBloqueado = null;

if (base.presupuestoId) {
  presupuestoBloqueado = await Presupuesto.findOneAndUpdate(
    {
      _id: base.presupuestoId,
      usadoEnEscritura: false,
    },
    {
      $set: {
        usadoEnEscritura: true,
        fechaUsoEscritura: new Date(),
      },
    },
    { new: true }
  );

  if (!presupuestoBloqueado) {
    return res.status(400).json({
      mensaje: 'Este presupuesto ya fue utilizado en otra escritura',
    });
  }
}


    // Crear
const created = await Escritura.create(base);

if (base.presupuestoId) {
  await Presupuesto.findByIdAndUpdate(base.presupuestoId, {
    $set: {
      escrituraId: created._id,
    },
  });
}

await pldService.processEscritura(created._id, getUserNameFromReq(req));
await evaluarRiesgo();

// Tiempo real: cualquier pantalla de Escrituras abierta actualiza su
// contador de folios al instante (mismo patrón que Protocolito).
req.app.get('io')?.emit('escrituras:folio', await computeFolioActual());

await registrar(req, {
  accion: 'CREAR_ESCRITURA',
      clienteId: created.clienteId,
  entidad: 'Escritura',
  entidadId: created.numeroControl,
  detalle: `Escritura #${created.numeroControl} — ${created.tipoTramite || '—'} — ${created.cliente || '—'}`,
});

res.status(201).json(created);

  } catch (e) {
  if (base?.presupuestoId) {
    await Presupuesto.findByIdAndUpdate(base.presupuestoId, {
      $set: {
        usadoEnEscritura: false,
        escrituraId: null,
        fechaUsoEscritura: null,
      },
    }).catch(() => {});
  }

  if (e?.code === 11000) {
    return res.status(409).json({ mensaje: 'El número de control ya existe' });
  }

  res.status(500).json({ mensaje: 'Error creando escritura', detalle: e.message });
}  finally {
    // El .docx del Poder ya quedó copiado a PODERES_DIR si hacía falta —
    // el temporal de multer no debe quedarse huérfano en ningún caso
    // (éxito, error, o cualquiera de los `return` de validación de arriba).
    if (req.file?.path) { try { fs.unlinkSync(req.file.path); } catch {} }
  }
});

// GET /escrituras/:id/poder-documento — descarga el .docx que se subió y
// quedó guardado al tomar el número (siempre el mismo archivo validado,
// no se regenera).
router.get('/:id/poder-documento', async (req, res) => {
  try {
    const esc = await Escritura.findById(req.params.id).select('numeroControl poderInspeccion').lean();
    if (!esc) return res.status(404).json({ mensaje: 'Escritura no encontrada' });

    const archivoPath = esc.poderInspeccion?.archivoPath;
    if (!archivoPath) {
      return res.status(404).json({ mensaje: 'Esta escritura no tiene un documento de poder adjunto.' });
    }

    const abs = path.join(PODERES_DIR, archivoPath);
    if (!fs.existsSync(abs)) {
      return res.status(404).json({ mensaje: 'El archivo ya no está disponible en el servidor.' });
    }

    const nombreDescarga = esc.poderInspeccion?.archivoNombre || archivoPath;
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(nombreDescarga)}"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    fs.createReadStream(abs).pipe(res);
  } catch (e) {
    console.error('DESCARGAR PODER ERROR:', e);
    res.status(500).json({ mensaje: 'Error al descargar el documento', detalle: e.message });
  }
});

// ✅ NUEVO: todos los presupuestos (para selector global)
// 🔒 Candado: cada quien solo ve (y puede elegir) los presupuestos que ELLA
// MISMA creó (por "responsable", que se guarda desde el usuario autenticado
// al crear el presupuesto) — evita que se agarre el presupuesto de un
// compañero para pegarlo a su propia escritura. ADMIN ve y elige de todos.
router.get('/presupuestos', auth, async (req, res) => {
  try {
    const roles = getUserRolesFromReq(req);
    const isAdmin = roles.includes('ADMIN');
    const nombreUsuario = getUserNameFromReq(req);

    const filtro = { usadoEnEscritura: false };
    if (!isAdmin) {
      // Si por algún motivo no hay nombre en el token, que no vea nada
      // (mejor "vacío" que "todos" por accidente).
      filtro.responsable = nombreUsuario || ' __sin_usuario__';
    }

    if (!isAdmin) {
      // Equipo (abogado jefe + asistentes): ven los presupuestos de todo el equipo.
      const eq = await equipoDe(req.user?.id);
      if (eq.nombres.length) filtro.responsable = { $in: eq.nombres };
    }
    const presup = await Presupuesto.find(filtro)
      .sort({ fecha: -1 })
      .lean();

    const nums = [...new Set(presup.map(p => p.cliente).filter(v => v != null))];

    // ✅ Cliente usa _id (Number)
    const clientes = await Cliente.find(
      { _id: { $in: nums } },
      { _id: 1, nombre: 1 }
    ).lean();

    const map = new Map(clientes.map(c => [String(c._id), c.nombre]));

    const out = presup.map(p => ({
      ...p,
      clienteNombre: map.get(String(p.cliente)) || '—',
    }));

    res.json(out);
  } catch (e) {
    res.status(500).json({ mensaje: 'Error cargando presupuestos' });
  }
});

// 🔒 Mismo candado que GET /presupuestos: aunque hoy el frontend no llama
// esta ruta, sigue viva — sin este filtro sería una puerta directa para
// esquivar el candado de "solo tus propios presupuestos".
router.get('/presupuestos/cliente/:clienteNumero', auth, async (req, res) => {
  try {
    const raw = req.params.clienteNumero;
    const clienteNumero = Number(raw);

    if (!Number.isFinite(clienteNumero)) {
      return res.status(400).json({ mensaje: 'clienteNumero inválido' });
    }

    const roles = getUserRolesFromReq(req);
    const isAdmin = roles.includes('ADMIN');
    const nombreUsuario = getUserNameFromReq(req);

    const filtro = { cliente: clienteNumero };
    if (!isAdmin) {
      filtro.responsable = nombreUsuario || ' __sin_usuario__';
    }

    if (!isAdmin) {
      const eq = await equipoDe(req.user?.id);
      if (eq.nombres.length) filtro.responsable = { $in: eq.nombres };
    }
    const list = await Presupuesto
      .find(filtro)
      .sort({ createdAt: -1 })
      .lean();

    console.log('Presupuestos cliente', clienteNumero);
    list.forEach(p => {
      console.log({
        _id: p._id,
        avaluo: p.avaluo,
        valorOperacion: p.valorOperacion,
        cargos: p.cargos,
        honorariosCalc: p.honorariosCalc,
      });
    });

    const rows = list.map(mapPresupuestoToRow);
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ mensaje: 'Error listando presupuestos', detalle: e.message });
  }
});




// GET /escrituras/:id
router.get('/:id', async (req, res) => {
  try {
    const it = await Escritura.findById(req.params.id).lean();
    if (!it) return res.status(404).json({ mensaje: 'No encontrado' });
    res.json(it);
  } catch (e) {
    res.status(500).json({ mensaje: 'Error obteniendo escritura', detalle: e.message });
  }
});

// PUT /escrituras/:id
router.put('/:id', auth, bloquearSiDeshabilitado, async (req, res) => {
  try {
    const MAX_FOLIOS_POR_VOLUMEN = 300;

    const MIN_FOLIO_USABLE = 3;
const MAX_FOLIO_USABLE = 298;

    // --- helpers locales ---
    const normVol = (v) => {
      if (v === undefined) return undefined;  // no tocar
      if (v === null) return null;            // limpiar
      const s = String(v).trim();
      return s ? s : null;
    };
    const normFol = (n) => {
      if (n === undefined) return undefined;  // no tocar
      if (n === null || n === '') return null;
      const x = Number(n);
      return Number.isFinite(x) && x > 0 ? x : null;
    };
    const invalidRange = (d, h) =>
  !(Number.isFinite(d) && Number.isFinite(h) && d >= MIN_FOLIO_USABLE && h <= MAX_FOLIO_USABLE && d <= h);

    const toRange = (d, h) => (d && !h ? { d, h: d } : (!d && h ? { d: h, h } : { d, h }));

    const rangoDeDoc = (doc) => {
      const d = Number(doc.folioDesde ?? doc.folio_inicio ?? doc.folioStart ?? doc.folio ?? 0);
      const h = Number(doc.folioHasta ?? doc.folio_fin ?? doc.folioEnd ?? doc.folio ?? 0);
      if (!Number.isFinite(d) || !Number.isFinite(h) || d <= 0 || h <= 0) return null;
      return { d, h };
    };
    const traslapa = (a, b) => a && b && a.d <= b.h && b.d <= a.h;

    const incVolumenTag = (vol) => {
      const s = String(vol ?? '').trim();
      if (!s) return null;
      const m = s.match(/^(.*?)(\d+)\s*$/);
      if (m) return `${m[1]}${Number(m[2]) + 1}`;
      if (/^\d+$/.test(s)) return String(Number(s) + 1);
      return null; // etiqueta sin número
    };

    async function docsDeVol(vol, excludeId) {
      const filter = { volumen: vol };
      if (excludeId) filter._id = { $ne: excludeId };
      return Escritura.find(filter, {
        folioDesde: 1, folioHasta: 1, folio: 1, folio_inicio: 1, folio_fin: 1
      }).lean();
    }
    async function maxFolioUsado(vol, excludeId) {
      const docs = await docsDeVol(vol, excludeId);
      let max = 0;
      for (const d of docs) {
  const r = rangoDeDoc(d);
  if (r && r.h >= MIN_FOLIO_USABLE && r.h <= MAX_FOLIO_USABLE) {
    max = Math.max(max, r.h);
  }
}

      return max;
    }
    async function hayTraslape(vol, rango, excludeId) {
      if (!vol || !rango) return false;
      const docs = await docsDeVol(vol, excludeId);
      for (const d of docs) {
        const r = rangoDeDoc(d);
        if (traslapa(rango, r)) return true;
      }
      return false;
    }
    async function siguienteSlot(vol, len, excludeId) {
  len = Math.max(1, Number(len) || 1);
  if (!vol) return { vol: null, d: null };

  const max = await maxFolioUsado(vol, excludeId);
  let cand = Math.max(MIN_FOLIO_USABLE, max + 1);

  if (cand + len - 1 <= MAX_FOLIO_USABLE) return { vol, d: cand };

  const next = incVolumenTag(vol);
  if (!next) return { vol, d: cand };
  return { vol: next, d: MIN_FOLIO_USABLE };
}

    async function ajustarRangoAuto({ vol, d, h, excludeId }) {
      if (!vol || !Number.isFinite(d) || !Number.isFinite(h)) return { vol, d, h };
      const len = Math.max(1, h - d + 1);
      const slot = await siguienteSlot(vol, len, excludeId);
      if (!slot.vol || !slot.d) return { vol, d, h };
      let v = slot.vol;
      let desde = slot.d;
      let hasta = desde + len - 1;
      if (hasta > MAX_FOLIO_USABLE) {
  const next = incVolumenTag(v);
  if (next) { v = next; desde = MIN_FOLIO_USABLE; hasta = desde + len - 1; }
}

      return { vol: v, d: desde, h: hasta };
    }

    // Normalizadores de campos básicos
    const trimOrNull = (v) => {
      if (v === undefined) return undefined; // no tocar
      if (v === null) return null;           // limpiar explícito
      if (typeof v === 'string') {
        const t = v.trim();
        return t.length ? t : null;          // "" -> null
      }
      return v;
    };
    const toDateOrNull = (v) => {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  return parseYMDLocal(v) || parseFechaLoose(v) || null;
};

    // --- datos de entrada ---
    const body = req.body || {};
    const base = pick(body, [
  'numeroControl',
  'tipoTramite',
  'cliente',
  'fecha',
  'abogado',
  'observaciones',
  'presupuestoId',

  // ✅ nuevos del modal estatus
  'documentos',
  'comentariosEstatus',
  'documentacionFaltante',
  'fechaEnvioNTD',
  'formasPagoOperacion',
  'canalAtencion',
]);


    // normalizar strings / fecha
    base.tipoTramite   = trimOrNull(base.tipoTramite);
    base.cliente       = trimOrNull(base.cliente);
    base.abogado       = trimOrNull(base.abogado);
    base.observaciones = base.observaciones === undefined ? undefined : String(base.observaciones || '').trim();
    base.fecha         = toDateOrNull(base.fecha);

    // ✅ Normalizar campos del modal Estatus
const touchedEstatus =
  ('documentos' in body) ||
  ('comentariosEstatus' in body) ||
  ('documentacionFaltante' in body) ||
  ('fechaEnvioNTD' in body) ||
  ('formasPagoOperacion' in body) ||
  ('canalAtencion' in body);

const normText = (v) => {
  if (v === undefined) return undefined;
  if (v === null) return '';
  return String(v).trim();
};

// documentos debe ser objeto
let docsObj = undefined;
if ('documentos' in body) {
  docsObj = (body.documentos && typeof body.documentos === 'object' && !Array.isArray(body.documentos))
    ? body.documentos
    : {};
}

if ('comentariosEstatus' in body) base.comentariosEstatus = normText(body.comentariosEstatus);
if ('documentacionFaltante' in body) base.documentacionFaltante = normText(body.documentacionFaltante);
if ('fechaEnvioNTD' in body) base.fechaEnvioNTD = toDateOrNull(body.fechaEnvioNTD);
if ('documentos' in body) base.documentos = docsObj;
if ('formasPagoOperacion' in body) {
  base.formasPagoOperacion = [...new Set([].concat(body.formasPagoOperacion || []))].filter((x) => FORMAS_PAGO[x]);
}
if ('canalAtencion' in body) base.canalAtencion = CANALES[body.canalAtencion] ? body.canalAtencion : '';


    // obtener actual
    const current = await Escritura.findById(req.params.id);
    if (!current) return res.status(404).json({ mensaje: 'No encontrado' });

    // fusionar para validar obligatorios con el valor final
    const merged = {
      numeroControl : base.numeroControl ?? current.numeroControl,
      tipoTramite   : base.tipoTramite   ?? current.tipoTramite,
      cliente       : base.cliente       ?? current.cliente,
      fecha         : base.fecha         ?? current.fecha,
      abogado       : base.abogado       ?? current.abogado,
    };

    // === Candado backend: si el trámite final requiere presupuesto, debe existir ===
const tipoFinalEdit = String(merged.tipoTramite || '').trim();
const requierePresupuestoEdit = isTramiteConMontos(tipoFinalEdit);

// presupuestoId final = lo que mandan en body o lo que ya tenía
const presupuestoIdBody =
  body.presupuestoId === undefined
    ? undefined
    : (body.presupuestoId === null || body.presupuestoId === '' ? null : body.presupuestoId);

const presupuestoIdFinal =
  presupuestoIdBody !== undefined
    ? presupuestoIdBody
    : (current.presupuestoId ?? null);

let presupuestoDocEdit = null;

if (requierePresupuestoEdit) {
  if (!presupuestoIdFinal) {
    return res.status(400).json({
      mensaje: 'Este trámite requiere presupuesto seleccionado.'
    });
  }

  presupuestoDocEdit = await Presupuesto.findById(presupuestoIdFinal).lean();
  if (!presupuestoDocEdit) {
    return res.status(400).json({
      mensaje: 'El presupuesto seleccionado no existe.'
    });
  }

  const clienteFinalNum = Number(merged.cliente);
  if (
    Number.isFinite(clienteFinalNum) &&
    Number(presupuestoDocEdit.cliente) !== clienteFinalNum
  ) {
    return res.status(400).json({
      mensaje: 'El presupuesto seleccionado no corresponde al cliente de esta escritura.'
    });
  }
}

    if (!merged.numeroControl || !merged.tipoTramite || !merged.cliente || !merged.fecha || !merged.abogado) {
      return res.status(400).json({ mensaje: 'Todos los campos son obligatorios' });
    }

    // validar duplicado de numeroControl si cambió
    if (Number(merged.numeroControl) !== Number(current.numeroControl)) {
      const exists = await Escritura.findOne({ numeroControl: merged.numeroControl }).lean();
      if (exists) return res.status(409).json({ mensaje: 'El número de control ya existe' });
    }

    // === Volumen/Folios ===
    let volumen = normVol(body.volumen);
    let folioDesde = normFol(body.folioDesde);
    let folioHasta = normFol(body.folioHasta);

    const out = { ...base }; // lo que enviaremos a $set

    // Si el frontend no mandó ninguno de estos campos, no tocar los folios existentes.
    const folioKeysPresent = 'volumen' in body || 'folioDesde' in body || 'folioHasta' in body;

    if (!folioKeysPresent) {
      // no-op: los folios actuales se conservan sin modificación
    } else if (volumen === null && folioDesde === null && folioHasta === null) {
      out.volumen = null;
      out.folioDesde = null;
      out.folioHasta = null;
    } else {
      let effVol   = (volumen !== undefined)    ? volumen    : current.volumen;
      let effDesde = (folioDesde !== undefined) ? folioDesde : current.folioDesde;
      let effHasta = (folioHasta !== undefined) ? folioHasta : current.folioHasta;

      if ((effDesde && !effHasta) || (!effDesde && effHasta)) {
        const r = toRange(effDesde, effHasta);
        effDesde = r.d; effHasta = r.h;
      }

      if (effVol && effDesde && effHasta) {
        if (invalidRange(effDesde, effHasta)) {
          return res.status(400).json({ mensaje: 'Rango de folio inválido' });
        }
        // 🔒 mismo folio en ambos: solo se rechaza si se está cambiando (hay registros antiguos así)
        if (effDesde === effHasta && (effDesde !== current.folioDesde || effHasta !== current.folioHasta)) {
          return res.status(400).json({ mensaje: 'Folios inválidos: "Folio desde" y "Folio hasta" no pueden ser el mismo número.' });
        }
        // No se auto-reubica: el usuario eligió explícitamente este rango.
        // Solo se rechaza si hay traslape real con otra escritura.
        const choque = await hayTraslape(effVol, { d: effDesde, h: effHasta }, current._id);
        if (choque) {
          return res.status(409).json({ mensaje: `Traslape de folio en Volumen ${effVol} (${effDesde}-${effHasta}).` });
        }

        out.volumen = effVol;
        out.folioDesde = effDesde;
        out.folioHasta = effHasta;
      } // si enviaron solo parte, no tocamos hasta que sea consistente
    }
    // === FIN Volumen/Folios ===

    // === Horas Testamento ===
    const isTestamento = /testamento/i.test((merged.tipoTramite || '').toString());
    if (isTestamento) {
      // considerar todos los alias que puede enviar el frontend
      const inicioRaw =
        body.horaLecturaInicio ??
        body.horaLectura ??     // compat viejo
        body.horaInicio ??      // alias camel
        body.hora_inicio ??     // alias snake
        null;

      const finRaw =
        body.horaLecturaFin ??
        body.horaFin ??         // alias camel
        body.hora_fin ??        // alias snake
        null;

      // tocar horas sólo si llegó al menos uno de los campos
      const touchedHours =
        ('horaLecturaInicio' in body) || ('horaLecturaFin' in body) || ('horaLectura' in body) ||
        ('horaInicio' in body) || ('horaFin' in body) || ('hora_inicio' in body) || ('hora_fin' in body);

      if (touchedHours) {
        let ini = (typeof inicioRaw === 'string') ? inicioRaw.trim() : inicioRaw;
        let fin = (typeof finRaw === 'string') ? finRaw.trim() : finRaw;

        if (ini === '') ini = null;
        if (fin === '') fin = null;

        if (ini && fin) {
          const okHHMM = (s) => /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(s));
          const toMin = (s) => { const [h, m] = String(s).split(':'); return (+h) * 60 + (+m); };
          if (!okHHMM(ini) || !okHHMM(fin) || !(toMin(ini) < toMin(fin))) {
            return res.status(400).json({ mensaje: 'Rango de lectura inválido (HH:mm)' });
          }
        }

        // asignar (permitimos inicio solo, o ambos)
        out.horaLecturaInicio = ini ?? null;
        out.horaLecturaFin    = fin ?? null;
      }
    } else {
      // si dejó de ser testamento y llegaron campos de hora, limpiarlos
      if (('horaLecturaInicio' in body) || ('horaLecturaFin' in body) || ('horaLectura' in body) ||
          ('horaInicio' in body) || ('horaFin' in body) || ('hora_inicio' in body) || ('hora_fin' in body)) {
        out.horaLecturaInicio = null;
        out.horaLecturaFin = null;
      }
    }
    // === FIN Horas Testamento ===

    const montoKeys = [
  'totalImpuestos','total_impuestos',
  'valorAvaluo','valor_avaluo',
  'totalGastosExtra','total_gastos_extra',
  'totalHonorarios','total_honorarios'
];

// ¿viene alguna llave?
const touchedMontos = montoKeys.some(k => Object.prototype.hasOwnProperty.call(body, k));

// ¿viene algún valor “real” (no vacío)?
const hasMontoValue = montoKeys.some(k => {
  const v = body[k];
  return v !== undefined && v !== null && v !== '';
});

if (touchedMontos && hasMontoValue) {
  const mTotalImpuestos  = numOrNull(body.totalImpuestos  ?? body.total_impuestos);
  const mValorAvaluo     = numOrNull(body.valorAvaluo     ?? body.valor_avaluo);
  const mGastosExtra     = numOrNull(body.totalGastosExtra ?? body.total_gastos_extra);
  const mHonorarios      = numOrNull(body.totalHonorarios  ?? body.total_honorarios);

  out.totalImpuestos   = mTotalImpuestos;
  out.valorAvaluo      = mValorAvaluo;
  out.totalGastosExtra = mGastosExtra;
  out.totalHonorarios  = mHonorarios;
}

// Si touchedMontos pero NO hay valores, ignoramos para que NO se borren.

console.log('PUT body.fecha:', body.fecha);
console.log('PUT base.fecha:', base.fecha);
console.log('PUT merged.fecha:', merged.fecha);
    const antes = await Escritura.findById(req.params.id).lean();
    // aplicar cambios: construir $set final con merged + out
    await Escritura.updateOne(
      { _id: req.params.id },
      {
        $set: {
          numeroControl: merged.numeroControl,
          tipoTramite  : merged.tipoTramite,
          cliente      : merged.cliente,
          fecha        : merged.fecha,
          abogado      : merged.abogado,
          ...(out.observaciones !== undefined ? { observaciones: out.observaciones } : {}),
          ...(presupuestoIdBody !== undefined ? { presupuestoId: presupuestoIdBody } : {}),
          ...(out.volumen     !== undefined ? { volumen: out.volumen } : {}),
          ...(out.folioDesde  !== undefined ? { folioDesde: out.folioDesde } : {}),
          ...(out.folioHasta  !== undefined ? { folioHasta: out.folioHasta } : {}),
          ...(out.horaLecturaInicio !== undefined ? { horaLecturaInicio: out.horaLecturaInicio } : {}),
          ...(out.horaLecturaFin    !== undefined ? { horaLecturaFin: out.horaLecturaFin } : {}),
          ...(out.totalImpuestos   !== undefined ? { totalImpuestos: out.totalImpuestos } : {}),
          ...(out.valorAvaluo      !== undefined ? { valorAvaluo: out.valorAvaluo } : {}),
          ...(out.totalGastosExtra !== undefined ? { totalGastosExtra: out.totalGastosExtra } : {}),
          ...(out.totalHonorarios  !== undefined ? { totalHonorarios: out.totalHonorarios } : {}),

           // ✅✅ NUEVO: guardar estatus/documentación
      ...(base.documentos !== undefined ? { documentos: base.documentos } : {}),
      ...(base.comentariosEstatus !== undefined ? { comentariosEstatus: base.comentariosEstatus } : {}),
      ...(base.documentacionFaltante !== undefined ? { documentacionFaltante: base.documentacionFaltante } : {}),
      ...(base.fechaEnvioNTD !== undefined ? { fechaEnvioNTD: base.fechaEnvioNTD } : {}),
      ...(base.formasPagoOperacion !== undefined ? { formasPagoOperacion: base.formasPagoOperacion } : {}),
      ...(base.canalAtencion !== undefined ? { canalAtencion: base.canalAtencion } : {}),
        }
      }
    );

    const updated = await Escritura.findById(req.params.id).lean();
    await pldService.processEscritura(updated._id, getUserNameFromReq(req));
    await evaluarRiesgo();

    await registrar(req, {
      accion: 'EDITAR_ESCRITURA',
      clienteId: updated.clienteId,
      entidad: 'Escritura',
      entidadId: updated.numeroControl,
      detalle: `Escritura #${updated.numeroControl} editada — ${updated.tipoTramite || '—'} — ${updated.cliente || '—'}. ${diffTramite(antes, updated) || 'Sin cambios en los datos'}`,
    });

    return res.json(updated);
  } catch (e) {
    return res.status(500).json({ mensaje: 'Error actualizando escritura', detalle: e.message });
  }
});

// PATCH /escrituras/:id/presupuesto
// Solo ADMIN. Cambia el presupuesto vinculado a una escritura YA CREADA.
// A propósito no exige que el presupuesto sea del mismo cliente que la
// escritura — el nombre con el que se hizo el presupuesto muchas veces no
// es el mismo con el que termina el trámite (decisión ya tomada para todo
// el sistema, no solo al crear). Libera el presupuesto anterior (si había)
// y bloquea el nuevo contra doble uso, igual que se hace al crear.
router.patch('/:id/presupuesto', auth, async (req, res) => {
  try {
    const roles = getUserRolesFromReq(req);
    if (!roles.includes('ADMIN')) {
      return res.status(403).json({ mensaje: 'Solo un administrador puede cambiar el presupuesto de una escritura.' });
    }

    const { presupuestoId, motivo } = req.body || {};
    if (!presupuestoId) {
      return res.status(400).json({ mensaje: 'Selecciona un presupuesto.' });
    }
    if (!motivo || !String(motivo).trim()) {
      return res.status(400).json({ mensaje: 'Indica el motivo del cambio.' });
    }

    const escritura = await Escritura.findById(req.params.id);
    if (!escritura) return res.status(404).json({ mensaje: 'Escritura no encontrada' });

    const nuevoPresupuesto = await Presupuesto.findById(presupuestoId).lean();
    if (!nuevoPresupuesto) {
      return res.status(400).json({ mensaje: 'El presupuesto seleccionado no existe.' });
    }

    const presupuestoIdActual = escritura.presupuestoId ? String(escritura.presupuestoId) : null;
    const esElMismo = presupuestoIdActual === String(presupuestoId);

    if (!esElMismo) {
      // el nuevo presupuesto no debe estar tomado por OTRA escritura
      if (nuevoPresupuesto.usadoEnEscritura && String(nuevoPresupuesto.escrituraId || '') !== String(escritura._id)) {
        return res.status(400).json({ mensaje: 'Ese presupuesto ya está usado en otra escritura.' });
      }

      // libera el anterior (si había uno distinto)
      if (presupuestoIdActual) {
        await Presupuesto.updateOne(
          { _id: presupuestoIdActual },
          { $set: { usadoEnEscritura: false, escrituraId: null, fechaUsoEscritura: null } }
        );
      }

      // bloquea el nuevo contra doble uso
      await Presupuesto.updateOne(
        { _id: presupuestoId },
        { $set: { usadoEnEscritura: true, escrituraId: escritura._id, fechaUsoEscritura: new Date() } }
      );
    }

    // recalcula montos desde el nuevo presupuesto (mismas llaves que al crear)
    const cargos = nuevoPresupuesto.cargos || {};
    const honor = nuevoPresupuesto.honorariosCalc || {};
    const impuestosKeys = [
      'isr', 'isrAdquisicion',
      'traslacionDominio', 'traslacionDominio2', 'traslacionDominioRecargos',
      'ivaLocalComerc', 'actosJuridicos',
      'impuestoCedular', 'impuestoPredial',
    ];
    const gastosKeys = [
      'registroPublico', 'registroPubVtaHip', 'registroPubPoderes', 'registroPubOtros', 'registroPublicoRecargos',
      'solicPermiso', 'avisoPermiso', 'costoAvaluo', 'gastosGestiones',
      'tramiteForaneo', 'otrosConceptos',
      'certificados1', 'certificados2', 'certificados3',
    ];

    const nuevoValorAvaluo = numOrNull(
      nuevoPresupuesto.valorAvaluo ?? nuevoPresupuesto.valor_avaluo ?? nuevoPresupuesto.avaluo ?? nuevoPresupuesto.valorOperacion ?? 0
    );
    const nuevoTotalHonorarios = numOrNull(
      nuevoPresupuesto.totalHonorarios ?? nuevoPresupuesto.total_honorarios ?? honor.totalHonorarios ?? honor.total_honorarios ?? 0
    );
    const nuevoTotalImpuestos = numOrNull(sumKeys(cargos, impuestosKeys));
    const nuevoTotalGastosExtra = numOrNull(sumKeys(cargos, gastosKeys));

    // nota de auditoría — reusa el mismo campo de "Notas" que ya ves en el modal
    let comentarios = [];
    try {
      const parsed = JSON.parse(escritura.comentariosEstatus || '[]');
      if (Array.isArray(parsed)) comentarios = parsed;
    } catch { /* comentariosEstatus viejo en texto plano, se ignora aquí */ }

    comentarios.unshift({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      text: `Presupuesto cambiado${presupuestoIdActual ? ` (antes #${presupuestoIdActual.slice(-6).toUpperCase()})` : ''} → #${String(presupuestoId).slice(-6).toUpperCase()}. Motivo: ${motivo.trim()}`,
      createdAt: new Date().toISOString(),
      by: req.user?.nombre || 'Administrador',
    });

    await Escritura.updateOne(
      { _id: escritura._id },
      {
        $set: {
          presupuestoId,
          totalImpuestos: nuevoTotalImpuestos,
          valorAvaluo: nuevoValorAvaluo,
          totalGastosExtra: nuevoTotalGastosExtra,
          totalHonorarios: nuevoTotalHonorarios,
          comentariosEstatus: JSON.stringify(comentarios),
        },
      }
    );

    const updated = await Escritura.findById(escritura._id).lean();
    await registrar(req, {
      accion: 'CAMBIAR_PRESUPUESTO_ESCRITURA', entidad: 'Escritura', entidadId: updated.numeroControl, clienteId: updated.clienteId,
      detalle: `Se cambió el presupuesto ligado a la Escritura #${updated.numeroControl}`,
    });
    res.json({ ok: true, data: updated });
  } catch (e) {
    console.error('CAMBIAR PRESUPUESTO DE ESCRITURA ERROR:', e);
    res.status(500).json({ mensaje: 'Error al cambiar el presupuesto', detalle: e.message });
  }
});

// DELETE /escrituras/:id
router.delete('/:id', auth, bloquearSiDeshabilitado, async (req, res) => {
  try {
    const it = await Escritura.findById(req.params.id);
    if (!it) return res.status(404).json({ mensaje: 'No encontrado' });
    // con aviso generado o presentado, la operación debe poder reconstruirse (art. 18, fr. IV)
    const conAviso = await require('../models/AvisoPLD').exists({
      escrituraId: it._id,
      $or: [{ estado: 'PRESENTADO' }, { acusePdfPath: { $exists: true } }, { 'versionesXML.0': { $exists: true } }],
    });
    if (conAviso) {
      return res.status(409).json({ mensaje: 'No se puede eliminar: la escritura tiene un aviso PLD generado o presentado. Si los folios quedaron inutilizados, márquelos como cancelados.' });
    }
    await Escritura.deleteOne({ _id: req.params.id });
    await pldService.cancelByEscritura(it._id, getUserNameFromReq(req));

    await registrar(req, {
      accion: 'ELIMINAR_ESCRITURA',
      clienteId: it.clienteId,
      entidad: 'Escritura',
      entidadId: it.numeroControl,
      detalle: `Escritura #${it.numeroControl} eliminada — ${it.tipoTramite || '—'} — ${it.cliente || '—'}`,
    });

    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ mensaje: 'Error eliminando escritura', detalle: e.message });
  }
});

router.get('/:id/entrega-info', async (req, res) => {
  try {
    const it = await Escritura.findById(req.params.id).lean();
    if (!it) return res.status(404).json({ mensaje: 'No encontrado' });

    let telefono = '—';
    let clienteNombre = it.cliente || '—';

    if (Cliente) {
      const raw = String(it.cliente || '').trim();

      // si viene "2001" (numérico), buscar por _id
      if (/^\d+$/.test(raw)) {
        const c = await Cliente.findById(Number(raw)).lean();
        if (c) {
          clienteNombre = c.nombre || clienteNombre;
          telefono = c.numero_telefono || '—';
        }
      } else {
        // si viene nombre, buscar por nombre
        const c = await Cliente.findOne({ nombre: raw }).collation({ locale: 'es', strength: 2 }).lean();
        if (c) {
          clienteNombre = c.nombre || clienteNombre;
          telefono = c.numero_telefono || '—';
        }
      }
    }

    res.json({ telefono, clienteNombre });
  } catch (e) {
    res.status(500).json({ mensaje: 'Error obteniendo info de entrega', detalle: e.message });
  }
});


// POST /escrituras/:id/entregar
router.post('/:id/entregar', auth, bloquearSiDeshabilitado, async (req, res) => {
  try {
    const { telefono, notas } = req.body || {};
    const it = await Escritura.findById(req.params.id);
    if (!it) return res.status(404).json({ mensaje: 'No encontrado' });

    await Escritura.updateOne(
      { _id: it._id },
      {
        $set: {
          estatus_entrega: 'Entregado',
          observaciones: notas ? `${it.observaciones || ''}\n[ENTREGA] ${new Date().toISOString()}: ${notas}`.trim() : it.observaciones
        }
      }
    );
    await registrar(req, {
      accion: 'ENTREGAR_ESCRITURA', entidad: 'Escritura', entidadId: it.numeroControl, clienteId: it.clienteId,
      detalle: `Escritura #${it.numeroControl} marcada como entregada`,
    });
    res.json({ ok: true, mensaje: 'Marcado como entregado' });
  } catch (e) {
    res.status(500).json({ mensaje: 'Error marcando como entregado', detalle: e.message });
  }
});

// POST /escrituras/:id/justificante
router.post('/:id/justificante', auth, bloquearSiDeshabilitado, async (req, res) => {
  try {
    const { motivo } = req.body || {};
    if (!motivo || !motivo.trim()) return res.status(400).json({ mensaje: 'Motivo requerido' });

    const userName =
      req.user?.nombre || req.user?.name || req.user?.fullName || req.user?.username || 'sistema';

    const it = await Escritura.findById(req.params.id);
    if (!it) return res.status(404).json({ mensaje: 'No encontrado' });

    await Escritura.updateOne(
      { _id: it._id },
      {
        $set: {
          estatus_recibo: 'JUSTIFICADO',
          justificante_text: motivo.trim(),
          justificante_by: userName,
          justificante_at: new Date()
        }
      }
    );
    await registrar(req, {
      accion: 'JUSTIFICAR_ESCRITURA', entidad: 'Escritura', entidadId: it.numeroControl, clienteId: it.clienteId,
      detalle: `Justificante capturado en la Escritura #${it.numeroControl}: ${String(req.body?.justificante || req.body?.texto || '').slice(0, 300)}`,
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ mensaje: 'Error guardando justificante', detalle: e.message });
  }
});

// POST /escrituras/:id/cancelar-folios
// Marca los folios de la escritura como cancelados (inutilizables). Solo es
// una marca visual + auditoría: no libera folios ni toca el volumen.
// Solo ADMIN, o quien tenga el permiso especial `cancelarFolios` (Panel de
// administrador). Requiere justificación obligatoria.
router.post('/:id/cancelar-folios', auth, bloquearSiDeshabilitado, async (req, res) => {
  try {
    const justificacion = String(req.body?.justificacion || '').trim();
    if (justificacion.length < 5) {
      return res.status(400).json({ mensaje: 'La justificación es obligatoria (mínimo 5 caracteres)' });
    }

    const it = await Escritura.findById(req.params.id);
    if (!it) return res.status(404).json({ mensaje: 'No encontrado' });

    const role = String(req.user?.role || req.user?.rol || '').toUpperCase();
    const userName = getUserNameFromReq(req);
    let autorizado = role === 'ADMIN';
    if (!autorizado) {
      // Se consulta la BD (no el token) para que quitar/dar el permiso en el
      // panel surta efecto de inmediato.
      const u = await Abogado.findById(req.user?.id).select('permisosEspeciales').lean();
      autorizado = u?.permisosEspeciales?.cancelarFolios === true;
    }
    if (!autorizado) {
      return res.status(403).json({ mensaje: 'No tienes permiso para cancelar folios' });
    }

    if (it.foliosCancelados?.cancelado) {
      return res.status(409).json({ mensaje: 'Los folios de esta escritura ya están cancelados' });
    }

    await Escritura.updateOne(
      { _id: it._id },
      {
        $set: {
          foliosCancelados: {
            cancelado: true,
            justificacion,
            por: userName || 'sistema',
            fecha: new Date(),
          },
        },
      }
    );

    await registrar(req, {
      accion: 'CANCELAR_FOLIOS_ESCRITURA',
      entidad: 'Escritura',
      entidadId: it.numeroControl,
      detalle: `Folios cancelados en Escritura #${it.numeroControl} (vol ${it.volumen || '—'}, folios ${it.folioDesde ?? '—'} a ${it.folioHasta ?? '—'}) — ${justificacion}`,
    });

    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ mensaje: 'Error cancelando folios', detalle: e.message });
  }
});

// POST /escrituras/:id/folios-no-entregados   body: { nota? }
// DELETE /escrituras/:id/folios-no-entregados   (quita la marca: ya se entregaron)
// Marca informativa (no bloquea nada ni toca el volumen). Solo ADMIN o quien
// tenga el permiso especial `marcarFoliosNoEntregados` (Panel de administrador).
async function puedeMarcarFoliosNoEntregados(req) {
  const role = String(req.user?.role || req.user?.rol || '').toUpperCase();
  if (role === 'ADMIN') return true;
  // Se consulta la BD (no el token) para que dar/quitar el permiso surta efecto de inmediato.
  const u = await Abogado.findById(req.user?.id).select('permisosEspeciales').lean();
  return u?.permisosEspeciales?.marcarFoliosNoEntregados === true;
}

// Avisa (anuncio segmentado en vivo, con sonido) al abogado responsable de la
// escritura y a su equipo —que son quienes tienen los folios— que NO se le han
// entregado a quien los marcó. Reusa el sistema de anuncios: aviso en pantalla,
// historial y registro de "Entendido". Nunca debe impedir que la marca se guarde.
async function notificarFoliosNoEntregados(req, it, nota) {
  try {
    const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\./g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const objetivo = norm(it.abogado);
    if (!objetivo) return 0;
    const candidatos = await Abogado.find({ role: { $in: ['ABOGADO', 'ASISTENTE'] } }).select('_id nombre').lean();
    const dueno = candidatos.find((a) => norm(a.nombre) === objetivo)
      || candidatos.find((a) => norm(a.nombre) && (objetivo.includes(norm(a.nombre)) || norm(a.nombre).includes(objetivo)));
    if (!dueno) return 0;

    const equipo = await equipoDe(dueno._id);
    const miId = Number(req.user?.id);
    const miembros = (equipo.miembros.length ? equipo.miembros : [{ id: Number(dueno._id), nombre: dueno.nombre }])
      .filter((m) => m.id !== miId); // no se avisa a quien hizo la marca
    if (!miembros.length) return 0;

    const quien = getUserNameFromReq(req) || 'Un usuario';
    const anuncio = await Anuncio.create({
      tipo: 'AUTOMATICO',
      titulo: `URGENTE: folios no entregados — Escritura #${it.numeroControl}`,
      mensaje:
        `IMPORTANTE: ${quien} indica que NO se le han entregado los folios de la escritura #${it.numeroControl} ` +
        `(volumen ${it.volumen || '—'}, folios ${it.folioDesde ?? '—'} a ${it.folioHasta ?? '—'}` +
        `${it.cliente ? ', ' + it.cliente : ''}). Esos folios los tiene usted o su equipo: mientras no se devuelvan no podrán tomar nuevos números de escritura. Esto también puede pasar con el departamento de Sistemas, para verificar el bloqueo.` +
        `${nota ? ' Nota: ' + nota : ''}`,
      urgencia: 'URGENTE', // modal bloqueante: cada persona debe dar "Entendido"
      sonido: true,
      alcance: 'SEGMENTO',
      destinatarios: miembros.map((m) => ({ usuarioId: m.id, usuarioNombre: m.nombre })),
      creadoPorId: Number.isFinite(miId) ? miId : null,
      creadoPorNombre: quien,
    });
    req.app.get('io')?.emit('anuncio:nuevo', anuncio.toObject());
    return miembros.length;
  } catch (e) {
    console.error('NOTIFICAR FOLIOS NO ENTREGADOS ERROR:', e);
    return 0;
  }
}

router.post('/:id/folios-no-entregados', auth, bloquearSiDeshabilitado, async (req, res) => {
  try {
    if (!(await puedeMarcarFoliosNoEntregados(req))) {
      return res.status(403).json({ mensaje: 'No tienes permiso para marcar folios no entregados' });
    }
    const it = await Escritura.findById(req.params.id);
    if (!it) return res.status(404).json({ mensaje: 'No encontrado' });
    if (it.foliosCancelados?.cancelado) {
      return res.status(409).json({ mensaje: 'Los folios de esta escritura están cancelados' });
    }
    if (it.foliosNoEntregados?.marcado) {
      return res.status(409).json({ mensaje: 'Esta escritura ya está marcada con folios no entregados' });
    }
    const nota = String(req.body?.nota || '').trim().slice(0, 500);
    await Escritura.updateOne(
      { _id: it._id },
      { $set: { foliosNoEntregados: { marcado: true, nota, por: getUserNameFromReq(req) || 'sistema', fecha: new Date() } } }
    );
    await registrar(req, {
      accion: 'MARCAR_FOLIOS_NO_ENTREGADOS',
      entidad: 'Escritura',
      entidadId: it.numeroControl,
      detalle: `Folios no entregados en Escritura #${it.numeroControl} (vol ${it.volumen || '—'}, folios ${it.folioDesde ?? '—'} a ${it.folioHasta ?? '—'})${nota ? ' — ' + nota : ''}`,
    });
    const notificados = await notificarFoliosNoEntregados(req, it, nota);
    req.app.get('io')?.emit('escrituras:foliosNoEntregados', { numeroControl: it.numeroControl, marcado: true });
    res.json({ ok: true, notificados });
  } catch (e) {
    res.status(500).json({ mensaje: 'Error marcando folios no entregados', detalle: e.message });
  }
});

router.delete('/:id/folios-no-entregados', auth, bloquearSiDeshabilitado, async (req, res) => {
  try {
    if (!(await puedeMarcarFoliosNoEntregados(req))) {
      return res.status(403).json({ mensaje: 'No tienes permiso para marcar folios no entregados' });
    }
    const it = await Escritura.findById(req.params.id);
    if (!it) return res.status(404).json({ mensaje: 'No encontrado' });
    if (!it.foliosNoEntregados?.marcado) {
      return res.status(409).json({ mensaje: 'Esta escritura no está marcada con folios no entregados' });
    }
    await Escritura.updateOne(
      { _id: it._id },
      { $set: { foliosNoEntregados: { marcado: false, nota: '', por: '', fecha: null } } }
    );
    await registrar(req, {
      accion: 'QUITAR_FOLIOS_NO_ENTREGADOS',
      entidad: 'Escritura',
      entidadId: it.numeroControl,
      detalle: `Se quitó la marca de folios no entregados en Escritura #${it.numeroControl} (marcada por ${it.foliosNoEntregados.por || '—'})`,
    });
    req.app.get('io')?.emit('escrituras:foliosNoEntregados', { numeroControl: it.numeroControl, marcado: false });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ mensaje: 'Error quitando la marca', detalle: e.message });
  }
});

// GET /escrituras/testamento/check
// Compatibilidad:
//  - Legacy: ?fecha=YYYY-MM-DD&hora=HH:mm  -> busca coincidencia exacta en horaLecturaInicio o campo antiguo horaLectura
//  - Nuevo:  ?fecha=YYYY-MM-DD&inicio=HH:mm&fin=HH:mm -> verifica que NO traslape con rangos existentes
router.get('/testamento/check', async (req, res) => {
  try {
    const { fecha, hora, inicio, fin, excludeId } = req.query || {};
    if (!fecha) return res.status(400).json({ mensaje: 'fecha requerida' });

    const dayStart = new Date(`${fecha}T00:00:00.000Z`);
    const dayEnd = new Date(`${fecha}T23:59:59.999Z`);

    // traer todos los testamentos del día (solo campos necesarios)
    const filterBase = {
      fecha: { $gte: dayStart, $lte: dayEnd },
      tipoTramite: { $regex: 'testamento', $options: 'i' },
    };
    if (excludeId) filterBase._id = { $ne: excludeId };

    const docs = await Escritura.find(filterBase, {
      horaLecturaInicio: 1,
      horaLecturaFin: 1,
      horaLectura: 1
    }).lean();

    // Modo nuevo (rango)
    if (inicio && fin) {
      if (!validRangeHHMM(inicio, fin)) {
        return res.status(400).json({ mensaje: 'Rango inválido (HH:mm)' });
      }
      const a = toMinutes(inicio);
      const b = toMinutes(fin);
      for (const d of docs) {
        const di = d.horaLecturaInicio || d.horaLectura || null;
        const df = d.horaLecturaFin || null;
        if (!di) continue;
        const c = toMinutes(di);
        const dmin = df ? toMinutes(df) : (c + 1); // si no hay fin, trátalo como punto
        if (c != null && dmin != null && overlapped(a, b, c, dmin)) {
          return res.json({ available: false });
        }
      }
      return res.json({ available: true });
    }

    // Modo legacy (hora puntual)
    if (!hora) return res.status(400).json({ mensaje: 'hora o inicio/fin requeridos' });
    if (!parseHHMM(hora)) return res.status(400).json({ mensaje: 'hora inválida (HH:mm)' });

    const clash = docs.find(d =>
      d.horaLectura === hora ||
      d.horaLecturaInicio === hora
    );
    return res.json({ available: !clash });
  } catch (e) {
    res.status(500).json({ mensaje: 'Error verificando horario', detalle: e.message });
  }
});





module.exports = router;
