// components/ui/flotantes.js — avisos que aparecen en una esquina y se van solos.
//   notificar('Guardado');              desde cualquier código
//   <Flotante mensaje={aviso} />        cuando el mensaje ya vive en un estado
// <Flotantes /> debe estar montado una sola vez (App.js).
import React, { useEffect, useState } from 'react';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import './base.css';

let agregar = null;
let consecutivo = 0;
export const notificar = (texto) => { if (texto) agregar?.(String(texto)); };

export function Flotante({ mensaje, disparo }) {
  useEffect(() => { notificar(mensaje); }, [mensaje, disparo]);
  return null;
}

function Uno({ texto, onFin }) {
  const [saliendo, setSaliendo] = useState(false);
  useEffect(() => {
    const espera = setTimeout(() => setSaliendo(true), Math.min(9000, 3200 + texto.length * 30));
    return () => clearTimeout(espera);
  }, [texto]);
  return (
    <button type="button" title="Cerrar" className={`ui-flotante${saliendo ? ' saliendo' : ''}`}
      onClick={() => setSaliendo(true)} onAnimationEnd={() => saliendo && onFin()}>
      <CheckCircleIcon sx={{ fontSize: 20, color: '#16a34a' }} />
      <span>{texto}</span>
    </button>
  );
}

export default function Flotantes() {
  const [lista, setLista] = useState([]);
  useEffect(() => {
    // el mismo mensaje no se apila dos veces
    agregar = (texto) => setLista((l) => [...l.filter((a) => a.texto !== texto), { id: (consecutivo += 1), texto }].slice(-4));
    return () => { agregar = null; };
  }, []);
  return (
    <div className="ui-flotantes" role="status" aria-live="polite">
      {lista.map((a) => <Uno key={a.id} texto={a.texto} onFin={() => setLista((l) => l.filter((x) => x.id !== a.id))} />)}
    </div>
  );
}
