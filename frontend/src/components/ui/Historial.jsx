// components/ui/Historial.jsx — botón "Ver historial" que despliega una línea de tiempo.
// entradas: [{ fecha, quien, titulo, texto, tono: 'exito'|'alerta' }] con la fecha ya formateada.
import React, { useState } from 'react';
import { Collapse } from '@mui/material';
import HistoryIcon from '@mui/icons-material/History';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import './base.css';

export default function Historial({ entradas = [], texto = 'historial' }) {
  const [abierto, setAbierto] = useState(false);
  if (!entradas.length) return null;
  return (
    <div className="ui-historial">
      <button type="button" className={`ui-historial-boton${abierto ? ' abierto' : ''}`} aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
        <HistoryIcon sx={{ fontSize: 17 }} />
        {abierto ? 'Ocultar' : 'Ver'} {texto}
        <span>{entradas.length}</span>
        <ExpandMoreIcon className="flecha" sx={{ fontSize: 18 }} />
      </button>
      <Collapse in={abierto} unmountOnExit>
        <ol>
          {entradas.map((e, i) => (
            <li key={i} className={e.tono || ''}>
              <strong>{e.titulo}</strong>
              <small>{[e.fecha, e.quien].filter(Boolean).join(' · ')}</small>
              {e.texto && <p>{e.texto}</p>}
            </li>
          ))}
        </ol>
      </Collapse>
    </div>
  );
}
