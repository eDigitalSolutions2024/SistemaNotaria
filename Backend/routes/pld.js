'use strict';

const express = require('express');
const router = express.Router();
const path   = require('path');
const fs     = require('fs');
const multer = require('multer');
const puppeteer = require('puppeteer');

const Escritura      = require('../models/Escritura');
const ClienteGeneral = require('../models/ClienteGeneral');
const comparecientes_ = require('../utils/compareciente');
const { beneficiariosPLD } = require('../utils/expedienteIdentificacion');
const { ESTADOS_COMPLETABLES, clienteDe, formatFechaPLD, personasDeAviso, completarPersonas } = require('../pld/avisoPersonas');
const { NO_APLICA, montoDe, manualVigente, deteccionDe, diagnosticar } = require('../pld/clasificacion');
const { clasificarAviso } = require('../pld/pldService');
const { ACTIVIDADES_PLD } = require('../pld/umbrales');
const { evaluarPago, mensajeProhibido } = require('../utils/efectivo');
const { textoPagos } = require('../utils/formasPago');
const { leerMotivo, diferencias } = require('../utils/historialExpediente');
const { rolDe, MENSAJE_SIN_PERMISO } = require('../utils/accesoExpediente');
const AvisoPLD       = require('../models/AvisoPLD');
const { registrar }  = require('../utils/bitacora');
const { detectarObligacion }                         = require('../pld/detectorObligacion');
const { requirePermisoPLD, buildFiltroScope }        = require('../pld/roles');
const { generarXML, PLDXMLError }                    = require('../pld/generadorXML');
const catalogoService                                 = require('../pld/catalogos/catalogoService');
const { evaluarEscritura, calcularNivelRiesgo }       = require('../pld/motor');
const { generarHTMLManualPLD }                        = require('../pdf-templates/manualPLD');

// Mismo criterio que pldService.processEscritura(): una Escritura con
// tipoTramite todavía sin capturar no se evalúa — evita ruido en el listado.
const RE_PLACEHOLDER_TRAMITE = /^(por definir|—|-{1,3}|pendiente|sin definir|s\/d)$/i;

// Estados desde los que se puede (re)generar el XML SPPLD
const ESTADOS_PERMITEN_GENERAR_XML = ['PENDIENTE', 'LISTO', 'XML_GENERADO'];

// Estados desde los que ya no se puede editar el aviso — mismo criterio que
// pldService.ESTADOS_INMUTABLES (Backend/pld/pldService.js).
const ESTADOS_INMUTABLES = ['PRESENTADO', 'CANCELADO', 'RECHAZADO_SPPLD'];

// Estado desde el que se puede registrar el resultado del envío al SPPLD
// (acuse o rechazo). Solo XML_GENERADO — una vez resuelto, el aviso cae en
// ESTADOS_INMUTABLES y queda congelado (RECHAZADO_SPPLD incluido: la
// corrección es vía un aviso modificatorio, no implementado todavía).
const ESTADOS_PERMITEN_REGISTRAR_ENVIO = ['XML_GENERADO'];

// ── Subida del PDF de acuse ─────────────────────────────────────────────────
// Backend/uploads/ ya está cubierto por .gitignore (raíz del repo).
const ACUSES_DIR = path.join(__dirname, '../uploads/pld/acuses');

const uploadAcusePDF = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      fs.mkdirSync(ACUSES_DIR, { recursive: true });
      cb(null, ACUSES_DIR);
    },
    filename: (req, file, cb) => cb(null, `${req.params.id}.pdf`),
  }),
  limits: { fileSize: 10 * 1024 * 1024 }, // mismo límite que routes/escrituras.js
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== 'application/pdf') {
      return cb(new Error('El acuse debe ser un archivo PDF.'));
    }
    cb(null, true);
  },
});

