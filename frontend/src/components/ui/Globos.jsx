// components/ui/Globos.jsx — cambia el globo gris del navegador (atributo title) por uno
// propio en todo el sistema. Se monta una sola vez en App.js; basta con poner title="…".
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './base.css';

export default function Globos() {
  const [globo, setGlobo] = useState(null); // { texto, x, y }
  const caja = useRef(null);

  useEffect(() => {
    let actual = null; // elemento al que se le quitó el title mientras se ve el nuestro
    let espera = 0;
    let punto = { x: 0, y: 0 };

    const cerrar = () => {
      clearTimeout(espera);
      if (actual && !actual.getAttribute('title')) actual.setAttribute('title', actual.dataset.globo || '');
      actual = null;
      setGlobo(null);
    };
    const entrar = (e) => {
      if (e.pointerType !== 'mouse') return;
      const el = e.target.closest?.('[title]');
      if (actual && actual.contains(e.target) && (!el || el === actual)) return;
      cerrar();
      const texto = el?.getAttribute('title')?.trim();
      if (!texto || el.tagName === 'IFRAME') return;
      actual = el;
      el.dataset.globo = texto;
      el.setAttribute('title', '');
      espera = setTimeout(() => setGlobo({ texto, ...punto }), 350);
    };
    const mover = (e) => { punto = { x: e.clientX, y: e.clientY }; };
    const salir = (e) => { if (!e.relatedTarget) cerrar(); };

    document.addEventListener('pointerover', entrar);
    document.addEventListener('pointermove', mover);
    document.addEventListener('pointerout', salir);
    ['pointerdown', 'keydown', 'wheel'].forEach((t) => document.addEventListener(t, cerrar, true));
    return () => {
      cerrar();
      document.removeEventListener('pointerover', entrar);
      document.removeEventListener('pointermove', mover);
      document.removeEventListener('pointerout', salir);
      ['pointerdown', 'keydown', 'wheel'].forEach((t) => document.removeEventListener(t, cerrar, true));
    };
  }, []);

  // arriba del cursor y sin salirse de la ventana
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el || !globo) return;
    const { offsetWidth: ancho, offsetHeight: alto } = el;
    const abajo = globo.y - alto - 16 < 4;
    el.style.left = `${Math.max(8, Math.min(globo.x - ancho / 2, window.innerWidth - ancho - 8))}px`;
    el.style.top = `${abajo ? globo.y + 22 : globo.y - alto - 14}px`;
  }, [globo]);

  return globo ? <div ref={caja} className="ui-globo" role="tooltip">{globo.texto}</div> : null;
}
