// Línea de tiempo del expediente de un cliente: junta, sin duplicar, todos los
// registros donde queda constancia de un movimiento (quién, cuándo y qué).
// Solo lee: no crea ni modifica nada.
const ExpedienteCambio = require('../models/ExpedienteCambio');
const ExpedienteDocumento = require('../models/ExpedienteDocumento');
const Presupuesto = require('../models/Presupuesto');
const PresupuestoVersion = require('../models/PresupuestoVersion');
const CustodiaEvento = require('../models/CustodiaEvento');
const Recibo = require('../models/Recibo');
const AvisoPLD = require('../models/AvisoPLD');
const Bitacora = require('../models/Bitacora');
const ClienteGeneral = require('../models/ClienteGeneral');
const EvaluacionRiesgo = require('../models/EvaluacionRiesgo');
const AlertaCliente = require('../models/AlertaCliente');
const { norm } = require('./consolidado');
const Escritura = require('../models/Escritura');
const Protocolito = require('../models/Protocolito');

// acciones de bitácora que ya aparecen desde su registro original
const YA_INCLUIDAS = ['CREAR_DATOS_GENERALES', 'EDITAR_DATOS_GENERALES', 'DIGITALIZAR_EXPEDIENTE', 'ANULAR_DOC_DIGITAL', 'GUARDAR_SOLICITANTE'];

