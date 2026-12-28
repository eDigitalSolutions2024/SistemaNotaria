// components/ui/Cifra.jsx — número destacado con nombre y explicación corta.
import React from 'react';
import BarraNivel from './BarraNivel';
import './base.css';

export default function Cifra({ nombre, valor, detalle, tono = '', barra }) {
  return (
    <div className={`ui-cifra ${tono}`}>
      <span className="ui-cifra-nombre">{nombre}</span>
      <strong key={valor}>{valor}</strong>
      {barra && <BarraNivel {...barra} />}
      {detalle && <small>{detalle}</small>}
    </div>
  );
}
