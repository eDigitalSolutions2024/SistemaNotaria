// components/ui/Nota.jsx — mensaje corto en pantalla. tono: info | exito | alerta | error.
import React from 'react';
import './base.css';

export default function Nota({ tono = 'info', children }) {
  return <div className={`ui-nota ${tono}`} role={tono === 'error' ? 'alert' : 'status'}>{children}</div>;
}
