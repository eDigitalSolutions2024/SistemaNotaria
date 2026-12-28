// components/ui/useAltoDisponible.js — alto que queda libre desde el elemento hasta
// el borde inferior de la ventana, para pantallas que no deben desplazarse.
// Uso: const [ref, alto] = useAltoDisponible();  <div ref={ref} className="ui-llena" style={{ height: alto }}>
import { useCallback, useEffect, useState } from 'react';

export default function useAltoDisponible(margen = 18, minimo = 480) {
  const [nodo, setNodo] = useState(null);
  const [alto, setAlto] = useState(undefined);
  const medir = useCallback(() => {
    if (!nodo) return;
    const arriba = nodo.getBoundingClientRect().top + window.scrollY;
    setAlto(Math.max(minimo, Math.floor(window.innerHeight - arriba - margen)));
  }, [nodo, margen, minimo]);

  useEffect(() => {
    medir();
    window.addEventListener('resize', medir);
    // una barra de avisos que aparece o se quita también cambia el espacio libre
    const observador = window.ResizeObserver ? new ResizeObserver(medir) : null;
    observador?.observe(document.body);
    return () => { window.removeEventListener('resize', medir); observador?.disconnect(); };
  }, [medir]);

  return [setNodo, alto];
}
