// components/ui/AvisoVolumen.jsx — encabezado de Escrituras y Protocolito: título y volumen actual en
// una sola franja. Azul mientras hay espacio, ámbar al acercarse (50 o menos) y roja al final (20 o menos).
// avance: 0–100 para la barra (opcional). children: botones y estado, a la derecha.
import React from 'react';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import './AvisoVolumen.css';

export default function AvisoVolumen({ encabezado, Icono, volumen, faltan, unidad, avance, titulo, children }) {
  const hayVolumen = volumen !== undefined;
  const nivel = !hayVolumen || faltan > 50 ? 'azul' : faltan > 20 ? 'ambar' : 'rojo';
  const Marca = nivel === 'azul' ? Icono : WarningAmberIcon;
  const nota = nivel === 'rojo' ? '¡El volumen está por terminar!' : nivel === 'ambar' ? 'El volumen se está acabando' : '';

  return (
    <header className={`aviso-vol ${nivel}`} title={titulo}>
      <span className="aviso-vol-icono"><Marca /></span>
      <h2>{encabezado}</h2>
      {hayVolumen && (
        <>
          <div className="aviso-vol-numero"><small>Volumen</small><strong>{volumen || '—'}</strong></div>
          <div className="aviso-vol-faltan">
            <span><b>{faltan}</b> {unidad}{faltan === 1 ? '' : 's'} para cambiar de volumen</span>
            {nota && <em>{nota}</em>}
            {avance !== undefined && (
              <span className="aviso-vol-avance">
                <span className="aviso-vol-barra"><span style={{ width: `${Math.max(1, Math.min(100, avance))}%` }} /></span>
                <small>{Math.round(Math.max(0, Math.min(100, avance)))} % usado</small>
              </span>
            )}
          </div>
        </>
      )}
      <div className="aviso-vol-lado">{children}</div>
    </header>
  );
}
