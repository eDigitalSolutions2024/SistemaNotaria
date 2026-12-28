// components/ui/TablaFija.jsx — tabla que no crece: anchos fijos, por páginas y, al dar
// clic en un renglón, el detalle completo en una ventana (así nada queda cortado sin verse).
// columnas: [{ titulo, ancho, valor: (fila) => contenido }]
// detalle: (fila) => ({ titulo, subtitulo, filas: [[nombre, valor]] })
import React, { useState } from 'react';
import Paginacion from './Paginacion';
import Ventana, { Datos } from './Ventana';
import './base.css';

export default function TablaFija({ columnas, filas, clave, nombre = 'registros', vacio = 'Sin resultados.', detalle, onVer, estilo, Icono, minimo = 700 }) {
  const abrir = onVer || (detalle ? (f) => setViendo(f) : null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [viendo, setViendo] = useState(null);
  const paginas = Math.max(1, Math.ceil(filas.length / limit));
  const actual = Math.min(page, paginas);
  const visto = viendo && detalle ? detalle(viendo) : null;

  return (
    <>
      <div className="ui-table-wrap ui-crece">
        <table className={`ui-table ui-densa ui-fija${limit > 10 ? ' ui-muy-densa' : ''}`} style={{ minWidth: minimo, height: filas.length ? `${(Math.min(limit, filas.length - (actual - 1) * limit) / limit) * 100}%` : 'auto' }}>
          <colgroup>{columnas.map((c) => <col key={c.titulo} style={c.ancho ? { width: c.ancho } : undefined} />)}</colgroup>
          <thead><tr>{columnas.map((c) => <th key={c.titulo}>{c.titulo}</th>)}</tr></thead>
          <tbody key={actual} className="ui-renglones">
            {filas.slice((actual - 1) * limit, actual * limit).map((f, i) => (
              <tr key={clave ? clave(f) : i} style={estilo?.(f)} className={abrir ? 'clic' : undefined} tabIndex={abrir ? 0 : undefined}
                onClick={abrir ? () => abrir(f) : undefined} onKeyDown={abrir ? (e) => e.key === 'Enter' && abrir(f) : undefined}>
                {columnas.map((c) => <td key={c.titulo}><div className="ui-dos">{c.valor(f)}</div></td>)}
              </tr>
            ))}
            {!filas.length && <tr className="vacio"><td colSpan={columnas.length}>{vacio}</td></tr>}
          </tbody>
        </table>
      </div>
      <Paginacion total={filas.length} nombre={nombre} pagina={actual} paginas={paginas} onPagina={setPage} porPagina={limit}
        onPorPagina={(n) => { setLimit(n); setPage(1); }} />
      <Ventana abierta={!!visto} onCerrar={() => setViendo(null)} Icono={Icono} titulo={visto?.titulo} subtitulo={visto?.subtitulo}>
        {visto && <Datos filas={visto.filas} />}
      </Ventana>
    </>
  );
}
