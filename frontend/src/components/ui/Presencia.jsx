// components/ui/Presencia.jsx — que las cosas también se cierren suave. Al pasar
// `abierta` a falso se conserva lo último que mostraba mientras se desvanece.
// <Presencia abierta={x}>{() => <div className="ui-velo">…</div>}</Presencia>
import React, { useEffect, useRef, useState } from 'react';
import { Dialog } from '@mui/material';
import './animaciones.css';

export default function Presencia({ abierta, children, ms = 220 }) {
  const [montada, setMontada] = useState(!!abierta);
  const ultimo = useRef(null);
  if (abierta) ultimo.current = children();

  useEffect(() => {
    if (abierta) { setMontada(true); return undefined; }
    const espera = setTimeout(() => setMontada(false), ms);
    return () => clearTimeout(espera);
  }, [abierta, ms]);

  if (!abierta && !montada) return null;
  return <div className={abierta ? 'ui-presencia' : 'ui-presencia ui-saliendo'}>{ultimo.current}</div>;
}

// Ventana de Material UI cuyo contenido depende de algo que se borra al cerrar.
export function DialogoSuave({ abierta, children, ...props }) {
  const ultimo = useRef(null);
  if (abierta) ultimo.current = children();
  return <Dialog open={!!abierta} {...props}>{ultimo.current}</Dialog>;
}
