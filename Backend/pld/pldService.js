'use strict';

/**
 * pldService — único punto de entrada del módulo PLD hacia el exterior.
 *
 * Toda la lógica LFPIORPI (detección, umbrales, creación de AvisoPLD,
 * transiciones de estado, historial) permanece aquí.
 *
 * API pública:
 *   processEscritura(escrituraId, usuarioId)   → Promise<void>
 *   cancelByEscritura(escrituraId, usuarioId)  → Promise<void>
 *
 * Reutilizable desde escrituras, importaciones masivas, jobs y scripts
 * sin acoplarse al evento que lo invoca.
 * Ambas funciones capturan errores internamente y nunca lanzan al llamador.
 */

const Escritura      = require('../models/Escritura');
const AvisoPLD       = require('../models/AvisoPLD');
const { detectarObligacion } = require('./detectorObligacion');
const { ESTADOS_COMPLETABLES, personasDeAviso, completarPersonas } = require('./avisoPersonas');
const { montoDe, manualVigente, deteccionManual, deteccionDe } = require('./clasificacion');

// ── Constantes ────────────────────────────────────────────────────────────────

const RE_PLACEHOLDER = /^(por definir|—|-{1,3}|pendiente|sin definir|s\/d)$/i;

// Estados en los que una actualización de Escritura NO debe modificar el aviso
const ESTADOS_INMUTABLES = ['PRESENTADO', 'CANCELADO', 'RECHAZADO_SPPLD'];

// ── Helpers internos ──────────────────────────────────────────────────────────

function generarReferenciaOperador(anio, numeroControl) {
  return `NOT-${anio}-${String(numeroControl).padStart(5, '0')}`;
}

function resolverEstadoInicial(deteccion) {
  if (!deteccion.aplica) return 'NO_APLICA';
  if (deteccion.portal === 'DECLARANOT') return 'PENDIENTE_DECLARANOT';
  return 'PENDIENTE';
}

function calcularFechaConservacion(fechaOperacion) {
  if (!fechaOperacion) return undefined;
  const fe = new Date(fechaOperacion);
  fe.setFullYear(fe.getFullYear() + 10);
  return fe;
}

// ── Operaciones sobre AvisoPLD ────────────────────────────────────────────────

async function _crearAviso(escritura, deteccion, usuarioId) {
  const estadoInicial = resolverEstadoInicial(deteccion);
  const anio = escritura.fecha
    ? new Date(escritura.fecha).getUTCFullYear()
    : new Date().getUTCFullYear();

  const aviso = new AvisoPLD({
    escrituraId:     escritura._id,
    numeroControl:   escritura.numeroControl,
    numeroEscritura: escritura.numeroControl,
    tipoAviso:       'ORDINARIO',

    incisoLegal:          deteccion.incisoLegal,
    tipoFEP:              deteccion.tipoFEP,
    descripcionActividad: deteccion.actividad?.nombre,
    confianzaDeteccion:   deteccion.confianza,
    portal:               deteccion.portal,

    monto:           null,
    montoPrellenado: montoDe(escritura),

    fechaOperacion:   escritura.fecha,
    fechaVencimiento: deteccion.fechaVencimiento,

    referenciaOperador: generarReferenciaOperador(anio, escritura.numeroControl),

    estado: estadoInicial,
    historialEstados: [{
      estadoDesde: 'NINGUNO',
      estadoHasta: estadoInicial,
      evento:      'DETECCION_AUTOMATICA',
      fecha:       new Date(),
      usuario:     usuarioId,
      nota:        deteccion.razon,
    }],

    ...(await personasDeAviso(escritura)),

    fechaExpiracionConservacion: calcularFechaConservacion(escritura.fecha),
    noAplicaRazon: deteccion.aplica ? undefined : deteccion.razon,
    justificacion:  deteccion.razon,

    abogado:   escritura.abogado,
    createdBy: usuarioId,
    updatedBy: usuarioId,
  });

  await aviso.save();
}

