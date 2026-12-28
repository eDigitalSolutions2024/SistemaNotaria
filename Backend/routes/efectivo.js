// Backend/routes/efectivo.js  (/api/efectivo)
// Fracc. VI: pago de la operación en cada escritura, declaración para firma y
// registro de pagos en efectivo o metales preciosos.
const express = require('express');
const ExcelJS = require('exceljs');
const puppeteer = require('puppeteer');
const router = express.Router();

const auth = require('../middleware/auth');
const Escritura = require('../models/Escritura');
const AvisoPLD = require('../models/AvisoPLD');
const Recibo = require('../models/Recibo');
const ClienteGeneral = require('../models/ClienteGeneral');
const { rolDe } = require('../utils/accesoExpediente');
const coincide = require('../utils/coincide');
const { registrar } = require('../utils/bitacora');
const { FORMAS_PAGO, textoPagos } = require('../utils/formasPago');
const { CATEGORIAS, EN_EFECTIVO, evaluarPago, mensajeProhibido, leerPago } = require('../utils/efectivo');
const { detectarObligacion } = require('../pld/detectorObligacion');
const { ACTIVIDADES_PLD } = require('../pld/umbrales');
const generarHTMLDeclaracionPago = require('../pdf-templates/generarHTMLDeclaracionPago');
const { sincronizarAlertas } = require('../utils/consolidado');
const { processEscritura } = require('../pld/pldService');

router.use(auth);
const permitir = (...roles) => (req, res, next) => (roles.includes(rolDe(req.user)) ? next() : res.status(403).json({ message: 'Sin permiso.' }));
const captura = permitir('ADMIN', 'ABOGADO', 'ASISTENTE', 'RECEPCION');
const consulta = permitir('ADMIN'); // registro completo: solo el administrador

// La escritura con lo que se necesita para evaluarla.
async function actoDe(e) {
  const avisos = await AvisoPLD.find({ escrituraId: e._id }).select('estado tipoAviso incisoLegal monto montoPrellenado clasificacionManual').lean();
  const aviso = avisos.filter((a) => a.estado !== 'CANCELADO' && a.tipoAviso !== 'MODIFICATORIO').pop();
  const actividad = aviso?.clasificacionManual?.inciso === 'NO_APLICA' ? null
    : ACTIVIDADES_PLD.find((x) => x.id === aviso?.incisoLegal) || detectarObligacion({ tipoTramite: e.tipoTramite, fecha: e.fecha }).actividad;
  return {
    tramite: e.tipoTramite, fecha: e.fecha, inciso: actividad?.id || '',
    monto: [aviso?.monto, aviso?.montoPrellenado, e.valorAvaluo].find((m) => m > 0) ?? null,
    formas: e.formasPagoOperacion || [], pago: e.pagoOperacion,
  };
}

// Cambiar qué se transmite puede quitar el límite de efectivo: solo el administrador.
async function respuesta(e, req) {
  const r = evaluarPago(await actoDe(e));
  return {
    puedeCambiarCategoria: rolDe(req.user) === 'ADMIN',
    pago: e.pagoOperacion || null,
    evaluacion: { ...r, mensajeProhibido: r.prohibido ? mensajeProhibido(r) : '' },
    categorias: Object.fromEntries(Object.entries(CATEGORIAS).map(([k, v]) => [k, v.nombre])),
  };
}

router.get('/escritura/:id', captura, async (req, res) => {
  try {
    const e = await Escritura.findById(req.params.id).lean();
    if (!e) return res.status(404).json({ message: 'Escritura no encontrada.' });
    res.json(await respuesta(e, req));
  } catch (error) {
    console.error('Pago de la operación:', error);
    res.status(500).json({ message: 'Error al consultar el pago.' });
  }
});

