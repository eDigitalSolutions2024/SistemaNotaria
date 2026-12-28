// components/ui/Transicion.jsx — animación corta al entrar y al salir del sistema.
// transicion('entrada' | 'salida', nombre, accion): tapa la pantalla, ejecuta la acción (iniciar o
// cerrar sesión) ya tapada y se retira sola. <Transicion /> va una vez en App.
import React, { useEffect, useState } from 'react';
import CheckIcon from '@mui/icons-material/Check';
import LogoutIcon from '@mui/icons-material/Logout';
import Olas from './Olas';
import './Transicion.css';

let abrir = null;

export function transicion(tipo, nombre, accion) {
  if (abrir) abrir({ tipo, nombre, accion });
  else accion();
}

const TAPADA = 380;  // ms: la pantalla ya está cubierta
const DURA = 1700;   // ms: se quita

export default function Transicion() {
  const [actual, setActual] = useState(null);

  useEffect(() => {
    let ocupada = false; // evita que un doble clic la repita
    abrir = (datos) => { if (!ocupada) { ocupada = true; setActual({ ...datos, libre: () => { ocupada = false; } }); } };
    return () => { abrir = null; };
  }, []);

  useEffect(() => {
    if (!actual) return undefined;
    const hacer = setTimeout(actual.accion, TAPADA);
    const quitar = setTimeout(() => { actual.libre(); setActual(null); }, DURA);
    return () => { clearTimeout(hacer); clearTimeout(quitar); };
  }, [actual]);

  if (!actual) return null;
  const entra = actual.tipo === 'entrada';
  const Icono = entra ? CheckIcon : LogoutIcon;

  return (
    <div className={`paso ${actual.tipo}`} role="status">
      <Olas />
      <div className="paso-centro">
        <span className="paso-icono"><Icono /></span>
        <h1>{entra ? 'Hola' : 'Hasta pronto'}{actual.nombre ? `, ${actual.nombre}` : ''}</h1>
        <p>{entra ? 'Entrando al sistema…' : 'Su sesión se cerró.'}</p>
      </div>
    </div>
  );
}
