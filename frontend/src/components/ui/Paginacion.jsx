// components/ui/Paginacion.jsx — el único pie de página del sistema: a la izquierda qué
// se está viendo; a la derecha renglones por página y anterior/siguiente.
// total y paginas pueden faltar (el servidor no los dice): entonces manda haySiguiente.
// compacta: para listas angostas, sin el selector de renglones.
import React from 'react';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import './base.css';

export default function Paginacion({
  total, nombre = '', pagina, paginas, onPagina, porPagina, onPorPagina,
  tamanos = [10, 15], haySiguiente, compacta = false,
}) {
  const desde = total === 0 ? 0 : (pagina - 1) * porPagina + 1;
  const hasta = total === undefined ? undefined : Math.min(pagina * porPagina, total);
  const sigue = haySiguiente ?? pagina < paginas;

  return (
    <div className={`ui-pager${compacta ? ' compacta' : ''}`}>
      {total !== undefined && (
        <span className="ui-pager-conteo">{compacta ? '' : 'Mostrando '}<b>{desde}–{hasta}</b> de <b>{total}</b> {nombre}</span>
      )}
      <div className="ui-pager-controles">
        {!compacta && onPorPagina && (
          <div className="ui-pager-tamanos" role="group" aria-label="Renglones por página">
            <span>Por página</span>
            {tamanos.map((n) => (
              <button key={n} type="button" className={n === porPagina ? 'activo' : ''} aria-pressed={n === porPagina} onClick={() => onPorPagina(n)}>{n}</button>
            ))}
          </div>
        )}
        <div className="ui-pager-paginas">
          <button type="button" aria-label="Página anterior" title="Página anterior" disabled={pagina <= 1} onClick={() => onPagina(pagina - 1)}><ChevronLeftIcon fontSize="small" /></button>
          <span>{paginas === undefined ? `Página ${pagina}` : `${compacta ? '' : 'Página '}${pagina} de ${Math.max(1, paginas)}`}</span>
          <button type="button" aria-label="Página siguiente" title="Página siguiente" disabled={!sigue} onClick={() => onPagina(pagina + 1)}><ChevronRightIcon fontSize="small" /></button>
        </div>
      </div>
    </div>
  );
}
