// Búsqueda general de una sección: sin acentos ni mayúsculas, todas las palabras
// escritas deben aparecer en alguno de los datos del renglón.
const plano = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function coincide(q, ...datos) {
  const texto = plano(datos.flat().join(' '));
  return plano(q).split(/\s+/).filter(Boolean).every((p) => texto.includes(p));
}
