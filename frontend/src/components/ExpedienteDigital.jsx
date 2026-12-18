// src/components/ExpedienteDigital.jsx
// Digitalización del expediente de una escritura: subir escaneos (PDF/imagen)
// por lotes y consultar el historial de escaneos.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Button, TextField, MenuItem, Chip, IconButton, LinearProgress } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';

import { useAuth } from '../auth/AuthContext';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const MAX_MB = 30;
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.tif,.tiff,application/pdf,image/*';

const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtDT = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
};

export default function ExpedienteDigital({ control, tipo = 'Escritura', onCobertura }) {
  const { user } = useAuth();
  const esAdmin = [].concat(user?.roles || [], user?.rol || [], user?.role || [])
    .some((r) => String(r).toUpperCase() === 'ADMIN');

  const inputRef = useRef(null);
  const [categorias, setCategorias] = useState(['Otros']);
  const [lotes, setLotes] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [cola, setCola] = useState([]); // [{file, categoria}]
  const [nota, setNota] = useState('');
  const [progreso, setProgreso] = useState(null); // null | 0..100
  const [abiertos, setAbiertos] = useState({});

  const cargar = useCallback(async () => {
    if (control == null) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await axios.get(`${API}/expediente-digital/${control}`, { params: { tipo } });
      setCategorias(data.categorias || ['Otros']);
      setLotes(data.lotes || []);
      setTotal(data.total || 0);
      onCobertura?.(data.cobertura || {});
      setAbiertos((prev) => (Object.keys(prev).length || !data.lotes?.length ? prev : { [data.lotes[0].lote]: true }));
    } catch (e) {
      setError(e?.response?.data?.msg || 'No se pudo cargar el expediente digital');
    } finally {
      setLoading(false);
    }
  }, [control, tipo]);

  useEffect(() => { cargar(); }, [cargar]);

  const agregarArchivos = (fileList) => {
    const nuevos = [];
    for (const f of Array.from(fileList || [])) {
      if (f.size > MAX_MB * 1048576) { setError(`"${f.name}" excede ${MAX_MB} MB`); continue; }
      nuevos.push({ file: f, categoria: 'Otros' });
    }
    if (nuevos.length) setError('');
    setCola((prev) => [...prev, ...nuevos].slice(0, 20));
    if (inputRef.current) inputRef.current.value = '';
  };

  const subir = async () => {
    if (!cola.length) return;
    const fd = new FormData();
    cola.forEach((c) => fd.append('archivos', c.file));
    fd.append('categorias', JSON.stringify(cola.map((c) => c.categoria)));
    fd.append('nota', nota);
    setError('');
    setProgreso(0);
    try {
      await axios.post(`${API}/expediente-digital/${control}`, fd, {
        params: { tipo },
        onUploadProgress: (ev) => ev.total && setProgreso(Math.round((ev.loaded * 100) / ev.total)),
      });
      setCola([]);
      setNota('');
      setAbiertos({});
      await cargar();
    } catch (e) {
      setError(e?.response?.data?.msg || 'No se pudieron subir los documentos');
    } finally {
      setProgreso(null);
    }
  };

  // Los archivos requieren el token, así que se piden como blob.
  const abrir = async (doc, descargar = false) => {
    try {
      const { data } = await axios.get(`${API}/expediente-digital/${control}/archivo/${doc.id}`, {
        params: { tipo, ...(descargar ? { descargar: 1 } : {}) },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(new Blob([data], { type: doc.mime }));
      if (descargar) {
        const a = document.createElement('a');
        a.href = url; a.download = doc.nombre; a.click();
      } else {
        window.open(url, '_blank', 'noopener');
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      setError('No se pudo abrir el documento (¿ya no está en el servidor?)');
    }
  };

  const anular = async (doc) => {
    const motivo = window.prompt(`Motivo para anular "${doc.nombre}":`);
    if (!motivo || !motivo.trim()) return;
    try {
      await axios.post(`${API}/expediente-digital/${control}/archivo/${doc.id}/anular`, { motivo }, { params: { tipo } });
      await cargar();
    } catch (e) {
      setError(e?.response?.data?.msg || 'No se pudo anular el documento');
    }
  };

  const subiendo = progreso !== null;

  return (
    <div style={{ marginTop: 12, padding: 12, border: '1px solid #eee', borderRadius: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0 }}>
          Expediente digital <span style={{ fontSize: 13, color: '#666', fontWeight: 400 }}>({total} documento{total === 1 ? '' : 's'})</span>
        </h3>
        <div style={{ display: 'flex', gap: 8 }}>
          <input ref={inputRef} type="file" multiple accept={ACCEPT} hidden onChange={(e) => agregarArchivos(e.target.files)} />
          <Button size="small" variant="outlined" onClick={() => inputRef.current?.click()} disabled={subiendo}>
            Agregar expediente
          </Button>
          <Button size="small" variant="outlined" onClick={cargar} disabled={loading}>Refrescar</Button>
        </div>
      </div>

      {error ? <div style={{ color: '#c62828', fontSize: 13, marginTop: 8 }}>{error}</div> : null}

      {/* Cola de subida */}
      {cola.length > 0 && (
        <div style={{ marginTop: 10, padding: 10, background: '#f7faff', borderRadius: 8 }}>
          {cola.map((c, i) => (
            <div key={`${c.file.name}-${i}`} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0' }}>
              <span style={{ flex: 1, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {c.file.name} <span style={{ color: '#777' }}>· {fmtSize(c.file.size)}</span>
              </span>
              <TextField
                select size="small" value={c.categoria} style={{ width: 220 }} disabled={subiendo}
                onChange={(e) => setCola((p) => p.map((x, j) => (j === i ? { ...x, categoria: e.target.value } : x)))}
              >
                {categorias.map((k) => <MenuItem key={k} value={k}>{k}</MenuItem>)}
              </TextField>
              <IconButton size="small" disabled={subiendo} onClick={() => setCola((p) => p.filter((_, j) => j !== i))}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
            <TextField
              size="small" fullWidth label="Nota del escaneo (opcional)" value={nota} disabled={subiendo}
              onChange={(e) => setNota(e.target.value)} inputProps={{ maxLength: 300 }}
            />
            <Button variant="contained" onClick={subir} disabled={subiendo} style={{ whiteSpace: 'nowrap' }}>
              {subiendo ? `Subiendo ${progreso}%` : `Subir ${cola.length}`}
            </Button>
          </div>
          {subiendo && <LinearProgress variant="determinate" value={progreso} style={{ marginTop: 8 }} />}
        </div>
      )}

      {/* Historial de escaneos */}
      <div style={{ marginTop: 12 }}>
        {loading && !lotes.length ? <span style={{ fontSize: 12, color: '#666' }}>Cargando…</span> : null}
        {!loading && !lotes.length && !error ? (
          <span style={{ fontSize: 12, color: '#666' }}>Aún no hay documentos digitalizados para {tipo === 'Protocolito' ? 'este protocolito' : 'esta escritura'}.</span>
        ) : null}

        {lotes.map((l, idx) => {
          const abierto = !!abiertos[l.lote];
          return (
            <div key={l.lote} style={{ border: '1px solid #e6e6e6', borderRadius: 8, marginBottom: 8 }}>
              <div
                onClick={() => setAbiertos((p) => ({ ...p, [l.lote]: !p[l.lote] }))}
                style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 10px', cursor: 'pointer', background: '#fafafa', borderRadius: 8 }}
              >
                <div style={{ fontSize: 13 }}>
                  <b>Escaneo #{lotes.length - idx}</b> · {fmtDT(l.fecha)} · {l.subidoPor || '—'}
                  {l.nota ? <span style={{ color: '#666' }}> — {l.nota}</span> : null}
                </div>
                <div style={{ fontSize: 12, color: '#666' }}>{l.documentos.length} archivo(s) {abierto ? '▲' : '▼'}</div>
              </div>

              {abierto && (
                <div style={{ padding: '4px 10px 8px' }}>
                  {l.documentos.map((d) => (
                    <div key={d.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '5px 0', borderBottom: '1px solid #f0f0f0', opacity: d.anulado ? 0.55 : 1 }}>
                      <Chip size="small" label={d.categoria} />
                      {d.general && <Chip size="small" variant="outlined" color="info" label="General del cliente" title="Escaneado en el expediente del cliente; aplica a todos sus trámites" />}
                      {d.persona && <Chip size="small" variant="outlined" label={d.persona} />}
                      <span style={{ flex: 1, fontSize: 13, textDecoration: d.anulado ? 'line-through' : 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.nombre}>
                        {d.nombre} <span style={{ color: '#777' }}>· {fmtSize(d.bytes)}</span>
                      </span>
                      {d.anulado ? (
                        <span style={{ fontSize: 12, color: '#c62828' }} title={d.anuladoMotivo}>Anulado: {d.anuladoMotivo}</span>
                      ) : (
                        <>
                          <Button size="small" onClick={() => abrir(d)}>Ver</Button>
                          <Button size="small" onClick={() => abrir(d, true)}>Descargar</Button>
                          {esAdmin && <Button size="small" color="error" onClick={() => anular(d)}>Anular</Button>}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
