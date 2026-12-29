// Elegir los colores del sistema para todas las computadoras (solo ADMIN).
import React, { useState } from 'react';
import axios from 'axios';
import { Alert } from '@mui/material';
import PaletteIcon from '@mui/icons-material/Palette';
import Boton from '../ui/Boton';
import { Flotante } from '../ui/flotantes';
import { useAuth } from '../../auth/AuthContext';
import { confirmar } from '../ui/dialogos';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const OPCIONES = [
  { id: 'azul', nombre: 'Azul', muestra: ['#0f172a', '#2563eb', '#f1f5f9'] },
  { id: 'cafe', nombre: 'Café Notaría 17', muestra: ['#49352b', '#b49a68', '#f3ede1'] },
];

export default function ColoresSistema() {
  const { token } = useAuth();
  const [guardando, setGuardando] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const actual = document.documentElement.dataset.tema;

  const elegir = async ({ id, nombre }) => {
    if (!await confirmar(`¿Cambiar los colores a «${nombre}» en TODAS las computadoras, incluida la pantalla de inicio de sesión?`)) return;
    setGuardando(id); setMsg(''); setError('');
    try {
      await axios.put(`${API}/tema`, { tema: id }, { headers: { Authorization: `Bearer ${token}` } });
      setMsg(`Colores cambiados a ${nombre}.`);
    } catch (e) {
      setError(e?.response?.data?.msg || 'No se pudo cambiar. Revise que el servidor esté actualizado.');
    } finally {
      setGuardando('');
    }
  };

  return (
    <div className="ui-card" style={{ marginBottom: 14 }}>
      <span className="ui-card-icono"><PaletteIcon /></span>
      <h3>Colores del sistema</h3>
      <p>El cambio se ve al momento en todas las computadoras y en el inicio de sesión. Solo el administrador puede hacerlo.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
        {OPCIONES.map((o) => (
          <div key={o.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, minWidth: 180 }}>
            <span style={{ display: 'flex' }} aria-hidden="true">
              {o.muestra.map((c) => <i key={c} style={{ width: 34, height: 22, background: c, border: '1px solid rgba(0,0,0,.12)' }} />)}
            </span>
            <Boton tipo={actual === o.id ? 'suave' : 'primario'} disabled={actual === o.id} ocupado={guardando === o.id} onClick={() => elegir(o)}>
              {actual === o.id ? `${o.nombre} (en uso)` : `Usar ${o.nombre}`}
            </Boton>
          </div>
        ))}
      </div>
      <Flotante mensaje={msg} />
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
    </div>
  );
}
