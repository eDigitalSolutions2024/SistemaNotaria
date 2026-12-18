// Barra fija bajo el título: coincidencias en listas y avisos recientes.
import React, { useEffect, useState } from 'react';
import axios from 'axios';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const fecha = (v) => new Date(v).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

export default function BarraNotificaciones({ onVerAlertas }) {
  const [datos, setDatos] = useState({ coincidencias: [], avisos: [] });
  const [abierta, setAbierta] = useState(false);

  useEffect(() => {
    let vivo = true;
    const cargar = () => axios.get(`${API}/notificaciones`)
      .then(({ data }) => { if (vivo) setDatos({ coincidencias: data.coincidencias || [], avisos: data.avisos || [] }); })
      .catch(() => {});
    cargar();
    const t = setInterval(cargar, 60 * 1000);
    window.addEventListener('alertas-actualizadas', cargar);
    return () => { vivo = false; clearInterval(t); window.removeEventListener('alertas-actualizadas', cargar); };
  }, []);

  const { coincidencias, avisos } = datos;
  const total = coincidencias.length + avisos.length;
  const hayListas = coincidencias.length > 0;
  const porRevisar = coincidencias.filter((c) => !c.confirmada).length;
  const confirmadas = coincidencias.length - porRevisar;
  const resumen = [
    porRevisar && `${porRevisar} coincidencia(s) en listas POR REVISAR`,
    confirmadas && `${confirmadas} coincidencia(s) CONFIRMADA(S)`,
    avisos.length && `${avisos.length} aviso(s)`,
  ].filter(Boolean).join(' · ');

  return (
    <div style={{
      background: hayListas ? '#c62828' : total ? '#fff4e5' : '#f5f5f5',
      color: hayListas ? '#fff' : total ? '#663c00' : '#777',
      borderBottom: '1px solid rgba(0,0,0,0.1)', fontSize: 14,
    }}
    >
      <button
        type="button" onClick={() => setAbierta((v) => !v)} disabled={!total} aria-expanded={abierta}
        style={{ all: 'unset', boxSizing: 'border-box', width: '100%', display: 'flex', gap: 10, padding: '8px 16px', cursor: total ? 'pointer' : 'default', fontWeight: total ? 700 : 400 }}
      >
        <span aria-hidden="true">{hayListas ? '⚠️' : '🔔'}</span>
        <span style={{ flex: 1 }}>{total ? resumen : 'Sin notificaciones pendientes'}</span>
        {total > 0 && <span>{abierta ? 'Ocultar ▲' : 'Ver ▼'}</span>}
      </button>

      {abierta && total > 0 && (
        <div style={{ background: '#fff', color: '#222', maxHeight: '40vh', overflowY: 'auto', padding: '4px 16px 10px' }}>
          {coincidencias.map((c) => (
            <div key={c.id} style={{ padding: '8px 0', borderBottom: '1px solid #eee' }}>
              <b style={{ color: '#c62828' }}>{c.confirmada ? 'Coincidencia confirmada' : 'Posible coincidencia por revisar'}:</b>{' '}
              {c.relacion ? `${c.relacion} «${c.sujeto}» del cliente «${c.cliente}»` : `«${c.sujeto}»`} en la lista {c.lista}
              <span style={{ color: '#777', fontSize: 12 }}> · {fecha(c.fecha)}</span>
            </div>
          ))}
          {avisos.map((a) => (
            <div key={a.id} style={{ padding: '8px 0', borderBottom: '1px solid #eee' }}>
              <b>{a.urgente ? 'URGENTE — ' : ''}{a.titulo}:</b> {a.mensaje}
              <span style={{ color: '#777', fontSize: 12 }}> · {fecha(a.fecha)}</span>
            </div>
          ))}
          {hayListas && onVerAlertas && (
            <button type="button" onClick={onVerAlertas} style={{ marginTop: 8, padding: '8px 14px', borderRadius: 8, border: 0, background: '#c62828', color: '#fff', fontWeight: 700, cursor: 'pointer', width: 'auto' }}>
              Ir a revisar alertas
            </button>
          )}
        </div>
      )}
    </div>
  );
}
