// Encuentra en la pantalla el botón o campo del que habla un paso, para señalarlo.

const normal = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[*+…:]/g, '').replace(/\s+/g, ' ').trim();

export const visible = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 2 && r.height > 2 && getComputedStyle(el).visibility !== 'hidden';
};

const ventanas = () => [...document.querySelectorAll('.MuiDialog-root')].filter((d) => getComputedStyle(d).visibility !== 'hidden');
export const ventanasAbiertas = () => ventanas().length;
const pantalla = () => document.querySelector('.main-layout') || document.body;
const PROPIO = '.ayu-guia, .ayu-menu, .sidebar, .topbar';

// Busca dentro de una zona. Cada objetivo es el nombre de un botón o campo,
// o "css:selector" cuando hay que señalar algo que no tiene nombre (una tabla).
function buscarEn(zona, objetivos) {
  for (const objetivo of objetivos) {
    if (objetivo.startsWith('css:')) {
      const el = [...zona.querySelectorAll(objetivo.slice(4))].find(visible);
      if (el) return (el.matches('input') && el.closest('.ui-campo, .esc-campo')) || el;
      continue;
    }
    const buscado = normal(objetivo);
    if (!buscado) continue;
    // primero botones y pestañas, luego nombres de campo, al final buscadores
    const grupos = ['button, [role="button"], [role="tab"]', '.ui-campo-nombre, label, .esc-campo > span, legend, dt, h3, h4, th', 'input, textarea'];
    for (const exacto of [true, false]) {
      for (const selector of grupos) {
        const hallado = [...zona.querySelectorAll(selector)].find((el) => {
          if (el.closest(PROPIO) || !visible(el)) return false;
          // una lista sin título se reconoce por lo que dice ("Abogados", "Fechas")
          const textos = el.matches('input, textarea')
            ? [el.getAttribute('aria-label'), el.placeholder, el.getAttribute('aria-haspopup') ? el.value : '']
            : [el.textContent];
          return textos.map(normal).some((texto) => texto && (exacto
            // las pestañas traen un número pegado ("Documentos12")
            ? texto === buscado || texto.replace(/ ?\d+$/, '') === buscado
            : texto.includes(buscado) && texto.length < buscado.length + 40));
        });
        if (hallado) return hallado.closest('.ui-campo, .esc-campo') || (hallado.tagName === 'LABEL' ? hallado.parentElement : hallado);
      }
    }
  }
  return null;
}

// Devuelve el elemento a señalar (o null). Lo de una ventana abierta va primero.
export function buscarObjetivo(objetivos) {
  const abiertas = ventanas();
  return buscarEn(abiertas.length ? abiertas[abiertas.length - 1] : pantalla(), objetivos);
}

// ¿lo que se busca está en la pantalla de atrás, tapado por una ventana?
export const estaDetras = (objetivos) => ventanasAbiertas() > 0 && !!buscarEn(pantalla(), objetivos);

// Aviso emergente (un anuncio o un aviso del sistema): hay que cerrarlo antes
// de seguir. Devuelve su botón de «Entendido» o «Aceptar».
export function avisoPendiente() {
  return ventanas().reverse().map((v) => {
    const sistema = ['aviso', 'atencion'].includes(normal(v.querySelector('h2')?.textContent));
    return [...v.querySelectorAll('button')].find((b) => visible(b)
      && (normal(b.textContent) === 'entendido' || (sistema && normal(b.textContent) === 'aceptar')));
  }).find(Boolean) || null;
}

// ¿la pantalla todavía está trayendo datos?
export const cargando = () => [...document.querySelectorAll('.MuiDataGrid-rowSkeleton, .MuiCircularProgress-root, .MuiLinearProgress-root')].some(visible)
  // ventanas que mientras tanto solo dicen "Cargando…"
  || ventanas().some((v) => /^cargando/.test(normal(v.textContent)));

// Lo que la guía puede abrir sola: ventanas, listas y pestañas. Nunca algo
// que guarde, entregue, elimine o descargue.
const SE_PUEDE_ABRIR = /^(agregar (tramite|escritura)|seleccionar cliente|cambiar cliente|elegir cliente|cliente express|consultar presupuestos|nuevo evento|elegir presupuesto|agenda del dia|ver precios de referencia|nueva factura|facturas|ver que falta|exportar (protocolito|escrituras)|nuevo aviso de 24 horas)$/;
const PESTANA = '[role="tab"], .ui-tabs > button, .ui-segmentos[aria-label^="Secci"] > button, .exp-paso';
const limpio = (el) => normal(el.textContent).trim();

// El control que hay que tocar para abrir lo que pide el paso (o null)
export function paraAbrir(el) {
  if (!el) return null;
  const botones = el.matches('button, [role="tab"]') ? [el] : [...el.querySelectorAll('button, [role="tab"]')];
  return botones.find((b) => !b.disabled && (b.matches(PESTANA) || SE_PUEDE_ABRIR.test(limpio(b)))) || null;
}

// Listas desplegables dentro de un campo (cliente, abogado, tipo de trámite…)
const LISTA = 'input[aria-haspopup="listbox"], [role="combobox"]';
export const listaDe = (el) => (el?.matches('.ui-campo, .esc-campo') ? el.querySelector(LISTA) : null);
export const valorDe = (lista) => lista?.value || lista?.textContent || '';
export function abrirLista(lista) {
  lista.focus();
  if (lista.tagName === 'INPUT') lista.click();
  else lista.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
}
