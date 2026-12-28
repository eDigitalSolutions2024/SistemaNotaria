// components/AgendarCita.jsx — la ventana "Nuevo evento" del calendario, para usarla
// desde otras pantallas: carga los calendarios donde se puede escribir.
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import API_URL from '../api';
import NuevoEventoModal from './NuevoEventoModal';

const getJwt = () => (localStorage.getItem('token') || '').trim().replace(/^bearer\s+/i, '').replace(/^["']|["']$/g, '');

export default function AgendarCita({ inicial, onCerrar, onCreada }) {
  const [calendarios, setCalendarios] = useState(null);
  const abierta = !!inicial;

  useEffect(() => {
    if (!abierta || calendarios) return;
    axios.get(`${API_URL}/calendar/calendars`, { headers: { Authorization: `Bearer ${getJwt()}` } })
      .then(({ data }) => setCalendarios([
        { id: 'primary', name: data?.primary?.name || 'Principal' },
        ...(data?.calendars || []).filter((c) => c.canEdit !== false),
      ]))
      .catch(() => setCalendarios([{ id: 'primary', name: 'Principal' }]));
  }, [abierta, calendarios]);

  // se conserva montada al cerrar para que se desvanezca
  if (!calendarios) return null;
  return (
    <NuevoEventoModal
      open={abierta} initial={inicial} calendars={calendarios} apiBase={API_URL} getJwt={getJwt} account=""
      onClose={onCerrar} onCreated={onCreada}
    />
  );
}
