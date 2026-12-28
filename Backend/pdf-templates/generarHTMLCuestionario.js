// Cuestionario de origen y destino de los recursos (art. 23 Ter 3). Lo firma el
// cliente: NO debe mencionar su grado de riesgo.
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const pregunta = (texto, respuesta, alto = 60) => `
  <p style="margin:14px 0 4px;"><strong>${esc(texto)}</strong></p>
  <div style="border:1px solid #999; border-radius:4px; min-height:${alto}px; padding:8px; white-space:pre-wrap;">${esc(respuesta)}</div>`;

module.exports = function generarHTMLCuestionario(p = {}) {
  const a = p.riesgo_alto || {};
  const moral = p.tipo_persona === 'MORAL' || p.tipo_persona === 'FIDEICOMISO';
  const filas = (lista, columnas) => `
    <table style="width:100%; border-collapse:collapse; margin-top:4px;">
      <tr>${columnas.map(([t]) => `<th style="border:1px solid #999; padding:4px; text-align:left;">${t}</th>`).join('')}</tr>
      ${[...lista, ...Array(Math.max(0, 3 - lista.length)).fill({})].map((x) => `<tr>${columnas.map(([, c]) => `<td style="border:1px solid #999; padding:4px; height:22px;">${esc(x[c])}</td>`).join('')}</tr>`).join('')}
    </table>`;

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"></head>
  <body style="font-family:Arial,sans-serif; font-size:12px; color:#111;">
    <h2 style="text-align:center; margin-bottom:2px;">Notaría 17</h2>
    <h3 style="text-align:center; margin-top:0;">Cuestionario de identificación</h3>
    <p><strong>${moral ? 'Denominación o razón social' : 'Nombre'}:</strong> ${esc(p.nombre_completo)} &nbsp; <strong>RFC:</strong> ${esc(p.rfc)}</p>
    ${pregunta('Describa su actividad, profesión, ocupación o giro principal.', a.actividad_detalle)}
    ${pregunta('¿De dónde provienen los recursos o bienes que utilizará en este acto u operación?', a.origen_recursos || p.origen_recursos, 90)}
    ${pregunta('¿Cuál es el destino de los recursos o bienes?', a.destino_recursos || p.destino_recursos, 90)}
    ${p.pais_domicilio && !/^m[eé]xico$/i.test(p.pais_domicilio) ? pregunta('¿Por qué razón realiza este acto en territorio mexicano?', p.motivo_operar_mexico) : ''}
    ${moral
    ? `<p style="margin:14px 0 0;"><strong>Principales accionistas o socios</strong></p>${filas(a.accionistas || [], [['Nombre', 'nombre'], ['RFC', 'rfc'], ['Porcentaje', 'porcentaje']])}`
    : `<p style="margin:14px 0 0;"><strong>Cónyuge y dependientes económicos</strong></p>${filas(a.familiares || [], [['Nombre', 'nombre'], ['Parentesco', 'parentesco'], ['Fecha de nacimiento', 'fecha_nacimiento'], ['RFC o CURP', 'rfc']])}
       <p style="margin:14px 0 0;"><strong>Sociedades o asociaciones con las que mantiene vínculos patrimoniales</strong></p>${filas(a.vinculos || [], [['Nombre', 'nombre'], ['RFC', 'rfc'], ['Relación', 'relacion']])}`}
    <p style="margin-top:20px;">Declaro bajo protesta de decir verdad que la información anterior es cierta.</p>
    <p style="margin-top:50px; text-align:center;">_______________________________________<br>${esc(p.nombre_completo)}<br>Firma &nbsp;·&nbsp; Fecha: ____ / ____ / ______</p>
  </body></html>`;
};
