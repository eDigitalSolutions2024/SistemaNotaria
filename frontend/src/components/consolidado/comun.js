// Utilidades de la pantalla de consolidado y alertas.
export const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
export const BASE = `${API}/consolidado`;
export const pesos = (n) => (n || n === 0 ? `$${Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 })}` : '—');
// Las fechas de los actos se guardan sin hora (UTC).
export const fecha = (v) => (v ? new Date(v).toLocaleDateString('es-MX', { timeZone: 'UTC' }) : '—');
export const fechaHora = (v) => (v ? new Date(v).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const diaLocal = (v) => { const d = new Date(v); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const mensajeError = (e, otro) => e?.response?.data?.message || otro;
// Para que el número del menú y la barra se actualicen sin esperar.
export const avisarMenu = () => window.dispatchEvent(new Event('alertas-actualizadas'));
export const TIPOS = { ACUMULACION: 'Acumulación', PERFIL_EXCEDIDO: 'Monto fuera de perfil', FRECUENCIA_EXCEDIDA: 'Frecuencia fuera de perfil', SIN_PERFIL: 'Perfil incompleto', EVALUACION_PERFIL: 'Evaluación de perfil', EVALUACION_RIESGO: 'Reevaluar riesgo', COINCIDENCIA_LISTA: 'Coincidencia en lista', EFECTIVO_PROHIBIDO: 'Efectivo prohibido', SIN_FORMA_PAGO: 'Falta forma de pago', PEP_INGRESOS: 'PEP: ingresos', SEGUIMIENTO: 'Seguimiento reforzado', MONTO_INUSUAL: 'Monto inusual', ACTO_INUSUAL: 'Acto inusual', EFECTIVO_INUSUAL: 'Efectivo por primera vez' };
export const ESTADOS = { ABIERTA: 'Por atender', ATENDIDA: 'Atendida', DESCARTADA: 'Descartada', SIN_EFECTO: 'Ya no aplica' };