async function _actualizarAviso(aviso, escritura, deteccionNueva, usuarioId) {
  const deteccion = aviso.porAcumulacion?.alertaId
    ? { ...deteccionNueva, aplica: true, fechaVencimiento: aviso.fechaVencimiento }
    : deteccionNueva;
  const estadoObjetivo       = resolverEstadoInicial(deteccion);
  const montoPrellenadoNuevo = montoDe(escritura);

  // Idempotency early-exit: si ningún campo relevante cambió y el estado objetivo
  // es el mismo, no hay nada que persistir; se omite el save.
  const sinCambios =
    aviso.incisoLegal     === deteccion.incisoLegal     &&
    aviso.tipoFEP         === deteccion.tipoFEP         &&
    aviso.portal          === deteccion.portal           &&
    aviso.montoPrellenado === montoPrellenadoNuevo       &&
    aviso.abogado         === escritura.abogado          &&
    aviso.estado          === estadoObjetivo;
  if (sinCambios) return;

  aviso.incisoLegal          = deteccion.incisoLegal;
  aviso.tipoFEP              = deteccion.tipoFEP;
  aviso.descripcionActividad = deteccion.actividad?.nombre;
  // si el trámite cambió, la clasificación a mano ya no corresponde
  if (aviso.clasificacionManual && !manualVigente(escritura, aviso)) aviso.clasificacionManual = null;
  aviso.confianzaDeteccion   = aviso.clasificacionManual ? 'MANUAL' : deteccion.confianza;
  aviso.portal               = deteccion.portal;
  aviso.fechaVencimiento     = deteccion.fechaVencimiento;
  aviso.montoPrellenado      = montoPrellenadoNuevo;
  aviso.abogado              = escritura.abogado;
  aviso.updatedBy            = usuarioId;

  if (escritura.fecha) {
    aviso.fechaOperacion              = escritura.fecha;
    aviso.fechaExpiracionConservacion = calcularFechaConservacion(escritura.fecha);
  }

  if (aviso.estado !== estadoObjetivo) {
    aviso.registrarTransicion(estadoObjetivo, 'ESCRITURA_ACTUALIZADA', usuarioId, deteccion.razon);
  } else {
    aviso.historialEstados.push({
      estadoDesde: aviso.estado,
      estadoHasta: aviso.estado,
      evento:      'DATOS_ACTUALIZADOS',
      fecha:       new Date(),
      usuario:     usuarioId,
      nota:        deteccion.razon,
    });
  }

  await aviso.save();
}

// ── API pública ───────────────────────────────────────────────────────────────

/**
 * Evalúa y sincroniza el AvisoPLD para una Escritura creada o actualizada.
 * Reutilizable desde escrituras, importaciones, jobs y scripts.
 *
 * Garantía de idempotencia — puede invocarse N veces con el mismo escrituraId
 * sin efectos adicionales. Árbol de decisión:
 *
 *   1. Escritura no existe o tipoTramite es placeholder → no-op
 *   2. No existe aviso ORDINARIO para esta escritura:
 *      a. Obligación aplica o confianza=REQUIERE_REVISION → crea UN AvisoPLD
 *      b. No aplica con certeza → no-op (ausencia de aviso es el estado correcto)
 *   3. Ya existe un aviso ORDINARIO:
 *      a. Estado inmutable (PRESENTADO/CANCELADO/RECHAZADO_SPPLD) → no-op
 *      b. Ningún campo relevante cambió y estado objetivo igual → no-op (sin DB write)
 *      c. Cambios en campos, estado objetivo igual → actualiza + DATOS_ACTUALIZADOS
 *      d. Estado objetivo distinto → transición + ESCRITURA_ACTUALIZADA
 *
 * El índice único parcial { escrituraId } con partialFilter tipoAviso='ORDINARIO'
 * actúa como red de seguridad ante condiciones de carrera concurrentes (E11000).
 *
 * @param {string|import('mongoose').Types.ObjectId} escrituraId
 * @param {string} [usuarioId='sistema']
 */
async function processEscritura(escrituraId, usuarioId = 'sistema') {
  try {
    const escritura = await Escritura.findById(escrituraId).lean();
    if (!escritura) return;

    if (RE_PLACEHOLDER.test(String(escritura.tipoTramite || '').trim())) return;

    const aviso = await AvisoPLD.findOne({
      escrituraId: escritura._id,
      tipoAviso:   'ORDINARIO',
    });

    const deteccion = deteccionDe(escritura, aviso);

    if (!aviso) {
      if (deteccion.aplica || deteccion.confianza === 'REQUIERE_REVISION') {
        await _crearAviso(escritura, deteccion, usuarioId);
      }
      return;
    }

    if (ESTADOS_INMUTABLES.includes(aviso.estado)) return;

    await _actualizarAviso(aviso, escritura, deteccion, usuarioId);
    await completarPersonas(aviso, escritura, usuarioId);
  } catch (err) {
    if (err.code === 11000) {
      // Race condition: dos invocaciones concurrentes intentaron crear el aviso al mismo
      // tiempo. El índice único lo previno; la segunda llamada se descarta con seguridad.
      return;
    }
    console.error('[pldService/process] escrituraId=%s usuario=%s error=%s',
      escrituraId, usuarioId, err.message);
  }
}

/**
 * Cancela el AvisoPLD vinculado a una Escritura eliminada.
 * Reutilizable desde escrituras, importaciones, jobs y scripts.
 *
 * @param {string|import('mongoose').Types.ObjectId} escrituraId
 * @param {string} [usuarioId='sistema']
 */
