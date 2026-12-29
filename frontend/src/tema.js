// Tema del sistema. Para volver al claro cambie 'oscuro' por 'claro'.
// Para comparar sin tocar el código: agregue ?tema=claro u ?tema=oscuro a la dirección.
import './css/temas.css';
import './css/oscuro.css';

const POR_DEFECTO = 'oscuro';

const pedido = new URLSearchParams(window.location.search).get('tema');
if (pedido === 'claro' || pedido === 'oscuro') localStorage.setItem('temaN17', pedido);
const TEMA = localStorage.getItem('temaN17') || POR_DEFECTO;

export const OSCURO = TEMA === 'oscuro';
document.documentElement.dataset.tema = TEMA;
document.documentElement.dataset.bsTheme = OSCURO ? 'dark' : 'light';
