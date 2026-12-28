// components/ui/dialogos.js — avisos, confirmaciones y preguntas del sistema.
// Sustituyen a alert / confirm / prompt del navegador y devuelven una promesa:
//   await avisar('Guardado');  if (!(await confirmar('¿Eliminar?'))) return;
//   const motivo = await pedirTexto('Motivo:');   // null si se cancela
// <Dialogos /> debe estar montado una sola vez (App.js).
import React, { useEffect, useRef, useState } from 'react';
import { Box, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from '@mui/material';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import Boton from './Boton';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import EditNoteIcon from '@mui/icons-material/EditNote';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

let abrir = null;
const pedir = (tipo, mensaje, inicial = '') => {
  if (!abrir) { // sin el componente montado se usa el del navegador
    if (tipo === 'confirmar') return Promise.resolve(window.confirm(mensaje));
    if (tipo === 'texto') return Promise.resolve(window.prompt(mensaje, inicial));
    return Promise.resolve(window.alert(mensaje));
  }
  return new Promise((resolver) => abrir({ tipo, mensaje: String(mensaje ?? ''), inicial, resolver }));
};

export const avisar = (mensaje) => pedir('aviso', mensaje);
export const confirmar = (mensaje) => pedir('confirmar', mensaje);
export const pedirTexto = (mensaje, inicial) => pedir('texto', mensaje, inicial);

const PELIGRO = /eliminar|borrar|quitar|anular|cancelar|dar de baja|no podr[áa]/i;
const FALLA = /error|no se pudo|❌/i;

export default function Dialogos() {
  const [cola, setCola] = useState([]);
  const [texto, setTexto] = useState('');
  const actual = cola[0];
  const ultimo = useRef(null); // se sigue mostrando mientras la ventana se cierra
  if (actual) ultimo.current = actual;

  useEffect(() => {
    abrir = (d) => setCola((c) => [...c, d]);
    return () => { abrir = null; };
  }, []);
  useEffect(() => { if (actual) setTexto(actual.inicial ?? ''); }, [actual]);

  if (!ultimo.current) return null;
  const { tipo, mensaje } = ultimo.current;
  const cerrar = (valor) => { if (!actual) return; actual.resolver(valor); setCola((c) => c.slice(1)); };
  const cancelar = () => cerrar(tipo === 'confirmar' ? false : tipo === 'texto' ? null : undefined);
  const aceptar = () => cerrar(tipo === 'confirmar' ? true : tipo === 'texto' ? texto : undefined);

  const alerta = tipo === 'aviso' ? FALLA.test(mensaje) : PELIGRO.test(mensaje);
  const Icono = alerta ? WarningAmberIcon : tipo === 'confirmar' ? HelpOutlineIcon : tipo === 'texto' ? EditNoteIcon : InfoOutlinedIcon;
  const titulo = { aviso: alerta ? 'Atención' : 'Aviso', confirmar: 'Confirmar', texto: 'Se necesita un dato' }[tipo];

  return (
    <Dialog open={!!actual} onClose={cancelar} maxWidth="xs" fullWidth sx={{ zIndex: 20000 }}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
        <Box sx={{ display: 'inline-flex', p: 0.75, borderRadius: '10px', background: alerta ? '#fee2e2' : '#eff6ff', color: alerta ? '#b91c1c' : '#1d4ed8' }}>
          <Icono fontSize="small" />
        </Box>
        {titulo}
      </DialogTitle>
      <DialogContent>
        <Box sx={{ whiteSpace: 'pre-line', color: '#334155', fontSize: 14.5, mb: tipo === 'texto' ? 1.5 : 0 }}>{mensaje}</Box>
        {tipo === 'texto' && (
          <TextField
            autoFocus fullWidth size="small" value={texto} onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); aceptar(); } }}
          />
        )}
      </DialogContent>
      <DialogActions>
        {tipo !== 'aviso' && <Boton tipo="borde" onClick={cancelar}>Cancelar</Boton>}
        <Boton tipo={alerta && tipo !== 'aviso' ? 'peligro' : 'primario'} onClick={aceptar} autoFocus={tipo !== 'texto'}>Aceptar</Boton>
      </DialogActions>
    </Dialog>
  );
}
