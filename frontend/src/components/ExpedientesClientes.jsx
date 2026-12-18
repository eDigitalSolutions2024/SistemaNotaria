// src/components/ExpedientesClientes.jsx
// Módulo "Expedientes": el expediente digital parte del CLIENTE. Aquí se busca
// al cliente (solo los que ya tienen escritura o protocolito), se ven sus
// personas y trámites y se escanean documentos generales o ligados a un
// trámite/persona. Lo que se sube aquí aparece en el modal de Estatus de la
// escritura (y viceversa).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { Button, TextField, MenuItem, Chip, IconButton, LinearProgress, Tabs, Tab, Badge } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HistoryIcon from '@mui/icons-material/History';

import { useAuth } from '../auth/AuthContext';
import { HistorialExpediente } from './HistorialExpediente';
import ResumenExpediente, { datosPendientes } from './ResumenExpediente';
import ComplementoAbogado from './ComplementoAbogado';
import MovimientosExpediente from './MovimientosExpediente';
import AvisoRiesgoCliente from './AvisoRiesgoCliente';
import '../css/Expedientes.css';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/expediente-digital`;
const MAX_MB = 30;
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.tif,.tiff,application/pdf,image/*';

// Documentos que normalmente integran el expediente (el resto de categorías es opcional).
const BASICAS = ['Identificación', 'CURP', 'Acta de nacimiento', 'Const. Sit. Fiscal', 'Predial'];

const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtDT = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
};
const keyTramite = (t) => `${t.tipo}:${t.control}`;
const card = { padding: 12, border: '1px solid #eee', borderRadius: 10, background: '#fff' };

export default function ExpedientesClientes({ clienteInicial = null, personaInicial = null }) {
  const { esAdminReal } = useAuth();
  // Anular solo lo puede el admin real y no mientras mira "como" otro usuario.
  const [verComo, setVerComo] = useState(''); // '' = yo; id = ver como ese usuario (solo ADMIN)
  const [usuarios, setUsuarios] = useState([]);
  const vc = useMemo(() => (verComo ? { verComo } : {}), [verComo]);
  const esAdmin = !!esAdminReal && !verComo;

  useEffect(() => {
    if (!esAdminReal) return;
    axios.get(`${BASE}/usuarios`).then(({ data }) => setUsuarios(data.usuarios || [])).catch(() => {});
  }, [esAdminReal]);

  /* ── buscador ── */
  const [q, setQ] = useState('');
  const [clientes, setClientes] = useState([]);
  const [buscando, setBuscando] = useState(false);
  const [errLista, setErrLista] = useState('');
  const [sel, setSel] = useState(clienteInicial); // id de cliente
  const cambiarVista = (v) => { setSel(null); setVerComo(v); };

  // Se sube cada vez que cambia el expediente abierto (se subió un documento, se completó
  // un dato…) para que el semáforo y el conteo de la lista no se queden con datos viejos.
  const [tickLista, setTickLista] = useState(0);
  const primeraCarga = useRef(true);
  useEffect(() => {
    let vivo = true;
    const silencioso = !primeraCarga.current && tickLista > 0;
    const t = setTimeout(async () => {
      if (!silencioso) setBuscando(true);
      setErrLista('');
      try {
        const { data } = await axios.get(`${BASE}/clientes`, { params: { q, ...vc } });
        if (vivo) setClientes(data.clientes || []);
        primeraCarga.current = false;
      } catch (e) {
        if (vivo) setErrLista(e?.response?.data?.msg || 'No se pudo buscar');
      } finally {
        if (vivo) setBuscando(false);
      }
    }, silencioso ? 0 : 300);
    return () => { vivo = false; clearTimeout(t); };
  }, [q, vc, tickLista]);

  /* ── expediente del cliente ── */
  const inputRef = useRef(null);
  const [exp, setExp] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cola, setCola] = useState([]); // [{file, categoria, tramite, persona}]
  const [nota, setNota] = useState('');
  const [historialDe, setHistorialDe] = useState(null);
  const [progreso, setProgreso] = useState(null);
  const [abiertos, setAbiertos] = useState({});
  const [filtro, setFiltro] = useState('TODOS'); // TODOS | GENERAL | "Tipo:control"
  const [tab, setTab] = useState('resumen'); // resumen | datos | documentos | movimientos
  const [personaACompletar, setPersonaACompletar] = useState(null);

  const cargar = useCallback(async () => {
    if (sel == null) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await axios.get(`${BASE}/cliente/${sel}`, { params: vc });
      setExp(data);
      setAbiertos((p) => (Object.keys(p).length || !data.lotes?.length ? p : { [data.lotes[0].lote]: true }));
    } catch (e) {
      setExp(null);
      setError(e?.response?.data?.msg || 'No se pudo cargar el expediente');
    } finally {
      setLoading(false);
    }
  }, [sel, vc]);

  // Si se llegó desde "Completar" en Consultar datos generales, abre directo la
  // pestaña "Completar datos" con esa persona (solo la primera vez).
  useEffect(() => { if (exp) setTickLista((n) => n + 1); }, [exp]);

  const personaInicialUsada = useRef(false);
  useEffect(() => {
    setExp(null); setCola([]); setNota(''); setAbiertos({}); setFiltro('TODOS'); setTab('resumen'); setPersonaACompletar(null);
    if (personaInicial && !personaInicialUsada.current && sel === clienteInicial) {
      personaInicialUsada.current = true;
      setTab('datos');
      setPersonaACompletar({ id: personaInicial });
    }
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargar]);

  const agregar = (fileList) => {
    const nuevos = [];
    for (const f of Array.from(fileList || [])) {
      if (f.size > MAX_MB * 1048576) { setError(`"${f.name}" excede ${MAX_MB} MB`); continue; }
      nuevos.push({ file: f, categoria: 'Otros', tramite: '', persona: '' });
    }
    if (nuevos.length) setError('');
    setCola((p) => [...p, ...nuevos].slice(0, 20));
    if (nuevos.length) setTab('documentos');
    if (inputRef.current) inputRef.current.value = '';
  };
  const setItem = (i, patch) => setCola((p) => p.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const subir = async () => {
    if (!cola.length) return;
    const fd = new FormData();
    cola.forEach((c) => fd.append('archivos', c.file));
    fd.append('categorias', JSON.stringify(cola.map((c) => c.categoria)));
    fd.append('tramites', JSON.stringify(cola.map((c) => c.tramite)));
    fd.append('personas', JSON.stringify(cola.map((c) => c.persona)));
    fd.append('nota', nota);
    setError('');
    setProgreso(0);
    try {
      await axios.post(`${BASE}/cliente/${sel}`, fd, {
        params: vc,
        onUploadProgress: (ev) => ev.total && setProgreso(Math.round((ev.loaded * 100) / ev.total)),
      });
      setCola([]); setNota(''); setAbiertos({});
      await cargar();
    } catch (e) {
      setError(e?.response?.data?.msg || 'No se pudieron subir los documentos');
    } finally {
      setProgreso(null);
    }
  };

  const abrir = async (doc, descargar = false) => {
    try {
      const { data } = await axios.get(`${BASE}/cliente/${sel}/archivo/${doc.id}`, {
        params: { ...(descargar ? { descargar: 1 } : {}), ...vc }, responseType: 'blob',
      });
      const url = URL.createObjectURL(new Blob([data], { type: doc.mime }));
      if (descargar) { const a = document.createElement('a'); a.href = url; a.download = doc.nombre; a.click(); }
      else window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setError('No se pudo abrir el documento (¿ya no está en el servidor?)');
    }
  };

  const anular = async (doc) => {
    const motivo = window.prompt(`Motivo para anular "${doc.nombre}":`);
    if (!motivo || !motivo.trim()) return;
    try {
      await axios.post(`${BASE}/cliente/${sel}/archivo/${doc.id}/anular`, { motivo }, { params: vc });
      await cargar();
    } catch (e) {
      setError(e?.response?.data?.msg || 'No se pudo anular el documento');
    }
  };

  // Lotes filtrados por trámite (un lote puede mezclar destinos; se filtran sus documentos).
  const lotes = useMemo(() => {
    if (!exp) return [];
    const ok = (d) => (filtro === 'TODOS' ? true : filtro === 'GENERAL' ? d.general : !d.general && `${d.tramiteTipo}:${d.control}` === filtro);
    return exp.lotes.map((l) => ({ ...l, documentos: l.documentos.filter(ok) })).filter((l) => l.documentos.length);
  }, [exp, filtro]);

  const subiendo = progreso !== null;
  const etiquetaTramite = (t) => `${t.tipo === 'Escritura' ? 'Escritura' : 'Protocolito'} #${t.control} · ${t.tramite || '—'}`;
  const elegirArchivos = () => inputRef.current?.click();
  const editable = !!exp?.puedeEditar && !verComo;
  const nDatos = exp ? exp.personas.reduce((n, p) => n + datosPendientes(p).length, 0) + (exp.solicitante?.pendientes.length || 0) : 0;
  const nDocs = exp ? [...exp.personas, ...exp.personas.flatMap((p) => p.beneficiarios || []), ...(exp.beneficiarios || [])]
    .reduce((n, p) => n + (p.documentos || []).filter((d) => !d.ok).length, 0) : 0;
  const irACompletar = (id) => { setPersonaACompletar({ id }); setTab('datos'); };

  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap', padding: 16 }}>
      {/* ───── columna: buscador ───── */}
      <div style={{ ...card, width: 320, flex: '0 0 320px' }}>
        <h3 style={{ marginTop: 0 }}>Expedientes</h3>
        {esAdminReal && (
          <TextField
            select size="small" fullWidth label="Ver como" value={verComo} style={{ marginBottom: 10 }}
            onChange={(e) => cambiarVista(e.target.value)}
            helperText={verComo ? 'Solo lectura: ves exactamente lo que ve esa persona' : 'Administrador: ves todos los expedientes'}
          >
            <MenuItem value="">Administrador (todos)</MenuItem>
            {usuarios.map((u) => <MenuItem key={u.id} value={u.id}>{u.nombre} · {u.role === 'ASISTENTE' ? 'Asistente' : 'Abogado'}</MenuItem>)}
          </TextField>
        )}
        <TextField
          size="small" fullWidth label="Buscar cliente (nombre o número)" value={q}
          onChange={(e) => setQ(e.target.value)} inputProps={{ maxLength: 80 }}
        />
        <div style={{ fontSize: 12, color: '#777', margin: '6px 0' }}>
          {q ? 'Resultados' : 'Recientes'} — clientes de Trámite o con escritura/protocolito
        </div>
        {errLista && <div style={{ color: '#c62828', fontSize: 13 }}>{errLista}</div>}
        {buscando && <LinearProgress />}
        <div style={{ maxHeight: '65vh', overflowY: 'auto' }}>
          {!buscando && !clientes.length && !errLista && <span style={{ fontSize: 13, color: '#666' }}>Sin resultados.</span>}
          {clientes.map((c) => {
            // el cliente abierto usa el dato recién cargado, por si se acaba de completar
            const faltan = exp && sel === c.id && exp.cliente.id === c.id ? nDatos : c.datosFaltantes;
            const aviso = c.sinGenerales ? 'Faltan datos: no tiene datos generales registrados'
              : faltan ? `Faltan datos por llenar (${faltan})` : '';
            // coincidencia en listas: tarjeta de color para que no pase desapercibido
            const lista = {
              REVISAR: { texto: 'REQUIERE REVISIÓN — coincidencia en listas', fondo: '#c62828', borde: '#7f0000' },
              CONFIRMADA: { texto: 'COINCIDENCIA CONFIRMADA en listas', fondo: '#4a148c', borde: '#1a0033' },
            }[c.lista];
            return (
            <div
              key={c.id} onClick={() => setSel(c.id)}
              style={{
                padding: '8px 10px', borderRadius: 8, cursor: 'pointer', marginBottom: 4,
                border: '1px solid ' + (sel === c.id ? '#1976d2' : '#eee'), background: sel === c.id ? '#f0f7ff' : '#fff',
                ...(lista ? { background: lista.fondo, color: '#fff', border: `3px solid ${sel === c.id ? '#1976d2' : lista.borde}` } : {}),
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{c.nombre}</span>
                {aviso ? (
                  <span title={aviso} aria-label={aviso} role="img" style={{ display: 'inline-flex', flexShrink: 0 }}>
                    <WarningAmberIcon style={{ fontSize: 20, color: lista ? '#ffeb3b' : '#ed6c02' }} />
                  </span>
                ) : (
                  <span title="Datos completos" aria-label="Datos completos" role="img" style={{ display: 'inline-flex', flexShrink: 0 }}>
                    <CheckCircleIcon style={{ fontSize: 20, color: lista ? '#a5d6a7' : '#2e7d32' }} />
                  </span>
                )}
              </div>
              {lista && <div style={{ fontSize: 12, fontWeight: 800, margin: '2px 0' }}>{lista.texto}</div>}
              <div style={{ fontSize: 12, color: lista ? '#fff' : '#666' }}>
                Cliente #{c.id} · {c.escrituras} escritura(s) · {c.protocolitos} protocolito(s) · {c.documentos} doc.
              </div>
            </div>
            );
          })}
        </div>
      </div>

      {/* ───── columna: expediente ───── */}
      <div style={{ flex: 1, minWidth: 320 }}>
        {sel == null && <div style={{ ...card, color: '#666' }}>Selecciona un cliente para ver o digitalizar su expediente.</div>}
        {sel != null && loading && !exp && <div style={card}>Cargando…</div>}
        {error && <div style={{ color: '#c62828', fontSize: 13, marginBottom: 8 }}>{error}</div>}

        {exp && (
          <>
            <input ref={inputRef} type="file" multiple accept={ACCEPT} hidden onChange={(e) => agregar(e.target.files)} />
            <div className="exp-card">
              <div className="exp-cab">
                <div className="exp-avatar">{String(exp.cliente.nombre || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase()}</div>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <h3>{exp.cliente.nombre}</h3>
                  <div className="exp-tenue">Cliente #{exp.cliente.id}{exp.cliente.telefono ? ` · ${exp.cliente.telefono}` : ''}</div>
                </div>
                <Button
                  variant="contained" color="warning" size="large" startIcon={<HistoryIcon />}
                  onClick={() => setTab('movimientos')} style={{ fontWeight: 700 }}
                >
                  Historial de movimientos
                </Button>
                <Button variant="contained" onClick={elegirArchivos} disabled={subiendo}>Agregar documentos</Button>
                <Button variant="outlined" onClick={cargar} disabled={loading}>Refrescar</Button>
              </div>

              <div className="exp-indicadores">
                <button type="button" className={`exp-indicador ${nDatos ? 'falta' : 'ok'}`} onClick={() => setTab(editable ? 'datos' : 'resumen')}>
                  <b>{nDatos}</b><span>datos por completar</span>
                </button>
                <button type="button" className={`exp-indicador ${nDocs ? 'falta' : 'ok'}`} onClick={() => setTab('resumen')}>
                  <b>{nDocs}</b><span>documentos requeridos faltantes</span>
                </button>
                <button type="button" className="exp-indicador" onClick={() => setTab('documentos')}>
                  <b>{exp.total}</b><span>documentos en el expediente</span>
                </button>
              </div>
            </div>

            <AvisoRiesgoCliente key={`${exp.cliente.id}-${exp.personas.length}`} clienteId={exp.cliente.id} nombre={exp.cliente.nombre} />

            <div className="exp-tabs">
              <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable">
                <Tab value="resumen" label="Resumen" />
                {editable && <Tab value="datos" label={<Badge color="warning" variant="dot" invisible={!nDatos}>Completar datos</Badge>} />}
                <Tab value="documentos" label="Documentos" />
                <Tab value="movimientos" label="Historial de movimientos" icon={<HistoryIcon fontSize="small" />} iconPosition="start" />
              </Tabs>
            </div>

            {tab === 'resumen' && (
              <ResumenExpediente
                exp={exp} puedeEditar={editable} etiquetaTramite={etiquetaTramite}
                onCompletar={irACompletar} onSubir={elegirArchivos} onHistorial={setHistorialDe}
              />
            )}

            <HistorialExpediente persona={historialDe} onClose={() => setHistorialDe(null)} />

            {/* se mantiene montado para no perder lo capturado al cambiar de pestaña */}
            {editable && (
              <div style={{ display: tab === 'datos' ? 'block' : 'none' }}>
                <ComplementoAbogado
                  key={exp.cliente.id} clienteId={exp.cliente.id} personaInicial={personaACompletar}
                  solicitante={exp.solicitante} onGuardado={cargar}
                />
              </div>
            )}

            {tab === 'documentos' && (
              <div className="exp-card">
                <div className="exp-bloque-titulo"><span>Documentos básicos del trámite</span></div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {BASICAS.map((c) => {
                    const n = exp.cobertura[c] || 0;
                    return <Chip key={c} color={n ? 'success' : 'default'} variant={n ? 'filled' : 'outlined'} label={`${n ? '✓' : '✗'} ${c}${n > 1 ? ` (${n})` : ''}`} />;
                  })}
                </div>
                {exp.personas.length > 0 && <div className="exp-tenue" style={{ marginTop: 8 }}>Al subir un documento, elija la "Persona" para que cuente en su expediente.</div>}
              </div>
            )}

            {tab === 'movimientos' && <MovimientosExpediente url={`${BASE}/cliente/${sel}/movimientos`} params={vc} />}

            {/* cola de subida */}
            {tab === 'documentos' && cola.length > 0 && (
              <div style={{ ...card, marginBottom: 12, background: '#f7faff' }}>
                {cola.map((c, i) => (
                  <div key={`${c.file.name}-${i}`} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0', flexWrap: 'wrap' }}>
                    <span style={{ flex: '1 1 200px', fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {c.file.name} <span style={{ color: '#777' }}>· {fmtSize(c.file.size)}</span>
                    </span>
                    <TextField select size="small" label="Tipo" value={c.categoria} style={{ width: 190 }} disabled={subiendo} onChange={(e) => setItem(i, { categoria: e.target.value })}>
                      {exp.categorias.map((k) => <MenuItem key={k} value={k}>{k}</MenuItem>)}
                    </TextField>
                    <TextField select size="small" label="Persona" value={c.persona} style={{ width: 190 }} disabled={subiendo} onChange={(e) => setItem(i, { persona: e.target.value })}>
                      <MenuItem value="">— Sin persona —</MenuItem>
                      {exp.solicitante?.id && <MenuItem value={exp.solicitante.id}>Solicitante: {exp.solicitante.nombre}</MenuItem>}
                      {(exp.beneficiarios || []).map((b) => <MenuItem key={b.id} value={b.id}>Beneficiario: {b.nombre}</MenuItem>)}
                      {exp.personas.flatMap((p) => [
                        <MenuItem key={p.id} value={p.id}>{p.nombre}</MenuItem>,
                        ...(p.beneficiarios || []).map((b) => <MenuItem key={b.id} value={b.id}>↳ Benef. Controlador: {b.nombre}</MenuItem>),
                      ])}
                    </TextField>
                    <TextField select size="small" label="Aplica a" value={c.tramite} style={{ width: 230 }} disabled={subiendo} onChange={(e) => setItem(i, { tramite: e.target.value })}>
                      <MenuItem value="">General del cliente</MenuItem>
                      {exp.tramites.map((t) => <MenuItem key={keyTramite(t)} value={keyTramite(t)}>{etiquetaTramite(t)}</MenuItem>)}
                    </TextField>
                    <IconButton size="small" disabled={subiendo} onClick={() => setCola((p) => p.filter((_, j) => j !== i))}><CloseIcon fontSize="small" /></IconButton>
                  </div>
                ))}
                <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
                  <TextField size="small" fullWidth label="Nota del escaneo (opcional)" value={nota} disabled={subiendo} onChange={(e) => setNota(e.target.value)} inputProps={{ maxLength: 300 }} />
                  <Button variant="contained" onClick={subir} disabled={subiendo} style={{ whiteSpace: 'nowrap' }}>
                    {subiendo ? `Subiendo ${progreso}%` : `Subir ${cola.length}`}
                  </Button>
                </div>
                {subiendo && <LinearProgress variant="determinate" value={progreso} style={{ marginTop: 8 }} />}
              </div>
            )}

            {/* historial */}
            {tab === 'documentos' && (
            <div style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <b>Historial de escaneos</b>
                <TextField select size="small" label="Ver" value={filtro} onChange={(e) => setFiltro(e.target.value)} style={{ width: 280 }}>
                  <MenuItem value="TODOS">Todo el expediente</MenuItem>
                  <MenuItem value="GENERAL">Solo generales del cliente</MenuItem>
                  {exp.tramites.map((t) => <MenuItem key={keyTramite(t)} value={keyTramite(t)}>{etiquetaTramite(t)}</MenuItem>)}
                </TextField>
              </div>

              {!lotes.length && <div style={{ fontSize: 13, color: '#666', marginTop: 8 }}>Aún no hay documentos digitalizados.</div>}
              {lotes.map((l, idx) => {
                const abierto = !!abiertos[l.lote];
                return (
                  <div key={l.lote} style={{ border: '1px solid #e6e6e6', borderRadius: 8, marginTop: 8 }}>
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
                          <div key={d.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '5px 0', borderBottom: '1px solid #f0f0f0', opacity: d.anulado ? 0.55 : 1, flexWrap: 'wrap' }}>
                            <Chip size="small" label={d.categoria} />
                            <Chip
                              size="small" variant="outlined" color={d.general ? 'info' : d.tramiteTipo === 'Escritura' ? 'primary' : 'secondary'}
                              label={d.general ? 'General' : `${d.tramiteTipo} #${d.control}`}
                            />
                            {d.persona && <Chip size="small" variant="outlined" label={d.persona} />}
                            <span style={{ flex: '1 1 160px', fontSize: 13, textDecoration: d.anulado ? 'line-through' : 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.nombre}>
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
            )}
          </>
        )}
      </div>
    </div>
  );
}
