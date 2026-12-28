// components/ui/Segmentos.jsx — botones juntos para elegir una opción (subsecciones, 1/2/3).
// opciones: [{ valor, texto, conteo, tono }]
import React from 'react';
import useIndicador from './useIndicador';
import './base.css';

export default function Segmentos({ value, onChange, opciones, label }) {
  const [ref, indicador] = useIndicador(value);
  const tonoActivo = opciones.find((o) => o.valor === value)?.tono || '';
  return (
    <div ref={ref} className={`ui-segmentos${indicador ? ' con-indicador' : ''}`} role="group" aria-label={label}>
      {indicador && <span className={`ui-indicador ${tonoActivo}`} style={indicador} />}
      {opciones.map(({ valor, texto, conteo, tono = '' }) => (
        <button key={valor} type="button" data-activo={value === valor ? '' : undefined} aria-pressed={value === valor} className={`${tono}${value === valor ? ' activa' : ''}`} onClick={() => onChange(valor)}>
          {texto}{conteo !== undefined && <span>{conteo}</span>}
        </button>
      ))}
    </div>
  );
}
