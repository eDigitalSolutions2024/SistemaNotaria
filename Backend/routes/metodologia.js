// Backend/routes/metodologia.js  (/api/metodologia) — solo administrador.
const express = require('express');
const mongoose = require('mongoose');
const puppeteer = require('puppeteer');
const router = express.Router();

const auth = require('../middleware/auth');
const MetodologiaRiesgo = require('../models/MetodologiaRiesgo');
const { parametrosBorrador, leerParametros, sumaPesos, evaluar } = require('../utils/metodologia');
const generarHTML = require('../pdf-templates/generarHTMLMetodologia');
const { rolDe } = require('../utils/accesoExpediente');
const { registrar } = require('../utils/bitacora');

router.use(auth);
router.use((req, res, next) => (rolDe(req.user) === 'ADMIN' ? next() : res.status(403).json({ message: 'Solo el administrador.' })));

const siguienteVersion = async () => ((await MetodologiaRiesgo.findOne().sort({ version: -1 }).lean())?.version || 0) + 1;

// Borrador en curso o, si no hay, uno nuevo a partir de la última aprobada.
async function borradorActual() {
  const guardado = await MetodologiaRiesgo.findOne({ estado: 'BORRADOR' });
  if (guardado) {
    // completa borradores guardados con la estructura anterior
    const { parametros } = leerParametros(guardado.parametros);
    if (parametros) guardado.parametros = parametros;
    return guardado;
  }
  const previa = await MetodologiaRiesgo.findOne({ estado: 'APROBADA' }).sort({ version: -1 }).lean();
  return new MetodologiaRiesgo({ version: await siguienteVersion(), parametros: (previa && leerParametros(previa.parametros).parametros) || parametrosBorrador() });
}

router.get('/', async (_req, res) => {
  try {
    const borrador = await borradorActual();
    const versiones = await MetodologiaRiesgo.find({ estado: 'APROBADA' }).sort({ version: -1 })
      .select('version aprobadoPor fechaAprobacion resultado.nivelResidual resultado.residual').lean();
    const ultima = versiones[0];
    const vence = ultima ? new Date(ultima.fechaAprobacion) : null;
    if (vence) vence.setUTCFullYear(vence.getUTCFullYear() + 1);
    res.json({
      borrador: { version: borrador.version, parametros: borrador.parametros, observaciones: borrador.observaciones, guardado: !borrador.isNew },
      resultado: await evaluar(borrador.parametros),
      versiones,
      revisarAntesDe: vence,
      revisionVencida: !!vence && vence < new Date(),
    });
  } catch (e) {
    console.error('Metodología:', e);
    res.status(500).json({ message: 'Error al consultar la metodología.' });
  }
});

router.put('/borrador', async (req, res) => {
  try {
    const { parametros, error } = leerParametros(req.body?.parametros);
    if (error) return res.status(400).json({ message: error });
    const b = await borradorActual();
    b.parametros = parametros;
    b.observaciones = String(req.body?.observaciones || '').slice(0, 4000);
    b.creadoPor = req.user?.nombre || '';
    b.markModified('parametros');
    await b.save();
    res.json({ ok: true, version: b.version });
  } catch (e) {
    console.error('Metodología guardar:', e);
    res.status(500).json({ message: 'Error al guardar.' });
  }
});

router.post('/borrador/aprobar', async (req, res) => {
  try {
    const b = await MetodologiaRiesgo.findOne({ estado: 'BORRADOR' });
    if (!b) return res.status(409).json({ message: 'Guarde el borrador antes de aprobarlo.' });
    if (Math.abs(sumaPesos(b.parametros) - 100) > 0.01) return res.status(400).json({ message: `Los pesos deben sumar 100 (suman ${sumaPesos(b.parametros)}).` });
    const resultado = await evaluar(b.parametros);
    if (!resultado.totales.actos) return res.status(400).json({ message: 'No hay actos en los últimos 12 meses para evaluar.' });
    Object.assign(b, { estado: 'APROBADA', resultado, aprobadoPor: req.user?.nombre || '', fechaAprobacion: new Date() });
    await b.save();
    await registrar(req, {
      accion: 'APROBAR_METODOLOGIA', entidad: 'MetodologiaRiesgo', entidadId: b.version,
      detalle: `Metodología de riesgos versión ${b.version}: riesgo residual ${resultado.residual} ${resultado.nivelResidual}`,
    });
    res.json({ ok: true, version: b.version });
  } catch (e) {
    console.error('Metodología aprobar:', e);
    res.status(500).json({ message: 'Error al aprobar.' });
  }
});

// PDF de una versión aprobada (con sus cifras de ese día) o del borrador.
router.get('/pdf/:version', async (req, res) => {
  let browser;
  try {
    const numero = Number(req.params.version);
    let v = Number.isFinite(numero) ? await MetodologiaRiesgo.findOne({ version: numero }) : null;
    if (!v) v = await borradorActual();
    if (v.version !== numero) return res.status(404).json({ message: 'Versión no encontrada.' });
    const resultado = v.estado === 'APROBADA' ? v.resultado : await evaluar(v.parametros);

    browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    const page = await browser.newPage();
    await page.setContent(generarHTML(v.toObject(), resultado), { waitUntil: 'networkidle0' });
    const pdf = await page.pdf({ format: 'A4', printBackground: true, margin: { top: '15mm', right: '12mm', bottom: '15mm', left: '12mm' } });
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="metodologia-riesgos-v${v.version}.pdf"` });
    res.end(pdf);
  } catch (e) {
    console.error('Metodología PDF:', e);
    res.status(500).json({ message: 'Error al generar el PDF.' });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
});

module.exports = router;
