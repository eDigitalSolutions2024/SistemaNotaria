// components/ui/useDireccion.js — clase de animación según hacia dónde se avanza:
// a una pestaña de la derecha el contenido entra por la derecha, y al revés.
import { useRef } from 'react';

export default function useDireccion(indice) {
  const anterior = useRef(indice);
  const clase = useRef('anim-subseccion');
  if (anterior.current !== indice) {
    clase.current = indice > anterior.current ? 'anim-derecha' : 'anim-izquierda';
    anterior.current = indice;
  }
  return clase.current;
}