// Cambiar lo ya capturado exige motivo y deja lo anterior en el historial.
router.put('/escritura/:id', captura, async (req, res) => {
  try {
    const { pago, error } = leerPago(req.body);
    if (error) return res.status(400).json({ message: error });
    const e = await Escritura.findById(req.params.id).lean();
    if (!e) return res.status(404).json({ message: 'Escritura no encontrada.' });
    const previo = e.pagoOperacion;
    if (rolDe(req.user) !== 'ADMIN') {
      if (pago.categoria && pago.categoria !== previo?.categoria) {
        return res.status(403).json({ message: 'Solo el administrador puede cambiar «Qué se transmite».' });
      }
      pago.categoria = previo?.categoria || '';
    }
    const motivo = String(req.body?.motivo || '').trim().slice(0, 300);
    if (previo?.pagos?.length && !motivo) return res.status(400).json({ message: 'Escriba el motivo del cambio.' });

    const usuario = req.user?.nombre || '';
    const { historial = [], ...anterior } = previo || {};
    const nuevo = {
      ...pago, capturadoPor: usuario, capturadoEn: new Date(),
      historial: previo ? [...historial, { fecha: new Date(), usuario, motivo, anterior }] : [],
    };
    await Escritura.updateOne(
      { _id: e._id },
      { $set: { pagoOperacion: nuevo, formasPagoOperacion: [...new Set(pago.pagos.map((p) => p.forma))] } },
    );
    await registrar(req, {
      accion: 'CAPTURAR_PAGO_OPERACION', entidad: 'Escritura', entidadId: e.numeroControl,
      detalle: `Escritura #${e.numeroControl}: ${textoPagos(pago.pagos) || 'sin pagos'}${motivo ? ` — ${motivo}` : ''}`,
    });
    await processEscritura(e._id, usuario); // el aviso toma el precio capturado
    await sincronizarAlertas(); // la alerta aparece o desaparece de inmediato
    res.json(await respuesta(await Escritura.findById(e._id).lean(), req));
  } catch (error) {
    console.error('Guardar pago de la operación:', error);
    res.status(500).json({ message: 'Error al guardar el pago.' });
  }
});

