// components/ui/Olas.jsx — tres olas suaves que avanzan despacio al pie de un panel oscuro.
import React from 'react';
import './Olas.css';

// dos periodos iguales: al recorrer la mitad del ancho el dibujo se repite sin salto
const ola = (y, alto) => `M0 ${y} C 200 ${y - alto}, 400 ${y - alto}, 600 ${y} S 1000 ${y + alto}, 1200 ${y} S 1600 ${y - alto}, 1800 ${y} S 2200 ${y + alto}, 2400 ${y} V 320 H 0 Z`;
const CAPAS = [ola(130, 70), ola(175, 55), ola(225, 45)];

export default function Olas({ claro }) {
  return (
    <div className={`olas${claro ? ' claras' : ''}`} aria-hidden="true">
      {CAPAS.map((d, i) => (
        <svg key={i} className={`olas-capa c${i + 1}`} viewBox="0 0 2400 320" preserveAspectRatio="none">
          <path d={d} />
        </svg>
      ))}
    </div>
  );
}
