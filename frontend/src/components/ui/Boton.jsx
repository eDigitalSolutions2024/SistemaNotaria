// components/ui/Boton.jsx — botón único del sistema.
// tipo: primario | suave | borde | exito | aviso | peligro. El resto de props son las de MUI Button.
// El tamaño normal es compacto (cabe en un renglón de tabla); "grande" es para la acción principal.
import React, { useEffect, useState } from 'react';
import { Button, CircularProgress } from '@mui/material';

// [fondo, texto, borde, fondo al pasar, texto al pasar]
const TIPOS = {
  primario: ['#2563eb', '#fff', '#2563eb', '#1d4ed8', '#fff'],
  suave: ['#eff6ff', '#1d4ed8', '#dbeafe', '#2563eb', '#fff'],
  borde: ['#fff', '#334155', '#e2e8f0', '#f8fafc', '#2563eb'],
  exito: ['#ecfdf5', '#047857', '#d1fae5', '#059669', '#fff'],
  aviso: ['#ea580c', '#fff', '#ea580c', '#c2410c', '#fff'],
  peligro: ['#fef2f2', '#b91c1c', '#fee2e2', '#dc2626', '#fff'],
};

// la palomita se dibuja cuando `listo` pasa a verdadero (o cambia de número) y se va sola
function usePalomita(listo) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!listo) return undefined;
    setVisible(true);
    const espera = setTimeout(() => setVisible(false), 1800);
    return () => clearTimeout(espera);
  }, [listo]);
  return visible;
}

const Palomita = () => <svg className="ui-palomita" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg>;

const Boton = React.forwardRef(function Boton({ tipo = 'suave', grande, ocupado, listo, fullWidth, disabled, startIcon, children, sx, ...props }, ref) {
  const [fondo, texto, borde, fondoSobre, textoSobre] = TIPOS[tipo] || TIPOS.suave;
  const hecho = usePalomita(listo);
  return (
    <Button
      ref={ref} disableElevation fullWidth={fullWidth} disabled={disabled || ocupado}
      startIcon={ocupado ? <CircularProgress size={14} color="inherit" /> : hecho ? <Palomita /> : startIcon}
      sx={{
        '&.MuiButton-root': {
          width: fullWidth ? '100%' : 'auto', maxWidth: '100%', minWidth: 0, m: 0, flexShrink: 0,
          height: grande ? 38 : 30, px: grande ? 2.5 : 1.5, py: 0,
          borderRadius: grande ? '11px' : '9px', border: `1px solid ${borde}`, background: fondo, color: texto,
          textTransform: 'none', fontWeight: 600, fontSize: grande ? 14 : 13, lineHeight: 1, whiteSpace: 'nowrap',
          transition: 'background-color .15s, color .15s, border-color .15s, box-shadow .15s, transform .1s',
        },
        '&.MuiButton-root:hover': { background: fondoSobre, color: textoSobre, borderColor: tipo === 'borde' ? '#2563eb' : fondoSobre, boxShadow: '0 4px 12px rgba(15, 23, 42, .14)' },
        '&.MuiButton-root:active': { transform: 'scale(.96)' },
        '&.MuiButton-root.Mui-focusVisible': { boxShadow: '0 0 0 3px rgba(37, 99, 235, .3)' },
        '&.MuiButton-root.Mui-disabled': { background: '#f1f5f9', color: '#94a3b8', borderColor: '#e2e8f0' },
        '& .MuiButton-startIcon': { mr: 0.75 },
        '& .MuiButton-startIcon > *:nth-of-type(1)': { fontSize: grande ? 18 : 16 },
        ...sx,
      }}
      {...props}
    >
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.4 }}>{children}</span>
    </Button>
  );
});

export default Boton;
