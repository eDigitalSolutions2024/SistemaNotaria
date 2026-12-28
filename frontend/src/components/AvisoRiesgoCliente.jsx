// src/components/AvisoRiesgoCliente.jsx
// Aviso al capturar un acto de un cliente de riesgo alto, PEP o en una lista
// (Fracc. V). Solo para administrador, abogados y asistentes.
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, AlertTitle } from '@mui/material';
import { useAuth } from '../auth/AuthContext';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';

export default function AvisoRiesgoCliente({ clienteId, nombre }) {
  const { user } = useAuth();
  const permitido = ['ADMIN', 'ABOGADO', 'ASISTENTE'].includes(String(user?.role || '').toUpperCase());
  const [motivos, setMotivos] = useState([]);

  useEffect(() => {
    setMotivos([]);
    if (!permitido || !clienteId) return undefined;
    let vivo = true;
    axios.get(`${API}/listas/aviso-cliente`, {
      params: { clienteId, nombre },
    })
      .then(({ data }) => { if (vivo) setMotivos(data?.motivos || []); })
      .catch(() => {}); // el aviso nunca estorba la captura
    return () => { vivo = false; };
  }, [clienteId, nombre, permitido]);

  if (!motivos.length) return null;
  const enLista = motivos.some((m) => /coincidencia/i.test(m) && !/parcial/i.test(m)); // que no pase desapercibido
  return (
    <Alert
      severity={enLista ? 'error' : 'warning'} variant={enLista ? 'filled' : 'standard'}
      sx={{ my: 1, width: '100%', ...(enLista ? { fontSize: 16, border: '3px solid #7f0000' } : {}) }}
    >
      <AlertTitle sx={enLista ? { fontSize: 22, fontWeight: 800 } : undefined}>
        {enLista ? 'ALERTA: COINCIDENCIA EN LISTAS — revise antes de continuar' : 'Revise antes de celebrar el acto'}
      </AlertTitle>
      {motivos.map((m) => <div key={m}>{m}</div>)}
      <div style={{ marginTop: 6, fontSize: 12, opacity: 0.85 }}>Información confidencial: no la comente con el cliente.</div>
    </Alert>
  );
}
