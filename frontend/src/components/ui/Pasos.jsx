// components/ui/Pasos.jsx — lista de pasos por hacer, con lo hecho marcado.
// pasos: [{ titulo, detalle, hecho, acciones: [{ texto, onClick }] }]
import React from 'react';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import Boton from './Boton';
import './base.css';

export default function Pasos({ pasos }) {
  return (
    <ol className="ui-pasos">
      {pasos.map((p) => (
        <li key={p.titulo} className={p.hecho ? 'hecho' : ''}>
          {p.hecho ? <CheckCircleIcon titleAccess="Hecho" /> : <RadioButtonUncheckedIcon titleAccess="Pendiente" />}
          <div>
            <strong>{p.titulo}</strong>
            {p.detalle && <small>{p.detalle}</small>}
          </div>
          <span>{(p.acciones || []).map((a) => <Boton key={a.texto} tipo={p.hecho ? 'borde' : 'suave'} onClick={a.onClick}>{a.texto}</Boton>)}</span>
        </li>
      ))}
    </ol>
  );
}
