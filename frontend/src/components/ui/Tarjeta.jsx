// components/ui/Tarjeta.jsx — caja blanca con título opcional.
import React from 'react';
import './base.css';

export default function Tarjeta({ titulo, Icono, accion, children, className = '', ...resto }) {
  const nombre = <h3 className="ui-tarjeta-titulo">{Icono && <Icono />}{titulo}</h3>;
  return (
    <section className={`ui-tarjeta ${className}`} {...resto}>
      {accion
        ? <header className="ui-tarjeta-cabeza">{nombre}{accion}</header>
        : titulo && nombre}
      {children}
    </section>
  );
}
