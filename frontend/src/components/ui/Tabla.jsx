// components/ui/Tabla.jsx — tabla que mide lo mismo en todas las páginas: completa con
// renglones en blanco hasta `renglones`. columnas: [{ titulo, ancho }]; los <tr> van como hijos.
import React from 'react';
import siluetas from './Siluetas';
import './base.css';

export default function Tabla({ columnas, renglones, clave, cargando, vacio = 'Sin resultados.', children }) {
  const filas = React.Children.toArray(children);
  return (
    <div className="ui-table-wrap">
      <table className="ui-table ui-bitacora">
        <colgroup>{columnas.map((c) => <col key={c.titulo} style={c.ancho ? { width: c.ancho } : undefined} />)}</colgroup>
        <thead><tr>{columnas.map((c) => <th key={c.titulo}>{c.titulo}</th>)}</tr></thead>
        <tbody key={clave} className="ui-renglones">
          {filas}
          {cargando && !filas.length ? siluetas(renglones, columnas.length) : Array.from({ length: Math.max(0, renglones - filas.length) }, (_, i) => (
            <tr key={`vacio${i}`} className="vacio">
              <td colSpan={columnas.length}>{i === 0 && filas.length === 0 ? vacio : '\u00a0'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
