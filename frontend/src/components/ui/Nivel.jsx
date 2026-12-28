// components/ui/Nivel.jsx — etiqueta de nivel de riesgo (BAJO, MEDIO, ALTO).
import React from 'react';
import './base.css';

export default function Nivel({ nivel, valor }) {
  if (!nivel) return <span className="ui-nivel">Sin datos</span>;
  return <span key={`${nivel}-${valor}`} className={`ui-nivel ${nivel.toLowerCase()}`}>{nivel}{valor !== undefined ? ` · ${valor}` : ''}</span>;
}
