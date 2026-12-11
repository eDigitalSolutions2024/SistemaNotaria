// Declaración de forma de pago (art. 33 LFPIORPI). La firma el cliente: NO debe
// mencionar su grado de riesgo.
const { FORMAS_PAGO } = require('../utils/formasPago');

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pesos = (n) => `$${Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} M.N.`;
const dia = (v) => (v ? new Date(v).toISOString().slice(0, 10).split('-').reverse().join('/') : '');
const celda = 'border:1px solid #999; padding:5px; text-align:left;';

module.exports = function generarHTMLDeclaracionPago({ escritura, pago, valor, firmantes = [] }) {
  const quienes = firmantes.length ? firmantes : [''];
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"></head>
  <body style="font-family:Arial,sans-serif; font-size:12px; color:#111;">
    <h2 style="text-align:center; margin-bottom:2px;">Notaría 17</h2>
    <h3 style="text-align:center; margin-top:0;">Declaración de forma de pago</h3>
    <p><strong>Escritura:</strong> ${esc(escritura.numeroControl)}${escritura.volumen ? ` &nbsp; <strong>Volumen:</strong> ${esc(escritura.volumen)}` : ''}
       &nbsp; <strong>Fecha:</strong> ${dia(escritura.fecha)}<br>
       <strong>Acto:</strong> ${esc(escritura.tipoTramite)}<br>
       <strong>Valor de la operación:</strong> ${valor ? pesos(valor) : ''}</p>
    <p>Quienes suscriben declaramos <strong>bajo protesta de decir verdad</strong>, para los efectos del artículo 33 de la Ley Federal
       para la Prevención e Identificación de Operaciones con Recursos de Procedencia Ilícita, que las obligaciones derivadas de este acto
       ${pago.anticipado ? 'fueron pagadas, total o parcialmente, <strong>con anterioridad a la firma</strong> del instrumento, ' : 'se pagan '}de la siguiente forma:</p>
    <table style="width:100%; border-collapse:collapse;">
      <tr><th style="${celda}">Forma de pago</th><th style="${celda}">Fecha</th><th style="${celda}">Monto</th></tr>
      ${pago.pagos.map((p) => `<tr><td style="${celda}">${esc(FORMAS_PAGO[p.forma])}</td><td style="${celda}">${p.fecha ? dia(p.fecha) : ''}</td><td style="${celda}">${pesos(p.monto)}</td></tr>`).join('')}
      <tr><td style="${celda}" colspan="2"><strong>Total declarado</strong></td><td style="${celda}"><strong>${pesos(pago.pagos.reduce((s, p) => s + p.monto, 0))}</strong></td></tr>
    </table>
    ${quienes.map((n) => `<p style="margin-top:55px; text-align:center; page-break-inside:avoid;">_______________________________________<br>${esc(n) || 'Nombre'}<br>Firma &nbsp;·&nbsp; Fecha: ____ / ____ / ______</p>`).join('')}
  </body></html>`;
};
