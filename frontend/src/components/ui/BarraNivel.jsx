// components/ui/BarraNivel.jsx — barra delgada que se llena según el riesgo (1 a 3)
// y cambia de color con el nivel.
import React from 'react';
import './base.css';

export default function BarraNivel({ valor, nivel }) {
  const lleno = Math.max(0, Math.min(1, Number(valor || 0) / 3)) * 100;
  return (
    <span className="ui-barra" role="img" aria-label={nivel ? `${valor} de 3, ${nivel}` : 'Sin datos'}>
      <span className={(nivel || '').toLowerCase()} style={{ width: `${lleno}%` }} />
    </span>
  );
}
