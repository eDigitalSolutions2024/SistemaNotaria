// src/components/ExpedienteDigital.jsx
// Digitalización del expediente de una escritura: subir escaneos (PDF/imagen)
// por lotes y consultar el historial de escaneos.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Collapse, IconButton, LinearProgress } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import CloseIcon from '@mui/icons-material/Close';

import { useAuth } from '../auth/AuthContext';
import Boton from './ui/Boton';
import Selector from './ui/Selector';
import CampoTexto from './ui/CampoTexto';
import Tarjeta from './ui/Tarjeta';
import { pedirTexto } from './ui/dialogos';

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
    const motivo = await pedirTexto(`Motivo para anular "${doc.nombre}":`);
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
    <Tarjeta>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <h3 className="ui-tarjeta-titulo">
          Expediente digital · {total} documento{total === 1 ? '' : 's'}
        </h3>
        <div style={{ display: 'flex', gap: 8 }}>
          <input ref={inputRef} type="file" multiple accept={ACCEPT} hidden onChange={(e) => agregarArchivos(e.target.files)} />
          <Boton tipo="primario" onClick={() => inputRef.current?.click()} disabled={subiendo}>
            Agregar expediente
          </Boton>
          <Boton tipo="borde" onClick={cargar} disabled={loading}>Refrescar</Boton>
        </div>
      </div>

      {error ? <div style={{ color: '#c62828', fontSize: 13, marginTop: 8 }}>{error}</div> : null}

      {/* Cola de subida */}
      {cola.length > 0 && (
        <div style={{ marginTop: 10, padding: 10, background: 'var(--t46)', borderRadius: 8 }}>
          {cola.map((c, i) => (
            <div key={`${c.file.name}-${i}`} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0' }}>
              <span style={{ flex: 1, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {c.file.name} <span style={{ color: 'var(--t47)' }}>· {fmtSize(c.file.size)}</span>
              </span>
              <Selector
                label="Categoría"
                value={c.categoria}
                disabled={subiendo}
                opciones={categorias.map((k) => ({ valor: k, texto: k }))}
                onChange={(v) => setCola((p) => p.map((x, j) => (j === i ? { ...x, categoria: v } : x)))}
                sx={{ width: 240 }}
              />
              <IconButton size="small" disabled={subiendo} onClick={() => setCola((p) => p.filter((_, j) => j !== i))}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
            <CampoTexto label="Nota del escaneo (opcional)" value={nota} disabled={subiendo} onChange={setNota} inputProps={{ maxLength: 300, 'aria-label': 'Nota del escaneo' }} sx={{ flex: 1 }} />
            <Boton tipo="primario" grande onClick={subir} disabled={subiendo}>
              {subiendo ? `Subiendo ${progreso}%` : `Subir ${cola.length}`}
            </Boton>
          </div>
          {subiendo && <LinearProgress variant="determinate" value={progreso} style={{ marginTop: 8 }} />}
        </div>
      )}

      {/* Historial de escaneos */}
      <div style={{ marginTop: 12 }}>
        {loading && !lotes.length ? <span style={{ fontSize: 12, color: 'var(--t32)' }}>Cargando…</span> : null}
        {!loading && !lotes.length && !error ? (
          <span style={{ fontSize: 12, color: 'var(--t32)' }}>Aún no hay documentos digitalizados para {tipo === 'Protocolito' ? 'este protocolito' : 'esta escritura'}.</span>
        ) : null}

        {lotes.map((l, idx) => {
          const abierto = !!abiertos[l.lote];
          return (
            <div key={l.lote} className={`esc-lote ${abierto ? 'abierto' : ''}`}>
              <button
                type="button"
                className="esc-lote-cab"
                aria-expanded={abierto}
                onClick={() => setAbiertos((p) => ({ ...p, [l.lote]: !p[l.lote] }))}
              >
                <span className="esc-lote-icono"><FolderOutlinedIcon fontSize="small" /></span>
                <span className="esc-lote-texto">
                  <strong>Escaneo #{lotes.length - idx}{l.nota ? <em>{l.nota}</em> : null}</strong>
                  <small>{fmtDT(l.fecha)} · {l.subidoPor || '—'}</small>
                </span>
                <span className="esc-lote-conteo">{l.documentos.length} archivo{l.documentos.length === 1 ? '' : 's'}</span>
                <ExpandMoreIcon className="esc-lote-flecha" fontSize="small" />
              </button>

              <Collapse in={abierto} unmountOnExit>
                <div className="esc-lote-archivos">
                  {l.documentos.map((d) => (
                    <div key={d.id} className={`esc-archivo ${d.anulado ? 'anulado' : ''}`}>
                      <InsertDriveFileOutlinedIcon className="esc-archivo-icono" fontSize="small" />
                      <div className="esc-archivo-texto">
                        <strong title={d.nombre}>{d.nombre}</strong>
                        <span>
                          <b>{d.categoria}</b>
                          {d.general && <b className="azul" title="Escaneado en el expediente del cliente; aplica a todos sus trámites">General del cliente</b>}
                          {d.persona && <b>{d.persona}</b>}
                          <small>{fmtSize(d.bytes)}</small>
                        </span>
                        {d.anulado && <small className="motivo">Anulado: {d.anuladoMotivo}</small>}
                      </div>
                      {!d.anulado && (
                        <div className="esc-botonera">
                          <Boton onClick={() => abrir(d)}>Ver</Boton>
                          <Boton tipo="borde" onClick={() => abrir(d, true)}>Descargar</Boton>
                          {esAdmin && <Boton tipo="peligro" onClick={() => anular(d)}>Anular</Boton>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </Collapse>
            </div>
          );
        })}
      </div>
    </Tarjeta>
  );
}
