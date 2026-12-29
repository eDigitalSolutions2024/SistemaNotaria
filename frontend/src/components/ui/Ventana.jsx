// components/ui/Ventana.jsx — ventana de detalle: icono, título, contenido y botones.
// <Datos filas={[['Usuario', 'Ana'], ...]} /> muestra pares nombre/valor en dos columnas.
import React, { useRef } from 'react';
import { Box, Dialog, DialogActions, DialogContent, IconButton } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import Boton from './Boton';
import './base.css';

const TONOS = { azul: ['var(--t9)', 'var(--t2)'], rojo: ['#fee2e2', '#b91c1c'], verde: ['#dcfce7', '#166534'], gris: ['var(--t48)', 'var(--t12)'] };

export function Datos({ filas }) {
  return (
    <dl className="ui-datos">
      {filas.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([nombre, valor]) => (
        <div key={nombre}><dt>{nombre}</dt><dd>{valor}</dd></div>
      ))}
    </dl>
  );
}

export function Seccion({ titulo, children }) {
  return (
    <section className="ui-seccion">
      <h4>{titulo}</h4>
      {children}
    </section>
  );
}

export default function Ventana(props) {
  // mientras se cierra conserva lo último que mostraba, para desvanecerse con contenido
  const ultimo = useRef(props);
  if (props.abierta) ultimo.current = props;
  const { titulo, subtitulo, Icono, tono = 'azul', acciones, children, ancho = 'sm' } = ultimo.current;
  const { abierta, onCerrar } = props;
  const [fondo, color] = TONOS[tono] || TONOS.azul;
  return (
    <Dialog open={abierta} onClose={onCerrar} maxWidth={ancho} fullWidth>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2.5, py: 2, borderBottom: '1px solid var(--t15)' }}>
        {Icono && <Box sx={{ display: 'inline-flex', p: 1, borderRadius: '12px', background: fondo, color }}><Icono /></Box>}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ fontSize: '1.08rem', fontWeight: 700, color: 'var(--t11)', wordBreak: 'break-word' }}>{titulo}</Box>
          {subtitulo && <Box sx={{ fontSize: 13, color: 'var(--t10)' }}>{subtitulo}</Box>}
        </Box>
        <IconButton size="small" aria-label="Cerrar" onClick={onCerrar}><CloseIcon fontSize="small" /></IconButton>
      </Box>
      <DialogContent sx={{ px: 2.5, py: 2 }}>{children}</DialogContent>
      <DialogActions sx={{ borderTop: '1px solid var(--t15)' }}>
        {acciones}
        <Boton tipo="borde" onClick={onCerrar}>Cerrar</Boton>
      </DialogActions>
    </Dialog>
  );
}
