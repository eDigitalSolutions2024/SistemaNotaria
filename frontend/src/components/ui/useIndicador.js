// components/ui/useIndicador.js — resalte que se desliza hasta el botón elegido.
// Uso: const [ref, estilo] = useIndicador(valor); el contenedor lleva ref, y dentro
// <span className="ui-indicador" style={estilo} />. El botón elegido lleva data-activo.
import { useCallback, useLayoutEffect, useState } from 'react';

export default function useIndicador(valor) {
  const [nodo, setNodo] = useState(null);
  const [estilo, setEstilo] = useState(null);
  const medir = useCallback(() => {
    const boton = nodo?.querySelector('[data-activo]');
    setEstilo(boton ? { width: boton.offsetWidth, height: boton.offsetHeight, transform: `translate(${boton.offsetLeft}px, ${boton.offsetTop}px)` } : null);
  }, [nodo]);

  useLayoutEffect(medir, [medir, valor]);
  useLayoutEffect(() => {
    if (!nodo || !window.ResizeObserver) return undefined;
    // un contador que cambia o una ventana más angosta mueve los botones
    const observador = new ResizeObserver(medir);
    [nodo, ...nodo.querySelectorAll('button')].forEach((n) => observador.observe(n));
    return () => observador.disconnect();
  }, [nodo, medir]);

  return [setNodo, estilo];
}
