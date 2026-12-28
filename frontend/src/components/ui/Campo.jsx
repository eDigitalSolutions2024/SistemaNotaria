// components/ui/Campo.jsx — nombre arriba y control abajo (lo usan todos los campos).
import React from 'react';
import './base.css';

export default function Campo({ nombre, children, sx, className = '' }) {
  const { width, minWidth, flex } = sx || {};
  return (
    <div className={`ui-campo ${className}`} style={{ width, minWidth, flex }}>
      {nombre && <span className="ui-campo-nombre">{nombre}</span>}
      {children}
    </div>
  );
}
