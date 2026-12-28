// components/ui/Pastilla.jsx — aviso compacto para la barra superior: botón con contador
// que abre un panel flotante. No ocupa alto en la pantalla.
// amplio: { titulo, detalle, accion, resumen, onAccion } lo muestra a lo ancho, con descripción.
// children puede ser una función que recibe `cerrar`.
import React, { useState } from 'react';
import { Popover } from '@mui/material';
import './base.css';

export default function Pastilla({ tono = 'gris', Icono, texto, conteo, titulo, amplio, children }) {
  const [ancla, setAncla] = useState(null);
  const [abierta, setAbierta] = useState(false); // el ancla se conserva mientras se cierra
  const cerrar = () => setAbierta(false);
  return (
    <>
      <button
        type="button" className={`${amplio ? 'ui-franja' : 'ui-pastilla'} ${tono}`} aria-expanded={abierta}
        aria-label={amplio ? undefined : titulo} title={amplio ? amplio.resumen : titulo}
        onClick={(e) => { setAncla(e.currentTarget); setAbierta(true); }}
      >
        {amplio ? (
          <>
            <span className="ui-franja-icono"><Icono sx={{ fontSize: 20 }} /></span>
            <span className="ui-franja-texto"><strong>{amplio.titulo}</strong><small>{amplio.detalle}</small></span>
            <span
              className="ui-franja-accion"
              onClick={amplio.onAccion ? (e) => { e.stopPropagation(); amplio.onAccion(); } : undefined}
            >{amplio.accion}</span>
          </>
        ) : (
          <>
            <Icono sx={{ fontSize: 18 }} />
            {texto && <span className="ui-pastilla-texto">{texto}</span>}
            {conteo > 0 && <b>{conteo}</b>}
          </>
        )}
      </button>
      <Popover
        open={abierta} anchorEl={ancla} onClose={cerrar}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { mt: 1.25, width: 440, maxWidth: 'calc(100vw - 32px)', borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 20px 50px rgba(15,23,42,.2)' } } }}
      >
        <div className="ui-panel">
          <h4>{titulo}</h4>
          <div className="ui-panel-cuerpo">{typeof children === 'function' ? children(cerrar) : children}</div>
        </div>
      </Popover>
    </>
  );
}
