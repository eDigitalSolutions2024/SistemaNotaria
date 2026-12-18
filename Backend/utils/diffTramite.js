// Texto "campo: antes → después" de lo que cambió en un trámite, para el historial.
const IGNORAR = ['_id', '__v', 'createdAt', 'updatedAt'];

const texto = (v) => {
  if (v === undefined || v === null || v === '') return '—';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.length > 120 ? `${s.slice(0, 120)}…` : s;
};

// `despues` puede traer solo algunos campos (importación): únicamente se comparan esos.
function diffTramite(antes, despues) {
  if (!antes || !despues) return '';
  return Object.keys(despues)
    .filter((k) => !IGNORAR.includes(k))
    .filter((k) => JSON.stringify(antes[k] ?? null) !== JSON.stringify(despues[k] ?? null) && texto(antes[k]) !== texto(despues[k]))
    .map((k) => `${k}: ${texto(antes[k])} → ${texto(despues[k])}`)
    .join('; ');
}

module.exports = { diffTramite };
