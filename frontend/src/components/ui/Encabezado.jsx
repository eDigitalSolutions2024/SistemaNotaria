// components/ui/Encabezado.jsx — título de pantalla con sus pestañas.
// pestanas: [{ id, texto, Icono }]
import React from 'react';
import useIndicador from './useIndicador';
import './base.css';

export default function Encabezado({ titulo, detalle, Icono, pestanas = [], activa, onCambiar, children }) {
  const [refPestanas, indicador] = useIndicador(activa);
  return (
    <header className="ui-head">
      <div className="ui-head-titulo">
        {Icono && <span className="ui-head-icono"><Icono /></span>}
        <div>
          <h2>{titulo}</h2>
          {detalle && <p>{detalle}</p>}
        </div>
      </div>
      {pestanas.length > 0 && (
        <nav ref={refPestanas} className={`ui-tabs${indicador ? ' con-indicador' : ''}`}>
          {indicador && <span className="ui-indicador" style={indicador} />}
          {pestanas.map(({ id, texto, Icono }) => (
            <button key={id} type="button" data-activo={activa === id ? '' : undefined} className={activa === id ? 'active' : ''} onClick={() => onCambiar(id)}>
              {Icono && <Icono sx={{ fontSize: 17 }} />} {texto}
            </button>
          ))}
        </nav>
      )}
      {/* filtros de la pantalla, en su propio renglón dentro de la tarjeta */}
      {children && <div className="ui-head-extra">{children}</div>}
    </header>
  );
}