async function cancelByEscritura(escrituraId, usuarioId = 'sistema') {
  try {
    const aviso = await AvisoPLD.findOne({
      escrituraId,
      tipoAviso: 'ORDINARIO',
    });
    if (!aviso) return;

    if (aviso.estado === 'CANCELADO') return;

    if (aviso.estado === 'PRESENTADO') {
      aviso.historialEstados.push({
        estadoDesde: 'PRESENTADO',
        estadoHasta: 'PRESENTADO',
        evento:      'ALERTA_ESCRITURA_ELIMINADA',
        fecha:       new Date(),
        usuario:     usuarioId,
        nota:        'Escritura eliminada del sistema. El aviso ya fue presentado al SAT — requiere acción manual.',
      });
      await aviso.save();
      return;
    }

    aviso.registrarTransicion(
      'CANCELADO',
      'ESCRITURA_ELIMINADA',
      usuarioId,
      'Escritura eliminada del sistema notarial.'
    );
    await aviso.save();
  } catch (err) {
    console.error('[pldService/cancel] escrituraId=%s usuario=%s error=%s',
      escrituraId, usuarioId, err.message);
  }
}

/**
 * Deja como pendiente el aviso de una Escritura que, sumada a otras del mismo
 * cliente, alcanzó el umbral (art. 24 Bis 1). Crea el aviso si no existía.
 * @returns {Promise<{ generado: boolean, estado: string }>}
 */
async function marcarPorAcumulacion(numeroControl, { alertaId, total, umbral, fechaVencimiento, nota, usuario }) {
  const escritura = await Escritura.findOne({ numeroControl }).lean();
  if (!escritura) return { generado: false, estado: 'Escritura no encontrada' };

  const filtro = { escrituraId: escritura._id, tipoAviso: 'ORDINARIO' };
  let aviso = await AvisoPLD.findOne(filtro);
  if (!aviso) {
    await _crearAviso(escritura, detectarObligacion(escritura), usuario);
    aviso = await AvisoPLD.findOne(filtro);
  }
  // Los que ya están en trámite, presentados o cancelados no se tocan.
  if (aviso.estado !== 'NO_APLICA') return { generado: false, estado: aviso.estado };

  aviso.registrarTransicion(aviso.portal === 'DECLARANOT' ? 'PENDIENTE_DECLARANOT' : 'PENDIENTE', 'ACUMULACION', usuario, nota);
  aviso.porAcumulacion   = { alertaId, total, umbral, fecha: new Date() };
  aviso.fechaVencimiento = fechaVencimiento;
  aviso.justificacion    = nota;
  aviso.noAplicaRazon    = undefined;
  aviso.updatedBy        = usuario;
  await aviso.save();
  return { generado: true, estado: aviso.estado };
}

/**
 * Al capturar datos generales: lleva a los avisos las personas que les falten.
 * Con clienteId, solo los de ese cliente.
 */
async function completarAvisos(clienteId) {
  const filtro = { estado: { $in: ESTADOS_COMPLETABLES }, tipoAviso: 'ORDINARIO' };
  if (clienteId) {
    const ids = await Escritura.find({ $or: [{ clienteId }, { cliente: String(clienteId) }] }).distinct('_id');
    filtro.escrituraId = { $in: ids };
  }
  for (const aviso of await AvisoPLD.find(filtro)) {
    try {
      const escritura = await Escritura.findById(aviso.escrituraId).lean();
      if (escritura) await completarPersonas(aviso, escritura, 'sistema');
    } catch (err) {
      console.error('[pldService/completar] aviso=%s error=%s', aviso._id, err.message);
    }
  }
}

/**
 * Fija a mano la actividad de un aviso, o que no es vulnerable.
 */
async function clasificarAviso(aviso, escritura, { inciso, motivo, usuario }) {
  const manual = { inciso, motivo, usuario, fecha: new Date(), tramite: String(escritura.tipoTramite || '') };
  const d = deteccionManual(escritura, manual);
  aviso.clasificacionManual  = manual;
  aviso.incisoLegal          = d.incisoLegal;
  aviso.tipoFEP              = d.tipoFEP;
  aviso.descripcionActividad = d.actividad?.nombre || 'No es actividad vulnerable';
  aviso.portal               = d.portal;
  aviso.confianzaDeteccion   = 'MANUAL';
  aviso.montoPrellenado      = montoDe(escritura);
  aviso.justificacion        = d.razon;
  aviso.noAplicaRazon        = d.aplica ? undefined : d.razon;
  aviso.updatedBy            = usuario;
  const estado = resolverEstadoInicial(d);
  if (aviso.estado !== estado) aviso.registrarTransicion(estado, 'CLASIFICACION_MANUAL', usuario, d.razon);
  else aviso.historialEstados.push({ estadoDesde: estado, estadoHasta: estado, evento: 'CLASIFICACION_MANUAL', fecha: new Date(), usuario, nota: d.razon });
  await aviso.save();
  await completarPersonas(aviso, escritura, usuario);
  return aviso;
}

module.exports = { processEscritura, cancelByEscritura, marcarPorAcumulacion, completarAvisos, clasificarAviso };
