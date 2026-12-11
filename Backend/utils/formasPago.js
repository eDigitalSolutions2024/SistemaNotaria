// Formas de pago y canales (fracc. III: transacciones y canales). Se usan en el
// recibo (lo que el cliente paga a la notaría) y en la escritura (cómo se pagó
// la operación).
const FORMAS_PAGO = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  CHEQUE: 'Cheque',
  TARJETA: 'Tarjeta',
  METALES: 'Metales preciosos',
  OTRO: 'Otro',
};
const CANALES = {
  PRESENCIAL: 'Presencial',
  REPRESENTANTE: 'Por medio de representante o apoderado',
  A_DISTANCIA: 'A distancia',
};

// Revisa el desglose de un recibo. La pantalla anterior no lo manda: se acepta.
function leerPagos(pagos, total) {
  if (!Array.isArray(pagos) || !pagos.length) return { pagos: [] };
  const limpios = pagos.map((p) => ({ forma: String(p?.forma || ''), monto: Number(p?.monto) }));
  if (limpios.some((p) => !FORMAS_PAGO[p.forma])) return { error: 'Seleccione la forma de pago.' };
  if (limpios.length === 1) return { pagos: [{ forma: limpios[0].forma, monto: total }] };
  if (limpios.some((p) => !(p.monto > 0))) return { error: 'Indique el monto de cada forma de pago.' };
  const suma = limpios.reduce((s, p) => s + p.monto, 0);
  if (Math.abs(suma - total) > 0.01) return { error: `Las formas de pago suman $${suma.toFixed(2)} y el recibo es de $${total.toFixed(2)}.` };
  return { pagos: limpios };
}

const textoPagos = (pagos = []) => pagos
  .map((p) => (pagos.length > 1 ? `${FORMAS_PAGO[p.forma] || p.forma} $${Number(p.monto).toLocaleString('es-MX', { minimumFractionDigits: 2 })}` : FORMAS_PAGO[p.forma] || p.forma))
  .join(' + ');

module.exports = { FORMAS_PAGO, CANALES, leerPagos, textoPagos };