// Envuelve multer para responder 400 en JSON en vez de tumbar la request.
function acuseUpload(req, res, next) {
  uploadAcusePDF.single('acuse')(req, res, (err) => {
    if (err) return res.status(400).json({ mensaje: err.message });
    next();
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────


function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sinImportarAcentos(s) {
  const base = String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const grupos = { a: '[aá]', e: '[eé]', i: '[ií]', o: '[oó]', u: '[uúü]', n: '[nñ]' };
  return escapeRegex(base).replace(/[aeioun]/gi, (l) => grupos[l.toLowerCase()]);
}

// ── Filtro compartido del Dashboard de Control PLD ──────────────────────────
// Usado por GET /avisos (tabla) y GET /avisos/metricas (tarjetas) para que
// ambos respondan exactamente al mismo criterio de búsqueda. `incluirEstado`
// en false omite el filtro "estado" — las tarjetas de métricas necesitan ver
// el desglose completo por estado sin que el estado ya filtrado en la tabla
// las reduzca a un solo número.
// Estados terminales/no accionables — un aviso en alguno de estos nunca
// cuenta como "vencido" ni "por vencer", sin importar su fechaVencimiento
// (ya se presentó, no aplicaba, o se canceló). Mismo criterio que ya usa
// GET /avisos/metricas para la tarjeta "Vencidos".
const ESTADOS_FUERA_DE_VENCIMIENTO = ['PRESENTADO', 'NO_APLICA', 'CANCELADO'];

// Ventana de "por vencer" — mismo umbral de 5 días que ya usa el frontend
// (pldHelpers.diasRestantesTexto) para pintar la fecha límite en naranja.
const DIAS_POR_VENCER = 5;

async function buildFiltroAvisos(req, { incluirEstado = true } = {}) {
  const {
    estado, desde, hasta, tipoActo, numeroControl, compareciente, q,
    abogado: abogadoQuery, portal, confianza, vencimiento,
  } = req.query;

  const filtro = { ...buildFiltroScope(req) };

  if (incluirEstado && estado) filtro.estado = estado;
  if (portal)    filtro.portal             = portal;
  if (confianza) filtro.confianzaDeteccion = confianza;

  // Igual que "estado": en /avisos/metricas (incluirEstado=false) se ignora
  // la tarjeta de vencimiento activa, para que las demás tarjetas sigan
  // mostrando el desglose completo y no se reduzcan al filtro ya aplicado.
  if (incluirEstado && (vencimiento === 'VENCIDO' || vencimiento === 'POR_VENCER')) {
    const ahora = new Date();
    // filtro.estado en este punto es undefined o un string (viene de la
    // línea de arriba) — nunca un objeto todavía, así que es seguro
    // envolverlo en $eq en vez de mezclarlo a ciegas con spread.
    filtro.estado = filtro.estado !== undefined
      ? { $eq: filtro.estado, $nin: ESTADOS_FUERA_DE_VENCIMIENTO }
      : { $nin: ESTADOS_FUERA_DE_VENCIMIENTO };
    if (vencimiento === 'VENCIDO') {
      filtro.fechaVencimiento = { $lt: ahora };
    } else {
      const limite = new Date(ahora.getTime() + DIAS_POR_VENCER * 86400000);
      filtro.fechaVencimiento = { $gte: ahora, $lte: limite };
    }
  }

  if (abogadoQuery && req.permisos.puedeVerTodo) {
    filtro.abogado = { $regex: escapeRegex(abogadoQuery), $options: 'i' };
  }

  if (desde || hasta) {
    filtro.fechaOperacion = {};
    if (desde) {
      const d = new Date(desde);
      if (!isNaN(d)) filtro.fechaOperacion.$gte = d;
    }
    if (hasta) {
      // fin del día local: con new Date(hasta) a secas se perdía ese mismo día
      const h = new Date(`${String(hasta).slice(0, 10)}T23:59:59.999`);
      if (!isNaN(h)) filtro.fechaOperacion.$lte = h;
    }
    if (Object.keys(filtro.fechaOperacion).length === 0) delete filtro.fechaOperacion;
  }

  // Tipo de acto: por el nombre legal de la actividad o por el tipo de trámite
  // de la escritura (p. ej. "compraventa").
  const condiciones = [];
  if (tipoActo) {
    const re = new RegExp(sinImportarAcentos(tipoActo), 'i');
    const escrituras = await Escritura.find({ tipoTramite: re }).select('numeroControl').lean();
    condiciones.push({ $or: [{ descripcionActividad: re }, { numeroControl: { $in: escrituras.map((e) => e.numeroControl) } }] });
  }

  if (numeroControl && /^\d+$/.test(String(numeroControl).trim())) {
    filtro.numeroControl = Number(numeroControl);
  }

  // Nombre del cliente: cada palabra debe aparecer en algún campo del mismo
  // compareciente, sin importar el orden ni los acentos.
  const palabras = String(compareciente || '').trim().split(/\s+/).filter(Boolean).slice(0, 8);
  if (palabras.length) {
    filtro.comparecientes = {
      $elemMatch: {
        $and: palabras.map((p) => {
          const re = new RegExp(sinImportarAcentos(p), 'i');
          return { $or: ['nombre', 'apellidoPaterno', 'apellidoMaterno', 'nombreCompleto', 'denominacionRazon'].map((c) => ({ [c]: re })) };
        }),
      },
    };
  }

  // Monto de la operación; si el aviso aún no lo tiene capturado se usa el
  // prellenado desde la escritura.
  const rango = {};
  for (const [clave, op] of [['montoMin', '$gte'], ['montoMax', '$lte']]) {
    const v = String(req.query[clave] ?? '').trim();
    if (v !== '' && Number.isFinite(Number(v))) rango[op] = Number(v);
  }
  if (Object.keys(rango).length) {
    condiciones.push({ $or: [{ monto: rango }, { monto: null, montoPrellenado: rango }] });
  }
  if (condiciones.length) filtro.$and = condiciones;

  if (q) {
    const re = new RegExp(escapeRegex(q), 'i');
    const or = [
      { descripcionActividad: re },
      { abogado: re },
      { referenciaOperador: re },
      { folioAvisoSAT: re },
    ];
    if (/^\d+$/.test(String(q).trim())) or.push({ numeroControl: Number(q) });
    filtro.$or = or;
  }

  return filtro;
}

function generarReferenciaOperador(anio, numeroControl) {
  return `NOT-${anio}-${String(numeroControl).padStart(5, '0')}`;
}

function resolverEstadoInicial(deteccion) {
  if (!deteccion.aplica) return 'NO_APLICA';
  if (deteccion.portal === 'DECLARANOT') return 'PENDIENTE_DECLARANOT';
  return 'PENDIENTE';
}

// ── POST /api/pld/detectar/:numeroControl ─────────────────────────────────────
// Detecta obligación de aviso, crea AvisoPLD si no existe, pre-llena comparecientes.
router.post('/detectar/:numeroControl', requirePermisoPLD('puedeDetectar'), async (req, res) => {
  try {
    const numeroControl = Number(req.params.numeroControl);
    if (!Number.isFinite(numeroControl) || numeroControl <= 0) {
      return res.status(400).json({ mensaje: 'numeroControl inválido.' });
    }

    const escritura = await Escritura.findOne({ numeroControl }).lean();
    if (!escritura) {
      return res.status(404).json({ mensaje: `Escritura #${numeroControl} no encontrada.` });
    }

    // Si ya existe un aviso ordinario para esta escritura, devolverlo (idempotente)
    const existente = await AvisoPLD.findOne({ numeroControl, tipoAviso: 'ORDINARIO' });
    if (existente) {
      await completarPersonas(existente, escritura, req.user?.nombre || 'sistema');
      return res.json({ creado: false, aviso: existente.toObject() });
    }

    const deteccion = deteccionDe(escritura);
    const estadoInicial = resolverEstadoInicial(deteccion);

    const anio = escritura.fecha
      ? new Date(escritura.fecha).getFullYear()
      : new Date().getFullYear();

    const referenciaOperador = generarReferenciaOperador(anio, numeroControl);

    // fechaOperacion + 10 años (Art. 18 Fracc. IV LFPIORPI)
    let fechaExpiracionConservacion;
    if (escritura.fecha) {
      const fe = new Date(escritura.fecha);
      fe.setFullYear(fe.getFullYear() + 10);
      fechaExpiracionConservacion = fe;
    }

    // Pre-cargar las personas del expediente del cliente
    const { comparecientes, beneficiariosControladores, solicitante } = await personasDeAviso(escritura);

    const usuarioActual = req.user?.nombre || req.user?.id || 'sistema';

    const aviso = new AvisoPLD({
      escrituraId:   escritura._id,
      numeroControl,
      numeroEscritura: escritura.numeroControl,
      tipoAviso:     'ORDINARIO',

      incisoLegal:          deteccion.incisoLegal,
      tipoFEP:              deteccion.tipoFEP,
      descripcionActividad: deteccion.actividad?.nombre,
      confianzaDeteccion:   deteccion.confianza,
      portal:               deteccion.portal,

      monto:           deteccion.monto,
      montoPrellenado: montoDe(escritura),

      fechaOperacion:   escritura.fecha,
      fechaVencimiento: deteccion.fechaVencimiento,

      referenciaOperador,

      estado: estadoInicial,
      historialEstados: [{
        estadoDesde: 'NINGUNO',
        estadoHasta: estadoInicial,
        evento:      'DETECCION_AUTOMATICA',
        fecha:       new Date(),
        usuario:     usuarioActual,
        nota:        deteccion.razon,
      }],

      comparecientes,
      beneficiariosControladores,
      solicitante,

      fechaExpiracionConservacion,
      noAplicaRazon: deteccion.aplica ? undefined : deteccion.razon,
      justificacion: deteccion.razon,

      abogado:   escritura.abogado,
      createdBy: usuarioActual,
      updatedBy: usuarioActual,
    });

    await aviso.save();
    return res.status(201).json({ creado: true, aviso });
  } catch (err) {
    console.error('[pld/detectar]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── GET /api/pld/escrituras-pld ────────────────────────────────────────────────
// Fase 1 del Motor de Reglas: la Escritura es la fuente de verdad, no
// AvisoPLD. Este endpoint NUNCA crea ni modifica un AvisoPLD — solo lee
// Escrituras reales + avisos ya existentes y los cruza en memoria con el
// motor puro (Backend/pld/motor). Si una Escritura ya tiene AvisoPLD, ese
// aviso manda (es la fuente de verdad regulatoria una vez que existe). Si
// no tiene aviso, se evalúa con el motor: aplicaPLD=false → no aparece en
// la lista; true o null (requiere revisión) → aparece con un estado
// sintético, sin escribir nada en Mongo.
router.get('/escrituras-pld', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const filtroScope = buildFiltroScope(req); // {} o { abogado: nombre } — mismo criterio que /avisos

    const [escrituras, avisos] = await Promise.all([
      Escritura.find(filtroScope)
        .select('numeroControl tipoTramite monto valorAvaluo fecha abogado')
        .lean(),
      AvisoPLD.find({ tipoAviso: 'ORDINARIO', ...filtroScope }).lean(),
    ]);

    const avisoPorControl = new Map(avisos.map((a) => [a.numeroControl, a]));

    let evaluadas = 0, aplicaron = 0, fueraDeLista = 0, conAviso = 0, pendientesDeIniciar = 0, requierenRevision = 0;

    const filas = [];
    for (const esc of escrituras) {
      const avisoExistente = avisoPorControl.get(esc.numeroControl);

      // El AvisoPLD, una vez que existe, es la fuente de verdad — no se
      // vuelve a evaluar con el motor aunque la regla vigente haya cambiado.
      if (avisoExistente) {
        conAviso++;
        filas.push({
          escrituraId:     esc._id,
          numeroControl:   esc.numeroControl,
          numeroEscritura: esc.numeroControl, // no existe un folio de escritura separado hoy — mismo valor que numeroControl, igual que ya hace AvisoPLD.numeroEscritura
          tipoTramite:     esc.tipoTramite,
          actividadPLD:    avisoExistente.descripcionActividad ? { id: avisoExistente.incisoLegal, nombre: avisoExistente.descripcionActividad, tipoFEP: avisoExistente.tipoFEP, portal: avisoExistente.portal } : null,
          requiereExpediente: true, // ya existe, no se re-evalúa con el motor: el aviso ya existente es la fuente de verdad
          requiereAviso:   !['NO_APLICA', 'CANCELADO'].includes(avisoExistente.estado),
          fundamentoLegal: null, // este aviso no tiene trazabilidad de regla (se creó antes del Motor de Reglas)
          motivo:          avisoExistente.justificacion ?? null,
          umbral:          null,
          valorAnalizado:  null,
          documentosRequeridos: [],
          datosFaltantes:  [],
          acciones:        [],
          advertencias:    [],
          reglaAplicada:   null,
          versionRegla:    null,
          responsable:     avisoExistente.abogado,
          fechaOperacion:  avisoExistente.fechaOperacion ?? esc.fecha,
          fechaLimite:     avisoExistente.fechaVencimiento,
          avisoPLDId:      avisoExistente._id,
          estado:          avisoExistente.estado,
          tieneExpediente: true,
        });
        continue;
      }

      if (RE_PLACEHOLDER_TRAMITE.test(String(esc.tipoTramite || '').trim())) continue;

      evaluadas++;
      const resultado = evaluarEscritura(esc);

      if (resultado.aplicaPLD === false) {
        fueraDeLista++;
        continue; // certeza de que no aplica -> no aparece
      }

      aplicaron++;
      // aplicaPLD===true -> claramente sujeta, solo falta iniciar el expediente.
      // aplicaPLD===null -> el motor no pudo decidir (dato faltante o trámite
      // no reconocido) -> requiere revisión manual antes de decidir.
      const estadoVirtual = resultado.aplicaPLD === null ? 'REQUIERE_REVISION' : 'SIN_EXPEDIENTE';
      if (estadoVirtual === 'SIN_EXPEDIENTE') pendientesDeIniciar++; else requierenRevision++;

      filas.push({
        escrituraId:     esc._id,
        numeroControl:   esc.numeroControl,
        numeroEscritura: esc.numeroControl,
        tipoTramite:     esc.tipoTramite,
        actividadPLD:    resultado.actividadPLD,
        requiereExpediente: resultado.requiereExpediente,
        requiereAviso:   resultado.requiereAviso,
        fundamentoLegal: resultado.fundamentoLegal,
        motivo:          resultado.motivo,
        umbral:          resultado.umbral,
        valorAnalizado:  resultado.valorAnalizado,
        documentosRequeridos: resultado.documentosRequeridos,
        datosFaltantes:  resultado.datosFaltantes,
        acciones:        resultado.acciones,
        advertencias:    resultado.advertencias,
        reglaAplicada:   resultado.reglaAplicada,
        versionRegla:    resultado.versionRegla,
        responsable:     esc.abogado,
        fechaOperacion:  esc.fecha,
        fechaLimite:     resultado.fechaVencimiento,
        avisoPLDId:      null,
        estado:          estadoVirtual,
        tieneExpediente: false,
      });
    }

    filas.sort((a, b) => {
      const fa = a.fechaLimite ? new Date(a.fechaLimite).getTime() : Infinity;
      const fb = b.fechaLimite ? new Date(b.fechaLimite).getTime() : Infinity;
      return fa - fb;
    });

    const total = filas.length;
    const skip  = (Number(page) - 1) * Number(limit);
    const pagina = filas.slice(skip, skip + Number(limit));

    return res.json({
      total,
      page:  Number(page),
      pages: Math.ceil(total / Number(limit)),
      escrituras: pagina,
      resumen: {
        totalEscrituras: escrituras.length,
        evaluadasPorElMotor: evaluadas,
        aplicaronPLD: aplicaron,
        fueraDeLista,
        conAvisoExistente: conAviso,
        pendientesDeIniciar,
        requierenRevision,
      },
    });
  } catch (err) {
    console.error('[pld/escrituras-pld]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// Columnas válidas para ordenar la tabla del Dashboard de Control PLD —
// whitelist explícita para no pasar un campo arbitrario a Mongoose .sort().
const SORT_FIELDS_AVISOS = ['numeroControl', 'fechaOperacion', 'fechaVencimiento', 'estado', 'abogado', 'createdAt'];

// ── GET /api/pld/avisos ───────────────────────────────────────────────────────
// Lista avisos con filtros del Dashboard de Control PLD (ver buildFiltroAvisos)
// y orden por columna. Scope limitado por rol (ADMINISTRADOR / OFICIAL_PLD ven
// todo; resto solo sus propios avisos por abogado).
router.get('/avisos', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    const { page = 1, limit = 20, sortBy, sortDir } = req.query;

    const filtro = await buildFiltroAvisos(req);

    const campoOrden = SORT_FIELDS_AVISOS.includes(sortBy) ? sortBy : 'fechaVencimiento';
    const direccion  = sortDir === 'desc' ? -1 : 1;
    const sort = { [campoOrden]: direccion };
    if (campoOrden !== 'createdAt') sort.createdAt = -1; // desempate estable, igual que antes

    const skip  = (Number(page) - 1) * Number(limit);
    const total = await AvisoPLD.countDocuments(filtro);
    const avisos = await AvisoPLD
      .find(filtro)
      .sort(sort)
      .skip(skip)
      .limit(Number(limit))
      .lean();

    return res.json({
      total,
      page:  Number(page),
      pages: Math.ceil(total / Number(limit)),
      avisos,
    });
  } catch (err) {
    console.error('[pld/avisos]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── GET /api/pld/avisos/metricas ────────────────────────────────────────────
// Tarjetas del Dashboard de Control PLD. Registrada ANTES de /avisos/:id
// para que Express no intente resolver "metricas" como un ObjectId.
// Usa los mismos filtros que GET /avisos (fechas, tipo de acto, abogado,
// escritura, compareciente, búsqueda) pero IGNORA el filtro "estado": las
// tarjetas deben mostrar el desglose completo por estado, no reducirse al
// estado que la tabla tenga filtrado en ese momento.
router.get('/avisos/metricas', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    const base = await buildFiltroAvisos(req, { incluirEstado: false });
    const ahora = new Date();
    const limitePorVencer = new Date(ahora.getTime() + DIAS_POR_VENCER * 86400000);

    const [total, pendientes, xmlGenerados, presentados, rechazados, acusesRegistrados, vencidos, porVencer] = await Promise.all([
      AvisoPLD.countDocuments(base),
      AvisoPLD.countDocuments({ ...base, estado: { $in: ['PENDIENTE', 'LISTO', 'PENDIENTE_DECLARANOT'] } }),
      AvisoPLD.countDocuments({ ...base, estado: 'XML_GENERADO' }),
      AvisoPLD.countDocuments({ ...base, estado: 'PRESENTADO' }),
      AvisoPLD.countDocuments({ ...base, estado: 'RECHAZADO_SPPLD' }),
      AvisoPLD.countDocuments({ ...base, acusePdfPath: { $ne: null } }),
      AvisoPLD.countDocuments({ ...base, fechaVencimiento: { $lt: ahora }, estado: { $nin: ESTADOS_FUERA_DE_VENCIMIENTO } }),
      AvisoPLD.countDocuments({ ...base, fechaVencimiento: { $gte: ahora, $lte: limitePorVencer }, estado: { $nin: ESTADOS_FUERA_DE_VENCIMIENTO } }),
    ]);

    return res.json({ total, pendientes, xmlGenerados, presentados, rechazados, acusesRegistrados, vencidos, porVencer });
  } catch (err) {
    console.error('[pld/avisos/metricas]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── GET /api/pld/avisos/:id ───────────────────────────────────────────────────
// Detalle de un AvisoPLD. Respeta el scope del usuario.
router.get('/avisos/:id', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    const filtroScope = buildFiltroScope(req);
    const aviso = await AvisoPLD.findOne({ _id: req.params.id, ...filtroScope }).lean();
    if (!aviso) {
      return res.status(404).json({ mensaje: 'Aviso PLD no encontrado.' });
    }
    return res.json(aviso);
  } catch (err) {
    console.error('[pld/avisos/:id]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── GET /api/pld/avisos/:id/diagnostico ────────────────────────────────────────
// Diagnóstico Jurídico del expediente — Motor Jurídico Inteligente. SOLO
// LECTURA: corre evaluarEscritura() (Backend/pld/motor) contra la Escritura
// ligada al aviso y calcula el nivel de riesgo, pero NUNCA escribe en
// AvisoPLD. No es una re-evaluación legal que reemplace lo ya persistido —
// aviso.incisoLegal/justificacion siguen siendo la fuente de verdad legal
// congelada (mismo principio que ya documenta GET /escrituras-pld: una vez
// que existe el aviso, es él quien manda). Esto es una lectura en vivo para
// que el panel muestre fundamento/documentos/advertencias/riesgo
// actualizados, útil incluso para expedientes detectados antes de que
// existiera este endpoint.
router.get('/avisos/:id/diagnostico', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    const filtroScope = buildFiltroScope(req);
    const aviso = await AvisoPLD.findOne({ _id: req.params.id, ...filtroScope }).lean();
    if (!aviso) {
      return res.status(404).json({ mensaje: 'Aviso PLD no encontrado.' });
    }

    const escritura = await Escritura.findById(aviso.escrituraId).lean();
    if (!escritura) {
      return res.status(404).json({ mensaje: 'La Escritura de este aviso ya no existe — no se puede recalcular el diagnóstico jurídico.' });
    }

    const diagnostico = diagnosticar(escritura, aviso, evaluarEscritura);
    const nivelRiesgo = calcularNivelRiesgo({ diagnostico, aviso });

    return res.json({
      aplicaPLD: diagnostico.aplicaPLD,
      fundamentoLegal: diagnostico.fundamentoLegal,
      motivo: diagnostico.motivo,
      umbral: diagnostico.umbral,
      valorAnalizado: diagnostico.valorAnalizado,
      documentosRequeridos: diagnostico.documentosRequeridos,
      datosFaltantes: diagnostico.datosFaltantes,
      advertencias: diagnostico.advertencias,
      acciones: diagnostico.acciones,
      actividadPLD: diagnostico.actividadPLD,
      nivelRiesgo,
    });
  } catch (err) {
    console.error('[pld/avisos/:id/diagnostico]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── PUT /api/pld/avisos/:id/comparecientes ─────────────────────────────────────
// Guardado parcial de la pantalla "Datos generales": reemplaza el arreglo de
// comparecientes del aviso. Endpoint mínimo y de alcance acotado — no expone
// un PATCH genérico del aviso completo, solo lo que esa pantalla edita.
// Candado y motivo para modificar datos del expediente de un aviso. La
// pantalla anterior no envía "motivo": mientras se publica la nueva se acepta
// y queda anotado como tal. QUITAR esa tolerancia al publicar.
function validarCambioExpediente(req, res) {
  if (!['ADMIN', 'ABOGADO', 'ASISTENTE'].includes(rolDe(req.user))) {
    res.status(403).json({ mensaje: MENSAJE_SIN_PERMISO });
    return null;
  }
  if (!['motivo_cambio', 'motivo'].some((k) => k in (req.body || {}))) return { motivo: 'Sin motivo (pantalla anterior)', detalle: '' };
  const m = leerMotivo(req.body);
  if (m.error) { res.status(400).json({ mensaje: m.error }); return null; }
  return m;
}

function notaCambio({ motivo, detalle }, cambios) {
  const lista = cambios.slice(0, 30).map((c) => `${c.etiqueta}: "${c.antes || '—'}" → "${c.despues || '—'}"`);
  if (cambios.length > 30) lista.push(`y ${cambios.length - 30} cambio(s) más`);
  return [`Motivo: ${motivo}${detalle ? ` — ${detalle}` : ''}`, lista.join('; ') || 'Sin cambios en los datos'].join('. ');
}

const plano = (v) => JSON.parse(JSON.stringify(v ?? null));

router.put('/avisos/:id/comparecientes', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    const { comparecientes } = req.body || {};
    if (!Array.isArray(comparecientes)) {
      return res.status(400).json({ mensaje: '"comparecientes" debe ser un arreglo.' });
    }

    const filtroScope = buildFiltroScope(req);
    const aviso = await AvisoPLD.findOne({ _id: req.params.id, ...filtroScope });
    if (!aviso) {
      return res.status(404).json({ mensaje: 'Aviso PLD no encontrado.' });
    }
    if (ESTADOS_INMUTABLES.includes(aviso.estado)) {
      return res.status(409).json({ mensaje: `No se puede editar un aviso en estado ${aviso.estado}.` });
    }

    const usuarioActual = req.user?.nombre || req.user?.id || 'sistema';
    const motivoCambio = validarCambioExpediente(req, res);
    if (!motivoCambio) return;
    const antes = plano(aviso.toObject().comparecientes);
    aviso.comparecientes = comparecientes;
    const cambios = diferencias({ comparecientes: antes }, { comparecientes: plano(aviso.toObject().comparecientes) });
    aviso.updatedBy = usuarioActual;
    aviso.historialEstados.push({
      estadoDesde: aviso.estado,
      estadoHasta: aviso.estado,
      evento: 'COMPARECIENTES_ACTUALIZADOS',
      fecha: new Date(),
      usuario: usuarioActual,
      motivo: motivoCambio.motivo,
      nota: notaCambio(motivoCambio, cambios),
    });

    await aviso.save();
    return res.json({ guardado: true, aviso });
  } catch (err) {
    console.error('[pld/avisos/:id/comparecientes]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// Reemplaza los beneficiarios controladores del aviso con los del expediente
// de identificación (se capturan en Datos generales, no aquí).
router.post('/avisos/:id/beneficiarios', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    const aviso = await AvisoPLD.findOne({ _id: req.params.id, ...buildFiltroScope(req) });
    if (!aviso) return res.status(404).json({ mensaje: 'Aviso PLD no encontrado.' });
    if (ESTADOS_INMUTABLES.includes(aviso.estado)) {
      return res.status(409).json({ mensaje: `No se puede editar un aviso en estado ${aviso.estado}.` });
    }
    const motivoCambio = validarCambioExpediente(req, res);
    if (!motivoCambio) return;

    const escritura = await Escritura.findById(aviso.escrituraId).lean();
    const clienteNum = clienteDe(escritura);
    const personas = clienteNum
      ? await ClienteGeneral.find({ clienteId: clienteNum, dado_de_baja: { $ne: true } }).sort({ createdAt: 1 }).lean()
      : [];
    const nuevos = beneficiariosPLD(personas, formatFechaPLD);
    const solicitante = comparecientes_.solicitantePLD((await comparecientes_.cargar(clienteNum, personas)).datos, formatFechaPLD);
    if (!nuevos.length && !solicitante) {
      return res.status(404).json({ mensaje: 'El expediente del cliente no tiene Beneficiario Controlador ni solicitante capturados.' });
    }

    const sinId = (lista) => plano(lista).map(({ _id, ...b }) => b);
    const antes = sinId(aviso.toObject().beneficiariosControladores);
    if (nuevos.length) aviso.beneficiariosControladores = nuevos;
    const solAntes = plano(aviso.toObject().solicitante) || {};
    if (solicitante) aviso.solicitante = solicitante;
    const cambios = diferencias(
      { beneficiariosControladores: antes, solicitante: solAntes },
      { beneficiariosControladores: sinId(aviso.toObject().beneficiariosControladores), solicitante: plano(aviso.toObject().solicitante) || {} },
    );
    const usuarioActual = req.user?.nombre || req.user?.id || 'sistema';
    aviso.updatedBy = usuarioActual;
    aviso.historialEstados.push({
      estadoDesde: aviso.estado,
      estadoHasta: aviso.estado,
      evento: 'BENEFICIARIOS_ACTUALIZADOS',
      fecha: new Date(),
      usuario: usuarioActual,
      motivo: motivoCambio.motivo,
      nota: notaCambio(motivoCambio, cambios),
    });
    await aviso.save();
    return res.json({ guardado: true, aviso });
  } catch (err) {
    console.error('[pld/avisos/:id/beneficiarios]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── PUT /api/pld/avisos/:id/actividad ──────────────────────────────────────────
// Guardado parcial de la pantalla "Actividad": reemplaza datosActividad.
// Mismo alcance acotado que /comparecientes — no expone un PATCH genérico.
router.put('/avisos/:id/actividad', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    const { datosActividad } = req.body || {};
    if (typeof datosActividad !== 'object' || datosActividad === null || Array.isArray(datosActividad)) {
      return res.status(400).json({ mensaje: '"datosActividad" debe ser un objeto.' });
    }

    const filtroScope = buildFiltroScope(req);
    const aviso = await AvisoPLD.findOne({ _id: req.params.id, ...filtroScope });
    if (!aviso) {
      return res.status(404).json({ mensaje: 'Aviso PLD no encontrado.' });
    }
    if (ESTADOS_INMUTABLES.includes(aviso.estado)) {
      return res.status(409).json({ mensaje: `No se puede editar un aviso en estado ${aviso.estado}.` });
    }

    const usuarioActual = req.user?.nombre || req.user?.id || 'sistema';
    const motivoCambio = validarCambioExpediente(req, res);
    if (!motivoCambio) return;
    const antes = plano(aviso.toObject().datosActividad);
    const cambios = diferencias({ datosActividad: antes || {} }, { datosActividad: plano(datosActividad) });
    aviso.datosActividad = datosActividad;
    aviso.markModified('datosActividad'); // Mixed: Mongoose no detecta la reasignación sin esto
    aviso.updatedBy = usuarioActual;
    aviso.historialEstados.push({
      estadoDesde: aviso.estado,
      estadoHasta: aviso.estado,
      evento: 'ACTIVIDAD_ACTUALIZADA',
      fecha: new Date(),
      usuario: usuarioActual,
      motivo: motivoCambio.motivo,
      nota: notaCambio(motivoCambio, cambios),
    });

    await aviso.save();
    return res.json({ guardado: true, aviso });
  } catch (err) {
    console.error('[pld/avisos/:id/actividad]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── Contexto del expediente ───────────────────────────────────────────────────
// Lo que se sabe de la escritura fuera del aviso: cliente, precio y forma de
// pago, y las opciones para clasificar a mano.
const cargarAviso = async (req, res) => {
  const aviso = await AvisoPLD.findOne({ _id: req.params.id, ...buildFiltroScope(req) });
  const escritura = aviso && await Escritura.findById(aviso.escrituraId).lean();
  if (!escritura) { res.status(404).json({ mensaje: 'Aviso PLD o escritura no encontrados.' }); return null; }
  return { aviso, escritura };
};
const puedeNoAplica = (req) => req.permisos.puedeCancelar && !req.avisoPorAcumulacion;

router.get('/avisos/:id/contexto', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    const datos = await cargarAviso(req, res);
    if (!datos) return;
    const { aviso, escritura } = datos;
    const r = evaluarPago({
      tramite: escritura.tipoTramite, fecha: escritura.fecha, inciso: aviso.incisoLegal || '',
      monto: aviso.monto || montoDe(escritura), formas: escritura.formasPagoOperacion || [], pago: escritura.pagoOperacion,
    });
    const manual = manualVigente(escritura, aviso);
    req.avisoPorAcumulacion = !!aviso.porAcumulacion?.alertaId;
    return res.json({
      escrituraId: String(escritura._id),
      clienteId: clienteDe(escritura),
      nombre: escritura.cliente || '',
      tramite: escritura.tipoTramite || '',
      pago: {
        precio: escritura.pagoOperacion?.valor ?? null,
        valor: r.valor,
        formas: textoPagos(escritura.pagoOperacion?.pagos || []),
        faltan: r.faltan,
        prohibido: r.prohibido ? mensajeProhibido(r) : '',
        identificarEnInstrumento: r.identificarEnInstrumento,
      },
      clasificacion: {
        actual: aviso.incisoLegal || (manual ? NO_APLICA : ''),
        manual,
        editable: ESTADOS_COMPLETABLES.includes(aviso.estado),
        puedeNoAplica: puedeNoAplica(req),
        opciones: ACTIVIDADES_PLD.map((a) => ({ id: a.id, nombre: a.nombre })),
      },
    });
  } catch (err) {
    console.error('[pld/avisos/:id/contexto]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.' });
  }
});

router.put('/avisos/:id/clasificacion', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    if (!['ADMIN', 'ABOGADO', 'ASISTENTE'].includes(rolDe(req.user))) return res.status(403).json({ mensaje: MENSAJE_SIN_PERMISO });
    const inciso = String(req.body?.inciso || '');
    const motivo = String(req.body?.motivo || '').trim().slice(0, 300);
    if (inciso !== NO_APLICA && !ACTIVIDADES_PLD.some((a) => a.id === inciso)) return res.status(400).json({ mensaje: 'Elija la actividad.' });
    if (!motivo) return res.status(400).json({ mensaje: 'Escriba el motivo de la clasificación.' });
    const datos = await cargarAviso(req, res);
    if (!datos) return;
    const { aviso, escritura } = datos;
    if (!ESTADOS_COMPLETABLES.includes(aviso.estado)) return res.status(409).json({ mensaje: `No se puede reclasificar un aviso en estado ${aviso.estado}.` });
    req.avisoPorAcumulacion = !!aviso.porAcumulacion?.alertaId;
    if (inciso === NO_APLICA && !puedeNoAplica(req)) {
      return res.status(403).json({ mensaje: req.avisoPorAcumulacion ? 'Este aviso se debe por acumulación; no se puede marcar como no aplica.' : 'Solo el abogado o el administrador pueden marcar "no aplica".' });
    }
    await clasificarAviso(aviso, escritura, { inciso, motivo, usuario: req.user?.nombre || '' });
    await registrar(req, { accion: 'CLASIFICAR_AVISO_PLD', entidad: 'AvisoPLD', entidadId: aviso.numeroControl, detalle: `Escritura #${aviso.numeroControl}: ${aviso.descripcionActividad} — ${motivo}` });
    return res.json({ guardado: true, aviso });
  } catch (err) {
    console.error('[pld/avisos/:id/clasificacion]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.' });
  }
});

// Vuelve a tomar del expediente las personas que falten, aunque los
// comparecientes se hayan editado a mano.
router.post('/avisos/:id/personas', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    const motivoCambio = validarCambioExpediente(req, res);
    if (!motivoCambio) return;
    const datos = await cargarAviso(req, res);
    if (!datos) return;
    const { aviso, escritura } = datos;
    if (!ESTADOS_COMPLETABLES.includes(aviso.estado)) return res.status(409).json({ mensaje: `No se puede editar un aviso en estado ${aviso.estado}.` });
    const { agregados } = await completarPersonas(aviso, escritura, req.user?.nombre || '', { forzar: true, motivo: motivoCambio.motivo });
    await registrar(req, { accion: 'COMPLETAR_PERSONAS_AVISO_PLD', entidad: 'AvisoPLD', entidadId: aviso.numeroControl, detalle: `Personas del aviso completadas (motivo: ${motivoCambio.motivo})` });
    return res.json({ guardado: true, agregados, aviso });
  } catch (err) {
    console.error('[pld/avisos/:id/personas]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.' });
  }
});

// ── GET /api/pld/catalogos/:catalogoId ─────────────────────────────────────────
// Listado vigente (clave+descripción) de un catálogo oficial SAT/UIF, para
// poblar selects del frontend. ?fecha=YYYY-MM-DD (default: hoy).
router.get('/catalogos/:catalogoId', requirePermisoPLD('puedeEditar'), (req, res) => {
  if (!catalogoService.estaListo()) {
    return res.status(503).json({ mensaje: 'Catálogos PLD no disponibles todavía.' });
  }
  try {
    const fecha = req.query.fecha ? new Date(req.query.fecha) : new Date();
    if (isNaN(fecha)) {
      return res.status(400).json({ mensaje: 'Parámetro "fecha" inválido.' });
    }
    const resultado = catalogoService.listarVigente(req.params.catalogoId, fecha);
    return res.json(resultado);
  } catch (err) {
    console.error('[pld/catalogos/:catalogoId]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── POST /api/pld/avisos/:id/generar-xml ──────────────────────────────────────
// Genera (o regenera) el XML fep.xsd para un AvisoPLD del portal SPPLD.
// No transmite nada al SAT — solo produce el archivo para descarga manual.
router.post('/avisos/:id/generar-xml', requirePermisoPLD('puedePresentar'), async (req, res) => {
  try {
    const filtroScope = buildFiltroScope(req);
    const aviso = await AvisoPLD.findOne({ _id: req.params.id, ...filtroScope });
    if (!aviso) {
      return res.status(404).json({ mensaje: 'Aviso PLD no encontrado.' });
    }
    if (aviso.portal !== 'SPPLD') {
      return res.status(409).json({ mensaje: `El aviso tiene portal="${aviso.portal}"; el generador de XML solo aplica a avisos SPPLD.` });
    }
    if (!ESTADOS_PERMITEN_GENERAR_XML.includes(aviso.estado)) {
      return res.status(409).json({ mensaje: `No se puede generar XML desde el estado actual (${aviso.estado}).` });
    }

    let xml, xmlHash;
    try {
      ({ xml, xmlHash } = generarXML(aviso));
    } catch (err) {
      if (err instanceof PLDXMLError) {
        return res.status(422).json({ mensaje: 'Faltan datos para generar el XML.', errores: err.errores });
      }
      throw err;
    }

    const usuarioActual = req.user?.nombre || req.user?.id || 'sistema';
    const siguienteVersion = (aviso.versionesXML?.length || 0) + 1;

    for (const v of aviso.versionesXML) v.activo = false;
    aviso.versionesXML.push({
      version: siguienteVersion,
      xmlContenido: xml,
      xmlHash,
      fechaGenerado: new Date(),
      generadoPor: usuarioActual,
      activo: true,
    });

    aviso.xmlContenido = xml;
    aviso.xmlHash = xmlHash;
    aviso.xmlFechaGenerado = new Date();
    aviso.xmlVersion = siguienteVersion;

    if (aviso.estado === 'XML_GENERADO') {
      aviso.historialEstados.push({
        estadoDesde: aviso.estado,
        estadoHasta: aviso.estado,
        evento: 'XML_REGENERADO',
        fecha: new Date(),
        usuario: usuarioActual,
        nota: `Versión ${siguienteVersion} del XML regenerada.`,
      });
    } else {
      aviso.registrarTransicion('XML_GENERADO', 'XML_GENERADO', usuarioActual, `Versión ${siguienteVersion} del XML generada.`);
    }

    await aviso.save();
    return res.json({ generado: true, version: siguienteVersion, xmlHash, estado: aviso.estado });
  } catch (err) {
    console.error('[pld/avisos/:id/generar-xml]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── GET /api/pld/avisos/:id/descargar-xml ─────────────────────────────────────
// Descarga la versión activa del XML ya generado (no lo regenera).
router.get('/avisos/:id/descargar-xml', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    const filtroScope = buildFiltroScope(req);
    const aviso = await AvisoPLD.findOne({ _id: req.params.id, ...filtroScope }).lean();
    if (!aviso) {
      return res.status(404).json({ mensaje: 'Aviso PLD no encontrado.' });
    }
    if (!aviso.xmlContenido) {
      return res.status(404).json({ mensaje: 'Este aviso todavía no tiene un XML generado.' });
    }

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${aviso.referenciaOperador || aviso._id}.xml"`);
    return res.send(aviso.xmlContenido);
  } catch (err) {
    console.error('[pld/avisos/:id/descargar-xml]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── POST /api/pld/avisos/:id/registrar-acuse ──────────────────────────────────
// Registra el resultado positivo del envío manual al SPPLD: folio del aviso,
// folio de portal (opcional) y el PDF del acuse. Pasa el aviso a PRESENTADO.
// No transmite nada al SAT — solo documenta lo que el notario ya hizo fuera
// del sistema (Principio P8: ninguna transmisión es automática).
router.post('/avisos/:id/registrar-acuse', requirePermisoPLD('puedePresentar'), acuseUpload, async (req, res) => {
  try {
    const filtroScope = buildFiltroScope(req);
    const aviso = await AvisoPLD.findOne({ _id: req.params.id, ...filtroScope });
    if (!aviso) {
      return res.status(404).json({ mensaje: 'Aviso PLD no encontrado.' });
    }
    if (!ESTADOS_PERMITEN_REGISTRAR_ENVIO.includes(aviso.estado)) {
      return res.status(409).json({ mensaje: `No se puede registrar el acuse desde el estado actual (${aviso.estado}). Debe estar en XML_GENERADO.` });
    }

    const folioAvisoSAT = String(req.body.folioAvisoSAT || '').trim();
    if (!folioAvisoSAT) {
      return res.status(400).json({ mensaje: 'El folio del aviso (SAT) es obligatorio.' });
    }
    if (!req.file) {
      return res.status(400).json({ mensaje: 'Debes adjuntar el PDF del acuse.' });
    }

    const usuarioActual = req.user?.nombre || req.user?.id || 'sistema';

    aviso.folioAvisoSAT = folioAvisoSAT;
    aviso.folioPortalSAT = String(req.body.folioPortalSAT || '').trim() || undefined;
    aviso.acusePdfPath = path.relative(path.join(__dirname, '..'), req.file.path);
    aviso.acuseFechaRegistro = new Date();
    aviso.fechaPresentacion = new Date();
    aviso.registrarTransicion('PRESENTADO', 'ACUSE_REGISTRADO', usuarioActual, String(req.body.nota || '').trim() || undefined);

    await aviso.save();
    return res.json({ registrado: true, aviso });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ mensaje: 'Ya existe un aviso registrado con ese folio.' });
    }
    console.error('[pld/avisos/:id/registrar-acuse]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── POST /api/pld/avisos/:id/rechazar-sppld ───────────────────────────────────
// Registra el resultado negativo del envío manual al SPPLD: el SAT rechazó
// el aviso. Pasa el aviso a RECHAZADO_SPPLD, que es un estado inmutable
// (ESTADOS_INMUTABLES) — la corrección requiere un aviso modificatorio,
// funcionalidad todavía no implementada.
router.post('/avisos/:id/rechazar-sppld', requirePermisoPLD('puedePresentar'), async (req, res) => {
  try {
    const filtroScope = buildFiltroScope(req);
    const aviso = await AvisoPLD.findOne({ _id: req.params.id, ...filtroScope });
    if (!aviso) {
      return res.status(404).json({ mensaje: 'Aviso PLD no encontrado.' });
    }
    if (!ESTADOS_PERMITEN_REGISTRAR_ENVIO.includes(aviso.estado)) {
      return res.status(409).json({ mensaje: `No se puede registrar un rechazo desde el estado actual (${aviso.estado}). Debe estar en XML_GENERADO.` });
    }

    const nota = String(req.body.nota || '').trim();
    if (!nota) {
      return res.status(400).json({ mensaje: 'El motivo del rechazo es obligatorio.' });
    }

    const usuarioActual = req.user?.nombre || req.user?.id || 'sistema';
    aviso.registrarTransicion('RECHAZADO_SPPLD', 'RECHAZO_SPPLD', usuarioActual, nota);

    await aviso.save();
    return res.json({ registrado: true, aviso });
  } catch (err) {
    console.error('[pld/avisos/:id/rechazar-sppld]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── GET /api/pld/avisos/:id/descargar-acuse ───────────────────────────────────
// Descarga el PDF del acuse registrado con registrar-acuse.
router.get('/avisos/:id/descargar-acuse', requirePermisoPLD('puedeEditar'), async (req, res) => {
  try {
    const filtroScope = buildFiltroScope(req);
    const aviso = await AvisoPLD.findOne({ _id: req.params.id, ...filtroScope }).lean();
    if (!aviso || !aviso.acusePdfPath) {
      return res.status(404).json({ mensaje: 'Este aviso todavía no tiene un acuse registrado.' });
    }

    const rutaAbsoluta = path.join(__dirname, '..', aviso.acusePdfPath);
    if (!fs.existsSync(rutaAbsoluta)) {
      return res.status(404).json({ mensaje: 'El archivo del acuse ya no está disponible en el servidor.' });
    }

    return res.download(rutaAbsoluta, `acuse-${aviso.folioAvisoSAT || aviso._id}.pdf`);
  } catch (err) {
    console.error('[pld/avisos/:id/descargar-acuse]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  }
});

// ── GET /api/pld/manual ─────────────────────────────────────────────────────
// Manual de usuario de toda la sección PLD, en PDF. Contenido estático (ver
// Backend/pdf-templates/manualPLD.js) — no depende de ningún aviso ni
// escritura, así que no hay parámetros. Mismo patrón HTML→Puppeteer que ya
// usa routes/clientesGenerales.js. Content-Disposition "inline" (no
// "attachment") a propósito: el objetivo es que un solo clic lo abra en
// vista previa del navegador, con su botón de imprimir ya integrado — no
// forzar una descarga.
router.get('/manual', requirePermisoPLD('puedeEditar'), async (req, res) => {
  let browser;
  try {
    const html = generarHTMLManualPLD();

    browser = await puppeteer.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });
    // Márgenes reales de 25mm (2.5cm) en los cuatro lados — la plantilla
    // (manualPLD.js v2) ya no controla su propio espaciado con padding
    // interno por sección; el margen de página lo da Puppeteer y el CSS
    // asume una caja de contenido de 160mm x 247mm (A4 menos el margen).
    // displayHeaderFooter agrega numeración de página dentro de esa misma
    // banda de margen (no resta espacio adicional al contenido).
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '25mm', right: '25mm', bottom: '25mm', left: '25mm' },
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: `
        <div style="width:100%; font-size:8px; color:#94a3b8; text-align:center;
                    font-family: Arial, sans-serif; padding-bottom: 10mm;">
          Página <span class="pageNumber"></span> de <span class="totalPages"></span>
        </div>`,
    });

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="manual-modulo-pld.pdf"',
      'Content-Length': pdfBuffer.length,
    });
    return res.send(pdfBuffer);
  } catch (err) {
    console.error('[pld/manual]', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor.', error: err.message });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
});

module.exports = router;
