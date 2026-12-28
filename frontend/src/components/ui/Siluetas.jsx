// components/ui/Siluetas.jsx — renglones grises con brillo mientras llegan los datos.
import React from 'react';
import './base.css';

export default function siluetas(renglones, columnas) {
  return Array.from({ length: renglones }, (_, i) => (
    <tr key={`silueta${i}`} className="vacio silueta" aria-hidden="true">
      {Array.from({ length: columnas }, (_, j) => <td key={j}><span style={{ width: `${55 + ((i * 3 + j * 5) % 7) * 6}%` }} /></td>)}
    </tr>
  ));
}
