const Ajuste = require('../models/Ajuste');

const TEMAS = { azul: 'azul', cafe: 'café Notaría 17' };

/** El tema elegido por el administrador; azul si no hay nada guardado. */
async function temaActual() {
  try {
    const a = await Ajuste.findOne({ clave: 'tema' }).lean();
    return a && TEMAS[a.valor] ? a.valor : 'azul';
  } catch {
    return 'azul';
  }
}

module.exports = { TEMAS, temaActual };

// El manual está escrito en azul; con el tema café se le cambian los colores al generarlo.
const CAFE = { '#2563eb': '#49352b', '#1d4ed8': '#382a23', '#1e3a8a': '#382a23', '#eff6ff': '#f6f1e7', '#bfdbfe': '#dcd0bc', '#e2e8f0': '#dcd0bc', '#cbd5e1': '#c3b398',
  '#0f172a': '#382a23', '#1e293b': '#382a23', '#334155': '#49352b', '#475569': '#5c4f45', '#64748b': '#746a5f', '#94a3b8': '#81766a', '#f8fafc': '#faf7f0', '#f1f5f9': '#f3ede1', '#eef1f6': '#f3ede1' };
async function conColoresDelTema(html) {
  if ((await temaActual()) !== 'cafe') return html;
  return html.replace(/#[0-9a-fA-F]{6}\b/g, (c) => CAFE[c.toLowerCase()] || c).replace(/rgba\(15, 23, 42,/g, 'rgba(56, 42, 35,');
}
module.exports.conColoresDelTema = conColoresDelTema;