router.get('/escritura/:id/declaracion', captura, async (req, res) => {
  let browser;
  try {
    const e = await Escritura.findById(req.params.id).lean();
    if (!e) return res.status(404).json({ message: 'Escritura no encontrada.' });
    const acto = await actoDe(e);
    const r = evaluarPago(acto);
    if (!e.pagoOperacion?.pagos?.length) return res.status(409).json({ message: 'Primero guarde la forma de pago.' });
    if (r.prohibido) return res.status(409).json({ message: 'No se puede generar: el pago en efectivo está prohibido para esta operación.' });
    const clienteId = e.clienteId ?? (/^\d+$/.test(String(e.cliente || '').trim()) ? Number(e.cliente) : null);
    const registros = clienteId == null ? [] : await ClienteGeneral.find({ clienteId, dado_de_baja: { $ne: true }, rol: { $ne: 'Testigo' } }).select('nombre_completo').lean();
    browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    const page = await browser.newPage();
    await page.setContent(generarHTMLDeclaracionPago({ escritura: e, pago: e.pagoOperacion, valor: r.valor, firmantes: registros.map((x) => x.nombre_completo) }), { waitUntil: 'networkidle0' });
    const pdf = await page.pdf({ format: 'A4', printBackground: true, margin: { top: '18mm', right: '15mm', bottom: '18mm', left: '15mm' } });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="declaracion-pago-${e.numeroControl}.pdf"` });
    res.end(pdf);
  } catch (error) {
    console.error('Declaración de pago:', error);
    res.status(500).json({ message: 'Error al generar la declaración.' });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
});

/* ── Registro de efectivo y metales ── */

const diaISO = (v) => (v ? new Date(v).toISOString().slice(0, 10) : '');

async function registro(req) {
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(req.query.desde || '') ? req.query.desde : '';
  const hasta = /^\d{4}-\d{2}-\d{2}$/.test(req.query.hasta || '') ? req.query.hasta : '';
  const enRango = (f) => (!desde || f >= desde) && (!hasta || f <= hasta);

  const filas = [];
  const escrituras = await Escritura.find({ formasPagoOperacion: { $in: EN_EFECTIVO }, 'foliosCancelados.cancelado': { $ne: true } }).lean();
  for (const e of escrituras) {
    const r = evaluarPago(await actoDe(e));
    const enEfectivo = (e.pagoOperacion?.pagos || []).filter((p) => EN_EFECTIVO.includes(p.forma));
    // capturas sin montos: un renglón por forma
    const lista = enEfectivo.length ? enEfectivo : e.formasPagoOperacion.filter((f) => EN_EFECTIVO.includes(f)).map((forma) => ({ forma, monto: null }));
    for (const p of lista) {
      filas.push({
        fecha: p.fecha || diaISO(e.fecha), origen: 'Operación', referencia: `Escritura ${e.numeroControl}`, quien: e.cliente || '',
        concepto: e.tipoTramite || '', abogado: e.abogado || '', forma: p.forma, monto: p.monto, prohibido: r.prohibido,
        explicacion: r.prohibido ? mensajeProhibido(r) : '',
      });
    }
  }

  const recibos = await Recibo.find({ 'pagos.forma': { $in: EN_EFECTIVO }, estatus: { $ne: 'Cancelado' } }).lean();
  for (const x of recibos) {
    for (const p of x.pagos.filter((y) => EN_EFECTIVO.includes(y.forma))) {
      filas.push({
        fecha: diaISO(x.fecha), origen: 'Pago a la notaría', referencia: `${x.tipoTramite} ${x.control ?? ''}`.trim(), quien: x.recibiDe,
        concepto: x.concepto || '', abogado: x.abogado || '', forma: p.forma, monto: p.monto, prohibido: false,
      });
    }
  }

  const lista = filas.filter((f) => enRango(f.fecha)).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const suma = (origen) => +lista.filter((f) => f.origen === origen).reduce((s, f) => s + (f.monto || 0), 0).toFixed(2);
  return { filas: lista, totales: { operacion: suma('Operación'), notaria: suma('Pago a la notaría') }, desde, hasta };
}

router.get('/registro', consulta, async (req, res) => {
  try {
    res.json(await registro(req));
  } catch (error) {
    console.error('Registro de efectivo:', error);
    res.status(500).json({ message: 'Error al consultar el registro.' });
  }
});

// El Excel trae lo mismo que se ve en la tabla: además de las fechas, sus filtros.
function comoEnPantalla(filas, { origen, forma, abogado, q }) {
  return filas.filter((f) => (!origen || f.origen === origen) && (!forma || f.forma === forma) && (!abogado || f.abogado === abogado)
    && (!q || coincide(q, f.fecha.split('-').reverse().join('/'), f.origen, f.referencia, f.quien, f.concepto, f.abogado, FORMAS_PAGO[f.forma], f.monto, f.prohibido ? 'prohibido' : '')));
}

router.get('/registro.xlsx', consulta, async (req, res) => {
  try {
    const { filas: todas, desde, hasta } = await registro(req);
    const filas = comoEnPantalla(todas, req.query);
    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet('Efectivo y metales');
    hoja.columns = [['Fecha', 'fecha', 12], ['Origen', 'origen', 20], ['Referencia', 'referencia', 18], ['Cliente', 'quien', 34], ['Concepto', 'concepto', 30], ['Abogado', 'abogado', 22], ['Forma de pago', 'forma', 18], ['Monto', 'monto', 16], ['Prohibido (art. 32)', 'prohibido', 18]]
      .map(([header, key, width]) => ({ header, key, width }));
    filas.forEach((f) => hoja.addRow({ ...f, forma: FORMAS_PAGO[f.forma], prohibido: f.prohibido ? 'Sí' : '' }));
    hoja.getColumn('monto').numFmt = '#,##0.00';
    hoja.getRow(1).font = { bold: true };
    await registrar(req, { accion: 'EXPORTAR_EFECTIVO', entidad: 'Escritura', entidadId: 'registro', detalle: `Exportó el registro de efectivo (${desde || 'inicio'} a ${hasta || 'hoy'}): ${filas.length} renglones` });
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="efectivo-y-metales.xlsx"' });
    res.end(Buffer.from(await libro.xlsx.writeBuffer()));
  } catch (error) {
    console.error('Excel de efectivo:', error);
    res.status(500).json({ message: 'Error al generar el Excel.' });
  }
});

module.exports = router;
