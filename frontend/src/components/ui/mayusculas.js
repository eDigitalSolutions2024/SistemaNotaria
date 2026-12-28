// components/ui/mayusculas.js — todo lo que se escribe en el sistema queda en MAYÚSCULAS, y los
// datos oficiales (nombres, direcciones, países…) también se muestran así. Se activa una vez (index en App.js).
// No modifica lo ya guardado: solo lo que se escribe o edita y la forma de mostrarlo.
//   data-sin-mayusculas en un campo o contenedor: se escribe tal cual.
import './mayusculas.css';

// Quedan fuera correos, teléfonos, números exterior e interior, claves, el usuario de acceso,
// direcciones web y los buscadores.
const NUNCA = /correo|e-?mail|@|tel[eé]fono|celular|whats|n[uú]mero (exterior|interior)|contrase|password|usuario|busca|buscar|busque|filtr|\burl\b|enlace/i;
const TIPOS = ['text', ''];

// nombre del campo: atributos, <label> asociado, la etiqueta que lo acompaña o el título de su columna
function describir(el) {
  const partes = [el.name, el.placeholder, el.getAttribute('aria-label'), ...[...(el.labels || [])].map((l) => l.textContent)];
  if (!el.labels?.length && !el.getAttribute('aria-label')) {
    let nodo = el.parentElement;
    for (let i = 0; nodo && i < 3; i += 1, nodo = nodo.parentElement) {
      const etiqueta = nodo.querySelector(':scope > label, :scope > .ui-campo-nombre');
      if (etiqueta) { partes.push(etiqueta.textContent); break; }
    }
    const celda = el.closest('td');
    if (celda) partes.push(celda.closest('table')?.querySelectorAll('thead th')[celda.cellIndex]?.textContent);
  }
  return partes.filter(Boolean).join(' ');
}

function aplica(el) {
  const esTexto = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TIPOS.includes(el.getAttribute('type') || ''));
  if (!esTexto || el.readOnly || el.closest('[data-sin-mayusculas]')) return false;
  return !NUNCA.test(describir(el));
}

// Se escribe con el "setter" nativo para que React note el cambio y reciba ya las mayúsculas.
function subir(el) {
  const texto = el.value.toLocaleUpperCase('es-MX');
  if (texto === el.value) return false;
  const { selectionStart, selectionEnd } = el;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, texto);
  el.setSelectionRange(selectionStart, selectionEnd);
  return true;
}

// columnas de tabla que muestran datos oficiales
const COLUMNA = /pa[ií]s|ciudad|municipio|nacionalidad|direcci[oó]n|cliente|nombre|raz[oó]n|abogado|otorgante|solicitante|compareciente|beneficiario|domicilio|colonia|lugar|ocupaci|actividad u|rfc|curp|responsable|entreg[oó]|dirigido|creado por|enviado por|aprobada por|^usuario/i;

function marcarTablas() {
  document.querySelectorAll('table').forEach((tabla) => {
    const columnas = [...tabla.querySelectorAll('thead th')]
      .map((th, i) => (COLUMNA.test(th.textContent) && !/correo/i.test(th.textContent) ? i : -1))
      .filter((i) => i >= 0);
    if (!columnas.length) return;
    tabla.querySelectorAll('tbody tr').forEach((tr) => {
      columnas.forEach((i) => { const td = tr.cells[i]; if (td && !td.hasAttribute('data-may')) td.setAttribute('data-may', ''); });
    });
  });
}

if (typeof document !== 'undefined' && !window.__mayusculas) {
  window.__mayusculas = true;
  // en captura sobre document: corre antes que los manejadores de React
  document.addEventListener('input', (e) => { if (!e.isComposing && aplica(e.target)) subir(e.target); }, true);
  // acentos y teclados de tableta escriben "en composición": se convierte al terminar
  document.addEventListener('compositionend', (e) => {
    if (aplica(e.target) && subir(e.target)) e.target.dispatchEvent(new Event('input', { bubbles: true }));
  }, true);

  let pendiente = false;
  new MutationObserver(() => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; marcarTablas(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
}
