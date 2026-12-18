// Pestaña "Movimientos" del expediente: quién hizo qué, con fecha y hora.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Button, TextField, MenuItem, Chip, LinearProgress } from '@mui/material';

const fmt = (v) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'medium' });
};
const valor = (v) => {
  if (v === undefined || v === null || v === '') return '—';
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
};

export default function MovimientosExpediente({ url, params }) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [categoria, setCategoria] = useState('');

  const cargar = useCallback(async () => {
    setError('');
    setLista(null);
    try {
      const { data } = await axios.get(url, { params });
      setLista(data.movimientos || []);
    } catch (e) {
      setError(e?.response?.data?.msg || 'No se pudieron cargar los movimientos');
      setLista([]);
    }
  }, [url, params]);

  useEffect(() => { cargar(); }, [cargar]);

  const categorias = useMemo(() => [...new Set((lista || []).map((m) => m.categoria))].sort(), [lista]);
  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (lista || []).filter((m) => (!categoria || m.categoria === categoria)
      && (!t || `${m.usuario} ${m.movimiento} ${m.detalle}`.toLowerCase().includes(t)));
  }, [lista, q, categoria]);

  return (
    <div className="exp-card">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
        <b style={{ flex: 1 }}>Movimientos del expediente{lista ? ` (${visibles.length})` : ''}</b>
        <TextField size="small" label="Buscar usuario o movimiento" value={q} onChange={(e) => setQ(e.target.value)} />
        <TextField select size="small" label="Tipo" value={categoria} onChange={(e) => setCategoria(e.target.value)} style={{ width: 170 }}>
          <MenuItem value="">Todos</MenuItem>
          {categorias.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
        </TextField>
        <Button variant="outlined" onClick={cargar} disabled={!lista}>Actualizar</Button>
      </div>

      {!lista && <LinearProgress />}
      {error && <div style={{ color: '#c62828', fontSize: 13 }}>{error}</div>}
      {lista && !error && !visibles.length && <div style={{ fontSize: 13, color: '#666' }}>Sin movimientos.</div>}

      {visibles.map((m, i) => (
        <div key={`${m.fecha}-${i}`} style={{ padding: '8px 0', borderTop: '1px solid #eee' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
            <span style={{ color: '#555', minWidth: 190 }}>{fmt(m.fecha)}</span>
            <Chip size="small" variant="outlined" label={m.categoria} />
            <b>{m.usuario}</b>
            <span>{m.movimiento}</span>
          </div>
          {m.detalle && <div style={{ fontSize: 12, color: '#666', marginTop: 2, overflowWrap: 'anywhere' }}>{m.detalle}</div>}
          {(m.cambios || []).map((c, j) => (
            <div key={j} style={{ fontSize: 12, marginLeft: 12, overflowWrap: 'anywhere' }}>
              <b>{c.etiqueta || c.campo}:</b> {valor(c.antes)} → {valor(c.despues)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
