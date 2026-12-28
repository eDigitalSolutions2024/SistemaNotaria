// PDF de la metodología de evaluación de riesgos.
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fecha = (v) => (v ? new Date(v).toLocaleDateString('es-MX', { timeZone: 'America/Ciudad_Juarez' }) : '—');
const tabla = (cabeza, filas) => `<table><tr>${cabeza.map((c) => `<th>${c}</th>`).join('')}</tr>${filas.map((f) => `<tr>${f.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;

module.exports = function generarHTMLMetodologia(v, r) {
  const p = v.parametros;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>
    body{font-family:Arial,sans-serif;font-size:11px;color:#111}
    h2,h3{margin:14px 0 6px} table{width:100%;border-collapse:collapse}
    th,td{border:1px solid #999;padding:4px;text-align:left} th{background:#eee}
  </style></head><body>
    <h2 style="text-align:center">Notaría 17 · Metodología de evaluación de riesgos</h2>
    <p>Versión ${v.version} · ${v.estado === 'APROBADA' ? `Aprobada por ${esc(v.aprobadoPor)} el ${fecha(v.fechaAprobacion)}` : '<strong>BORRADOR, pendiente de aprobación</strong>'}<br>
    Fundamento: artículos 10 Septies a 10 Septies 6 de las Reglas de carácter general de la LFPIORPI.</p>
    <h3>1. Información utilizada (${fecha(r.desde)} a ${fecha(r.hasta)})</h3>
    <p>Actos vulnerables: ${r.totales.actos} · Clientes: ${r.totales.clientes} · Monto operado: $${Number(r.totales.monto).toLocaleString('es-MX')}
    · Actos sin actividad vulnerable identificada: ${r.totales.sinClasificar}${r.historiaCompleta ? '' : '<br>Metodología inicial: todavía no hay doce meses completos de operaciones.'}</p>
    <h3>2. Elementos, indicadores y medición</h3>
    <p>Cada indicador vale 1 (bajo), 2 (medio) o 3 (alto). El valor de cada elemento es el promedio de sus actos; el riesgo inherente es el promedio de los elementos según su peso. Hasta 1.66 es bajo, hasta 2.33 medio y arriba alto.</p>
    <p style="white-space:pre-wrap">${esc(p.procedimiento)}</p>
    ${r.elementos.map((e) => `<h3>${esc(e.nombre)} · peso ${e.peso}% · valor ${e.valor ?? 'sin datos'} ${e.nivel}</h3>
      <p><strong>Relación con el riesgo:</strong> ${esc(p.elementos.find((x) => x.id === e.id)?.relacion)}<br>
      <strong>Por qué este peso y estos valores:</strong> ${esc(p.elementos.find((x) => x.id === e.id)?.justificacion)}</p>
      ${tabla(['Indicador', 'Delito específico', 'Valor', 'Actos'], e.indicadores.map((i) => [i.nombre, i.delito ? `Art. ${i.delito}` : '', i.valor, i.actos]))}`).join('')}
    <h3>3. Mitigantes</h3>
    ${tabla(['Mitigante', 'Reducción', 'Elementos sobre los que actúa', 'Cómo se aplica', 'Se aplica'], p.mitigantes.map((m) => [m.nombre, `${m.efecto} %`,
      r.elementos.filter((e) => !m.elementos || m.elementos.includes(e.id)).map((e) => e.nombre).join(', '), m.evidencia || '', m.aplicado ? 'Sí' : 'No']))}
    <h3>4. Resultado</h3>
    ${tabla(['Elemento', 'Riesgo inherente', 'Mitigación', 'Riesgo residual'], r.elementos.map((e) => [e.nombre, `${e.valor ?? '—'} ${e.nivel}`, `${e.mitigacion ?? 0} %`, `${e.residual ?? '—'} ${e.nivelResidual ?? ''}`]))}
    <p><strong>Total</strong></p>
    ${tabla(['Riesgo inherente', 'Mitigación', 'Riesgo residual'], [[`${r.inherente ?? '—'} ${r.nivelInherente}`, `${r.mitigacion} %`, `${r.residual ?? '—'} ${r.nivelResidual}`]])}
    <h3>Observaciones</h3><p style="white-space:pre-wrap">${esc(v.observaciones) || '—'}</p>
    <p style="margin-top:60px;text-align:center">______________________________<br>Responsable de cumplimiento</p>
  </body></html>`;
};