const legible = (s) => {
  const t = String(s || '').replace(/_/g, ' ').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const pesos = (n) => `$${(Number(n) || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })}`;
const ETIQUETA_CAMBIO = { ALTA: 'Alta de datos', ACTUALIZACION: 'Edición de datos', BAJA: 'Baja', REACTIVACION: 'Reactivación' };

/**
 * @param {number} clienteId
 * @param {{tipo:'Escritura'|'Protocolito', control:number}[]} tramites trámites del cliente
 * @param {{confidencial?:boolean}} opciones incluye riesgo, alertas y avisos PLD (reservados por LFPIORPI)
 */
async function movimientosDeCliente(clienteId, tramites = [], { confidencial = false } = {}) {
  const escrituras = tramites.filter((t) => t.tipo === 'Escritura').map((t) => t.control);
  const protocolitos = tramites.filter((t) => t.tipo === 'Protocolito').map((t) => t.control);
  const porTramite = [
    ...(escrituras.length ? [{ tipoTramite: 'Escritura', control: { $in: escrituras } }] : []),
    ...(protocolitos.length ? [{ tipoTramite: 'Protocolito', control: { $in: protocolitos } }] : []),
  ];

  const presupuestos = await Presupuesto.find({ cliente: clienteId }).lean();
  const [cambios, documentos, versiones, custodia, recibos, avisos, bitacora, docsEscritura, docsProtocolito] = await Promise.all([
    ExpedienteCambio.find({ clienteId }).lean(),
    ExpedienteDocumento.find({ clienteId }).lean(),
    PresupuestoVersion.find({ $or: [{ presupuestoId: { $in: presupuestos.map((p) => p._id) } }, { 'versionAnterior.cliente': clienteId }] }).lean(),
    porTramite.length ? CustodiaEvento.find({ $or: porTramite }).lean() : [],
    porTramite.length ? Recibo.find({ $or: porTramite }).lean() : [],
    confidencial && escrituras.length ? AvisoPLD.find({ numeroControl: { $in: escrituras } }).select('numeroControl historialEstados').lean() : [],
    Bitacora.find({
      accion: { $nin: YA_INCLUIDAS },
      $or: [
        { clienteId },
        { entidad: 'Cliente', entidadId: clienteId },
        { entidad: 'Escritura', entidadId: { $in: escrituras } },
        { entidad: 'Protocolito', entidadId: { $in: protocolitos } },
        ...(confidencial ? [{ entidad: 'AvisoPLD', entidadId: { $in: escrituras } }] : []),
      ],
    }).lean(),
    Escritura.find({ numeroControl: { $in: escrituras } }).select('numeroControl createdAt createdBy').lean(),
    Protocolito.find({ numeroTramite: { $in: protocolitos } }).select('numeroTramite createdAt createdBy').lean(),
  ]);

  const movimientos = [];
  const agregar = (fecha, usuario, categoria, movimiento, detalle = '', extra = {}) => {
    if (fecha) movimientos.push({ fecha, usuario: usuario || 'No registrado', categoria, movimiento, detalle, ...extra });
  };

  for (const c of cambios) {
    agregar(c.createdAt, c.usuarioNombre, 'Datos', `${ETIQUETA_CAMBIO[c.tipo] || legible(c.tipo)} — ${c.personaNombre || ''}`,
      [c.motivo, c.detalle].filter(Boolean).join(': '), { cambios: c.cambios || [] });
  }
  for (const d of documentos) {
    const nombre = `${d.categoria}${d.personaNombre ? ` de ${d.personaNombre}` : ''} (${d.nombreOriginal})`;
    agregar(d.createdAt, d.subidoPorNombre, 'Documentos', 'Documento agregado', nombre);
    if (d.anulado) agregar(d.anuladoAt, d.anuladoPorNombre, 'Documentos', 'Documento anulado', `${nombre}. Motivo: ${d.anuladoMotivo || '—'}`);
  }
  for (const p of presupuestos) {
    agregar(p.createdAt || p.fecha, p.responsable, 'Presupuestos', 'Presupuesto creado', `${p.tipoTramite || ''} por ${pesos(p.totalPresupuesto)}`);
  }
  for (const v of versiones) {
    agregar(v.createdAt || v.fecha, v.modificadoPorNombre, 'Presupuestos', v.versionNueva ? 'Presupuesto editado' : 'Presupuesto eliminado',
      `${v.versionNueva ? `Total ${pesos(v.versionAnterior?.totalPresupuesto)} → ${pesos(v.versionNueva?.totalPresupuesto)}. ` : ''}Motivo: ${v.motivo || '—'}${v.solicitanteNombre ? ` (lo pidió ${v.solicitanteNombre})` : ''}`);
  }
  for (const e of custodia) {
    agregar(e.createdAt, e.deUsuarioNombre, 'Custodia', `${legible(e.accion)} — ${e.tipoTramite} #${e.control}`,
      [e.paraUsuarioNombre && `Para ${e.paraUsuarioNombre}`, e.notas].filter(Boolean).join('. '));
  }
  // recibos antiguos no guardaban quién los hizo: se toma de la bitácora
  const autores = new Map((await Bitacora.find({ accion: 'CREAR_RECIBO', entidadId: { $in: recibos.map((r) => r._id) } }).lean())
    .map((b) => [String(b.entidadId), b.usuarioNombre]));
  for (const r of recibos) {
    const nombre = `${r.tipoTramite} #${r.control} · abonado ${pesos(r.totalPagado)}`;
    agregar(r.createdAt, r.creadoPor || autores.get(String(r._id)), 'Recibos', 'Recibo generado', nombre);
    if (r.estatus === 'Cancelado') agregar(r.cancelacion?.fecha, r.cancelacion?.usuarioNombre, 'Recibos', 'Recibo cancelado', `${nombre}. Motivo: ${r.cancelacion?.motivo || '—'}`);
  }
  for (const a of avisos) {
    for (const h of a.historialEstados || []) {
      agregar(h.fecha, h.usuario || 'Sistema (automático)', 'Aviso PLD', `${legible(h.evento)} — Escritura #${a.numeroControl}`, h.nota || '');
    }
  }
  // recibos y avisos ya se listan desde su propio registro
  for (const b of bitacora) {
    if (b.entidad === 'Recibo' || (b.entidad === 'AvisoPLD' && !confidencial)) continue;
    agregar(b.createdAt, b.usuarioNombre, b.entidad === 'Cliente' ? 'Cliente' : b.entidad === 'AvisoPLD' ? 'Aviso PLD' : 'Trámites', legible(b.accion), b.detalle);
  }
  // trámites sin registro de alta en la bitácora (importados o anteriores a ella)
  const conAlta = new Set(bitacora.filter((b) => /^CREAR_(ESCRITURA|PROTOCOLITO)$/.test(b.accion)).map((b) => `${b.entidad}:${b.entidadId}`));
  const altas = [
    ...docsEscritura.map((e) => ['Escritura', e.numeroControl, e]),
    ...docsProtocolito.map((p) => ['Protocolito', p.numeroTramite, p]),
  ];
  for (const [tipo, control, doc] of altas) {
    if (!conAlta.has(`${tipo}:${control}`)) agregar(doc.createdAt, doc.createdBy, 'Trámites', `${tipo} #${control} registrada`);
  }

  if (confidencial) {
    const personas = await ClienteGeneral.find({ clienteId }).select('nombre_completo curp rfc').lean();
    const claves = personas.flatMap((p) => [
      p.curp && `CURP:${p.curp.trim().toUpperCase()}`, p.rfc && `RFC:${p.rfc.trim().toUpperCase()}`, p.nombre_completo && `NOMBRE:${norm(p.nombre_completo)}`,
    ].filter(Boolean));
    const [evaluaciones, alertas] = await Promise.all([
      EvaluacionRiesgo.find({ persona: { $in: claves } }).lean(),
      AlertaCliente.find({ persona: { $in: claves } }).lean(),
    ]);
    for (const e of evaluaciones) {
      agregar(e.createdAt, e.usuario, 'Riesgo', `Evaluación de riesgo (${legible(e.motivo)}) — ${e.nombre}`, `Grado: ${e.grado || 'incompleto'}${e.nota ? `. ${e.nota}` : ''}`);
    }
    for (const a of alertas) {
      agregar(a.createdAt, 'Sistema', 'Alertas', 'Alerta generada', a.mensaje);
      for (const h of a.historial || []) agregar(h.fecha, h.usuario, 'Alertas', `Alerta ${legible(h.accion).toLowerCase()}`, [a.mensaje, h.nota].filter(Boolean).join(' — '));
    }
  }

  return movimientos.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
}

module.exports = { movimientosDeCliente };
