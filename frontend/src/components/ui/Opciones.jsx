// components/ui/Opciones.jsx — elegir una entre pocas opciones, como tarjetas.
// opciones: [{ valor, titulo, detalle, Icono, tono: 'rojo' }]
import React from 'react';
import './base.css';

export default function Opciones({ value, onChange, opciones }) {
  return (
    <div className="ui-opciones">
      {opciones.map(({ valor, titulo, detalle, Icono, tono = '' }) => (
        <button key={valor} type="button" aria-pressed={value === valor} className={`ui-opcion ${tono}${value === valor ? ' activa' : ''}`} onClick={() => onChange(valor)}>
          {Icono && <span className="ui-opcion-icono"><Icono fontSize="small" /></span>}
          <span><strong>{titulo}</strong>{detalle && <small>{detalle}</small>}</span>
        </button>
      ))}
    </div>
  );
}
