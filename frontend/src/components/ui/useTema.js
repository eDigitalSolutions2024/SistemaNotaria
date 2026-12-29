// Colores del sistema que eligió el administrador (azul o café), aplicados en vivo.
import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const SOCKET_ORIGIN = API.replace(/\/api\/?$/, '');
const CLAVE = 'temaSistema';

const poner = (tema) => {
  document.documentElement.dataset.tema = tema;
  localStorage.setItem(CLAVE, tema);
};
// se aplica antes de pintar, para que no parpadee con el color anterior
poner(localStorage.getItem(CLAVE) === 'cafe' ? 'cafe' : 'azul');

export default function useTema() {
  const [tema, setTema] = useState(() => document.documentElement.dataset.tema);

  useEffect(() => {
    const aplicar = (t) => {
      if (t !== 'azul' && t !== 'cafe') return;
      poner(t);
      setTema(t);
    };
    const leer = () => fetch(`${API}/tema`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => aplicar(d?.tema))
      .catch(() => { /* sin red: se queda el último color usado */ });
    leer();
    const socket = io(SOCKET_ORIGIN, { path: '/socket.io' });
    socket.on('app:tema', (d) => aplicar(d?.tema));
    socket.on('connect', leer);
    return () => socket.disconnect();
  }, []);

  return tema;
}
