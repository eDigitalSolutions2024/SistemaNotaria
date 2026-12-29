// Backend/utils/bitacoraAuto.js
// Red de seguridad de la bitácora: toda acción de esta lista que termine bien y que
// el módulo no haya anotado por su cuenta, se anota aquí. Así no se duplican renglones.
const jwt = require('jsonwebtoken');
const { registrar } = require('./bitacora');
const { contexto, datosEnviados } = require('./bitacoraCambios');
const Bitacora = require('../models/Bitacora');

const t = (v, max = 160) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const nota = (b, campo = 'notas') => (t(b?.[campo]) ? ` — ${t(b[campo])}` : '');
const lista = (v) => { try { return Array.isArray(v) ? v : JSON.parse(v || '[]'); } catch { return []; } };
const modelo = (nombre) => require(`../models/${nombre}`);
const aviso = (r) => (r?.aviso?.numeroControl ? `de la escritura #${r.aviso.numeroControl}` : 'PLD');
const tramite = (d) => (d ? `${t(d.cliente)} — ${t(d.tipoDocumento)}` : '');
const factura = (d) => (d?.numeroFactura ? `${t(d.numeroFactura)}` : '');

// Cada regla: [método, ruta sin /api, acción, módulo, describir, antes]
// describir({ m, b, r, antes, req }) devuelve el texto o { detalle, entidadId, clienteId }; null = no anotar.
// antes(m) lee el registro antes de que se borre.
const OID = '([a-f0-9]{24})';
const REGLAS = [
  // anuncios
  ['POST', '/anuncios', 'PUBLICAR_ANUNCIO', 'Anuncio', ({ b }) => `Publicó el anuncio "${t(b.titulo)}"${b.urgencia === 'URGENTE' ? ' (urgente)' : ''}${b.alcance === 'SEGMENTO' ? ' para un grupo' : ' para todos'}`],
  ['PATCH', `/anuncios/${OID}/desactivar`, 'DESACTIVAR_ANUNCIO', 'Anuncio', ({ m, r }) => ({ detalle: `Desactivó el anuncio "${t(r?.data?.titulo)}"`, entidadId: m[1] })],

  // beneficiarios
  ['POST', '/beneficiarios/cliente/(\\d+)', 'CREAR_BENEFICIARIO', 'Beneficiario', ({ m, b }) => ({ detalle: `Registró al beneficiario "${t(b.nombre)}" del cliente #${m[1]}`, clienteId: m[1] })],
  ['PUT', `/beneficiarios/${OID}`, 'ACTUALIZAR_BENEFICIARIO', 'Beneficiario', ({ m, r }) => ({ detalle: `Actualizó al beneficiario "${t(r?.nombre)}"`, entidadId: m[1], clienteId: r?.clienteId })],
  ['POST', `/beneficiarios/${OID}/baja`, 'BAJA_BENEFICIARIO', 'Beneficiario', ({ m, b, r }) => ({ detalle: `${b.reactivar ? 'Reactivó' : 'Dio de baja'} al beneficiario "${t(r?.nombre)}"${nota(b, 'motivo')}`, entidadId: m[1], clienteId: r?.clienteId })],

  // calendario
  ['POST', '/calendar/events', 'AGENDAR_CITA', 'CalendarioOutlook', async ({ b, r }) => {
    const sala = b.salaId && !b.isAllDay ? await modelo('Sala').findById(b.salaId).lean().catch(() => null) : null;
    const cuando = b.isAllDay ? `el ${t(b.start).slice(0, 10)} (todo el día)` : `el ${t(b.start).slice(0, 10)} de ${t(b.start).slice(11, 16)} a ${t(b.end).slice(11, 16)}`;
    return { detalle: `Agendó la cita "${t(b.subject)}" ${cuando}${sala ? ` en ${sala.nombre}` : ''}`, entidadId: r?.id };
  }],
  ['POST', '/calendar/connect-url', 'CONECTAR_OUTLOOK', 'CalendarioOutlook', () => 'Inició la conexión del calendario de Outlook'],
  ['POST', '/calendar/disconnect', 'DESCONECTAR_OUTLOOK', 'CalendarioOutlook', () => 'Desconectó el calendario de Outlook'],

  // gestiones especiales (Cervecería)
  ['POST', '/cerveceria/zip-soportes', 'DESCARGAR_SOPORTES', 'CerveceriaTramite', ({ b }) => `Descargó los soportes de ${lista(b.ids).length} trámite(s) de Cervecería`],
  ['POST', '/cerveceria/facturas', 'CREAR_FACTURA', 'CerveceriaFactura', ({ b, r }) => ({ detalle: `Registró la factura ${t(b.numeroFactura)} (Cervecería) con ${lista(b.tramiteIds).length} trámite(s)`, entidadId: r?._id })],
  ['DELETE', `/cerveceria/facturas/${OID}/acuse`, 'ELIMINAR_ACUSE_FACTURA', 'CerveceriaFactura', ({ m, r }) => ({ detalle: `Eliminó el acuse de la factura ${factura(r)} (Cervecería)`, entidadId: m[1] })],
  ['DELETE', `/cerveceria/facturas/${OID}`, 'ELIMINAR_FACTURA', 'CerveceriaFactura', ({ m, antes }) => ({ detalle: `Eliminó la factura ${factura(antes)} (Cervecería)`, entidadId: m[1] }), (m) => modelo('CerveceriaFactura').findById(m[1]).lean()],
  ['POST', '/cerveceria/import', 'IMPORTAR_CERVECERIA', 'CerveceriaTramite', ({ r }) => `Importó ${r?.insertadas ?? 0} trámite(s) de Cervecería desde Excel`],
  ['POST', '/cerveceria', 'CREAR_TRAMITE_CERVECERIA', 'CerveceriaTramite', ({ b, r }) => ({ detalle: `Registró el trámite de Cervecería ${tramite(b)}`, entidadId: r?._id })],
  ['PUT', `/cerveceria/${OID}`, 'EDITAR_TRAMITE_CERVECERIA', 'CerveceriaTramite', ({ m, r }) => ({ detalle: `Editó el trámite de Cervecería ${tramite(r)}`, entidadId: m[1] })],
  ['PATCH', `/cerveceria/${OID}/estatus`, 'ESTATUS_TRAMITE_CERVECERIA', 'CerveceriaTramite', ({ m, b, r }) => ({ detalle: `${b.hecho ? 'Marcó' : 'Desmarcó'} "${t(b.campo)}" en el trámite de Cervecería ${tramite(r)}`, entidadId: m[1] })],
  ['DELETE', `/cerveceria/${OID}`, 'ELIMINAR_TRAMITE_CERVECERIA', 'CerveceriaTramite', ({ m, antes }) => ({ detalle: `Eliminó el trámite de Cervecería ${tramite(antes)}`, entidadId: m[1] }), (m) => modelo('CerveceriaTramite').findById(m[1]).lean()],

  // datos generales
  ['POST', `/clientes-generales/${OID}/baja`, 'BAJA_DATOS_GENERALES', 'ClienteGeneral', ({ m, b }) => ({ detalle: `Dio de baja los datos generales${nota(b, 'motivo')}`, entidadId: m[1] })],
  ['POST', `/clientes-generales/${OID}/reactivar`, 'REACTIVAR_DATOS_GENERALES', 'ClienteGeneral', ({ m, b }) => ({ detalle: `Reactivó los datos generales${nota(b, 'motivo')}`, entidadId: m[1] })],

  // riesgo
  ['PUT', '/consolidado/modelo/borrador', 'GUARDAR_BORRADOR_MODELO', 'ModeloRiesgo', () => 'Guardó un borrador del modelo de riesgo'],
  ['DELETE', '/consolidado/modelo/borrador', 'DESCARTAR_BORRADOR_MODELO', 'ModeloRiesgo', () => 'Descartó el borrador del modelo de riesgo'],
  ['PUT', '/metodologia/borrador', 'GUARDAR_BORRADOR_METODOLOGIA', 'Metodologia', ({ r }) => `Guardó el borrador de la metodología de riesgos (versión ${r?.version ?? '?'})`],

  // custodia de documentos
  ...[['enviar', 'ENVIAR_DOCUMENTO', 'Envió'], ['recibir', 'RECIBIR_DOCUMENTO', 'Recibió'], ['entregar', 'ENTREGAR_DOCUMENTO', 'Entregó'], ['confirmar', 'CONFIRMAR_DOCUMENTO', 'Confirmó']]
    .map(([ruta, accion, verbo]) => ['POST', `/custodia/(\\w+)/(\\d+)/${ruta}`, accion, 'Custodia',
      ({ m, b }) => ({ detalle: `${verbo} el expediente de ${m[1]} #${m[2]}${nota(b)}`, entidadId: Number(m[2]) })]),

  // folios y volúmenes
  ['PATCH', '/(escrituras|protocolito)/config', 'CONFIGURAR_MODULO', 'Configuracion', ({ m, b }) => `${typeof b.habilitado === 'boolean' ? `${b.habilitado ? 'Habilitó' : 'Deshabilitó'} el módulo` : 'Cambió las alertas de volumen'} de ${m[1].toLowerCase() === 'escrituras' ? 'Escrituras' : 'Protocolito'}`],
  ['POST', '/escrituras/brincar-volumen', 'BRINCAR_VOLUMEN', 'Escritura', ({ b }) => `Saltó al siguiente volumen de Escrituras${nota(b, 'motivo')}`],

  // expediente digital
  ['POST', '/expediente-digital/cliente/(\\d+)', 'DIGITALIZAR_EXPEDIENTE', 'Cliente', ({ m, req }) => ({ detalle: `Subió ${req.files?.length || 0} documento(s) al expediente del cliente #${m[1]}`, entidadId: Number(m[1]), clienteId: m[1] })],
  ['POST', '/expediente-digital/(\\d+)', 'DIGITALIZAR_EXPEDIENTE', 'ExpedienteDocumento', ({ m, req }) => ({ detalle: `Subió ${req.files?.length || 0} documento(s) al trámite #${m[1]}`, entidadId: Number(m[1]) })],
  ['POST', `/expediente-digital/(\\d+)/archivo/${OID}/anular`, 'ANULAR_DOC_DIGITAL', 'ExpedienteDocumento', ({ m, b }) => ({ detalle: `Anuló un documento del trámite #${m[1]}${nota(b, 'motivo')}`, entidadId: Number(m[1]) })],

  // catálogos
  ['POST', '/gestion-especial-modulos', 'CREAR_MODULO_ESPECIAL', 'GestionEspecial', ({ b }) => `Creó la gestión especial "${t(b.nombre)}"`],
  ['PATCH', `/gestion-especial-modulos/${OID}`, 'EDITAR_MODULO_ESPECIAL', 'GestionEspecial', ({ m, r }) => ({ detalle: `Editó la gestión especial "${t(r?.nombre)}"${r?.activo === false ? ' (desactivada)' : ''}`, entidadId: m[1] })],
  ['POST', '/plantillas/migrar', 'MIGRAR_PLANTILLAS', 'Plantilla', ({ r }) => `Cargó las plantillas de documentos (${r?.exitosos ?? 0} de ${r?.total ?? 0})`],

  // avisos PLD
  ['POST', '/pld/detectar/(\\d+)', 'CREAR_AVISO_PLD', 'AvisoPLD', ({ m, r }) => (r?.creado ? `Se generó el aviso PLD de la escritura #${m[1]}` : null)],
  ['PUT', `/pld/avisos/${OID}/comparecientes`, 'EDITAR_AVISO_PLD', 'AvisoPLD', ({ m, r }) => ({ detalle: `Guardó los comparecientes del aviso ${aviso(r)}`, entidadId: m[1] })],
  ['POST', `/pld/avisos/${OID}/beneficiarios`, 'EDITAR_AVISO_PLD', 'AvisoPLD', ({ m, r }) => ({ detalle: `Guardó los beneficiarios del aviso ${aviso(r)}`, entidadId: m[1] })],
  ['PUT', `/pld/avisos/${OID}/actividad`, 'EDITAR_AVISO_PLD', 'AvisoPLD', ({ m, r }) => ({ detalle: `Guardó los datos de la actividad del aviso ${aviso(r)}`, entidadId: m[1] })],
  ['POST', `/pld/avisos/${OID}/generar-xml`, 'GENERAR_XML_PLD', 'AvisoPLD', ({ m, r }) => ({ detalle: `Generó el XML del aviso PLD (versión ${r?.version ?? '?'})`, entidadId: m[1] })],
  ['POST', `/pld/avisos/${OID}/registrar-acuse`, 'REGISTRAR_ACUSE_PLD', 'AvisoPLD', ({ m, b, r }) => ({ detalle: `Registró el acuse ${t(b.folioAvisoSAT)} del aviso ${aviso(r)}`, entidadId: m[1] })],
  ['POST', `/pld/avisos/${OID}/rechazar-sppld`, 'RECHAZO_PLD', 'AvisoPLD', ({ m, b, r }) => ({ detalle: `Marcó como rechazado el aviso ${aviso(r)}${nota(b, 'nota')}`, entidadId: m[1] })],

  // recibos ligados a trámites
  ['POST', '/recibos/link', 'VINCULAR_RECIBO', 'Recibo', ({ b }) => ({ detalle: `Vinculó un recibo al trámite #${t(b.control)}`, entidadId: b.reciboId })],
  ['POST', '/recibos/link/bulk', 'VINCULAR_RECIBO', 'Recibo', ({ b }) => ({ detalle: `Vinculó un recibo a los trámites ${lista(b.controls).map((c) => `#${c}`).join(', ')}`, entidadId: b.reciboId })],
  ['DELETE', '/recibos/link', 'DESVINCULAR_RECIBO', 'Recibo', ({ b }) => ({ detalle: `Desvinculó un recibo del trámite #${t(b.control)}`, entidadId: b.reciboId })],
].map(([metodo, ruta, accion, entidad, describir, antes]) => ({ metodo, rx: new RegExp(`^/api${ruta}/?$`, 'i'), accion, entidad, describir, antes }));

function usuarioDelToken(req) {
  const token = String(req.headers.authorization || '').replace(/^bearer\s+/i, '').trim();
  if (!token) return null;
  try { return jwt.verify(token, process.env.JWT_SECRET || 'dev_secret'); } catch { return null; }
}

// Consultas y descargas que también se anotan (quién vio qué).
const nombreDoc = (id) => modelo('ExpedienteDocumento').findById(id).select('nombreOriginal categoria').lean().catch(() => null);
const verDocumento = async ({ m, req }) => {
  const d = await nombreDoc(m[2]);
  return {
    accion: req.query?.descargar ? 'DESCARGAR_DOCUMENTO' : 'VER_DOCUMENTO',
    detalle: `${req.query?.descargar ? 'Descargó' : 'Abrió'} el documento "${t(d?.nombreOriginal)}" (${t(d?.categoria)})`,
    entidadId: Number(m[1]),
  };
};
const exporto = (que) => ({ req }) => {
  const filtros = Object.entries(req.query || {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(', ');
  return { detalle: `Descargó el Excel de ${que}${filtros ? ` (${t(filtros)})` : ''}` };
};
const consultas = new Map(); // para no repetir la misma consulta de expediente cada que se recarga
const CONSULTAS = [
  [`/expediente-digital/cliente/(\\d+)/archivo/${OID}`, 'VER_DOCUMENTO', 'ExpedienteDocumento', verDocumento],
  [`/expediente-digital/(\\d+)/archivo/${OID}`, 'VER_DOCUMENTO', 'ExpedienteDocumento', verDocumento],
  ['/expediente-digital/cliente/(\\d+)', 'CONSULTAR_EXPEDIENTE', 'Cliente', async ({ m, req }) => {
    const llave = `${req.usuarioBitacora.id}:${m[1]}`;
    if (Date.now() - (consultas.get(llave) || 0) < 10 * 60 * 1000) return null;
    consultas.set(llave, Date.now());
    const c = await modelo('Cliente').findById(Number(m[1])).select('nombre').lean().catch(() => null);
    return { detalle: `Abrió el expediente de ${t(c?.nombre) || `cliente #${m[1]}`}`, entidadId: Number(m[1]), clienteId: m[1] };
  }],
  ['/clientes-generales/pdf/(\\d+)', 'DESCARGAR_GENERALES', 'ClienteGeneral', ({ m }) => ({ detalle: `Descargó el PDF de datos generales del cliente #${m[1]}`, clienteId: m[1] })],
  ['/recibos/export', 'EXPORTAR_RECIBOS', 'Recibo', exporto('recibos')],
  ['/protocolito/export', 'EXPORTAR_PROTOCOLITO', 'Protocolito', exporto('Protocolito')],
  ['/escrituras/export', 'EXPORTAR_ESCRITURAS', 'Escritura', exporto('Escrituras')],
  ['/cerveceria/export', 'EXPORTAR_CERVECERIA', 'CerveceriaTramite', exporto('gestiones especiales')],
].map(([ruta, accion, entidad, describir]) => ({ rx: new RegExp(`^/api${ruta}/?$`, 'i'), accion, entidad, describir }));

function anotarConsulta(req, res) {
  const ruta = req.originalUrl.split('?')[0];
  const regla = CONSULTAS.find((x) => x.rx.test(ruta));
  if (!regla) return;
  req.usuarioBitacora = usuarioDelToken(req);
  if (!req.usuarioBitacora) return;
  res.on('finish', async () => {
    try {
      if (req.bitacoraAnotada || res.statusCode >= 400) return;
      const d = await regla.describir({ m: ruta.match(regla.rx), req });
      if (d) await registrar(req, { accion: regla.accion, entidad: regla.entidad, ...d });
    } catch (e) {
      console.error('BITACORA CONSULTA:', e.message);
    }
  });
}

// Al movimiento anotado se le agrega qué cambió; si nada lo anotó, se anota ahora.
async function completar(req, ctx) {
  const cambios = ctx.cambios;
  const datos = datosEnviados(req);
  if (ctx.recortado) cambios.push({ modelo: '', registro: '', tipo: 'modificó', campo: 'Hay más cambios de los que se muestran', antes: '', despues: '' });
  if (!req.bitacoraIds?.length) {
    if (!cambios.length || !req.usuarioBitacora) return;
    const [primero] = cambios;
    await registrar(req, { accion: 'CAMBIO_DATOS', entidad: primero.modelo, entidadId: primero.registro, detalle: `${primero.tipo[0].toUpperCase()}${primero.tipo.slice(1)} información` });
  }
  if (req.bitacoraIds?.length && (cambios.length || datos.length)) {
    await Bitacora.updateOne({ _id: req.bitacoraIds[0] }, { $set: { ...(cambios.length ? { cambios } : {}), ...(datos.length ? { datos } : {}) } });
  }
}

async function bitacoraAuto(req, res, next) {
  if (req.method === 'GET') { anotarConsulta(req, res); return next(); }
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const ctx = { cambios: [] };
  req.usuarioBitacora = usuarioDelToken(req);
  const ruta = req.originalUrl.split('?')[0];
  const regla = REGLAS.find((x) => x.metodo === req.method && x.rx.test(ruta));
  const m = regla ? ruta.match(regla.rx) : null;
  const antes = regla?.antes ? await Promise.resolve(regla.antes(m)).catch(() => null) : null;

  let respuesta = null;
  const enviar = res.json.bind(res);
  res.json = (cuerpo) => { respuesta = cuerpo; return enviar(cuerpo); };

  const anotar = async () => {
      if (req.bitacoraAnotada) return; // el módulo ya la anotó
      // intento de hacer algo para lo que no se tiene permiso
      if (res.statusCode === 403 && req.usuarioBitacora) {
        await registrar(req, { accion: 'ACCESO_DENEGADO', entidad: 'Sistema', detalle: `Intentó una acción sin permiso: ${req.method} ${ruta.replace(/^\/api\//i, '')}` });
        return;
      }
      if (!regla || res.statusCode >= 400) return;
      const d = await regla.describir({ m, b: req.body || {}, r: respuesta, antes, req });
      if (!d) return;
      await registrar(req, { accion: regla.accion, entidad: regla.entidad, ...(typeof d === 'string' ? { detalle: d } : d) });
  };
  res.on('finish', async () => {
    try {
      await anotar();
      if (res.statusCode < 400) await completar(req, ctx);
    } catch (e) {
      console.error('BITACORA AUTO:', e.message);
    }
  });
  return contexto.run(ctx, next);
}

module.exports = { bitacoraAuto, REGLAS };
