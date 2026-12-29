// src/components/SplashScreen.jsx — pantalla de bienvenida: fondo liso, logo y nombre.
import React, { useEffect, useState } from 'react';
import '../css/Login.css';
import Olas from './ui/Olas';

export default function SplashScreen({ onFinish, duration = 3000 }) {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const fadeMs = 550;
    const outTimer = setTimeout(() => setFadingOut(true), Math.max(0, duration - fadeMs));
    const doneTimer = setTimeout(() => onFinish && onFinish(), duration);
    return () => { clearTimeout(outTimer); clearTimeout(doneTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duration]);

  return (
    <div className={`bienvenida fondo-n17${fadingOut ? ' saliendo' : ''}`}>
      <Olas />
      <div>
        <img src="/logo-n17.svg" alt="Notaría 17" />
        <h1>Notaría Pública No. 17</h1>
        <p>Ciudad Juárez, Chihuahua</p>
        <span className="bienvenida-barra"><i style={{ animationDuration: `${duration}ms` }} /></span>
      </div>
    </div>
  );
}
