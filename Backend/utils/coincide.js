// Igual que el buscador de las pantallas: sin acentos ni mayúsculas, todas las
// palabras escritas deben aparecer en alguno de los datos.
const plano = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

module.exports = (q, ...datos) => {
  const texto = plano(datos.flat().join(' '));
  return plano(q).split(/\s+/).filter(Boolean).every((p) => texto.includes(p));
};
