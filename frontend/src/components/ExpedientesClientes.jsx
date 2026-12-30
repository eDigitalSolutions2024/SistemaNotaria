// src/components/ExpedientesClientes.jsx
// Módulo "Expedientes": el expediente digital parte del CLIENTE. Aquí se busca
// al cliente (solo los que ya tienen escritura o protocolito), se ven sus
// personas y trámites y se escanean documentos generales o ligados a un
// trámite/persona. Lo que se sube aquí aparece en el modal de Estatus de la
// escritura (y viceversa).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { LinearProgress, IconButton } from '@mui/material';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HistoryIcon from '@mui/icons-material/History';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import RefreshIcon from '@mui/icons-material/Refresh';
import FolderSharedIcon from '@mui/icons-material/FolderShared';

import { useAuth } from '../auth/AuthContext';
import { HistorialExpediente } from './HistorialExpediente';
import ResumenExpediente, { datosPendientes } from './ResumenExpediente';
import ComplementoAbogado from './ComplementoAbogado';
import MovimientosExpediente from './MovimientosExpediente';
import AvisoRiesgoCliente from './AvisoRiesgoCliente';
import AvisosExpediente from './AvisosExpediente';
import Documentos from './expedientes/Documentos';
import QueFalta from './expedientes/QueFalta';
import Boton from './ui/Boton';
import Buscador from './ui/Buscador';
import CampoTexto from './ui/CampoTexto';
import Encabezado from './ui/Encabezado';
import LimpiarFiltros from './ui/LimpiarFiltros';
import Nota from './ui/Nota';
import Segmentos from './ui/Segmentos';
import Selector from './ui/Selector';
import useAltoDisponible from './ui/useAltoDisponible';
import '../css/Expedientes.css';
import { pedirTexto } from './ui/dialogos';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/expediente-digital`;
const MAX_MB = 30;
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.tif,.tiff,application/pdf,image/*';


const ORDENES = {
  '': (a, b) => (b.ultimo || 0) - (a.ultimo || 0),
  numero: (a, b) => b.id - a.id,
  nombre: (a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'),
};

export default function ExpedientesClientes({ clienteInicial = null, personaInicial = null, onRegistrarGenerales, onVerAlertas }) {
  const [refPantalla, alto] = useAltoDisponible(18, 620);
  const [masFiltros, setMasFiltros] = useState(false);
  const { esAdminReal, user } = useAuth();
  // Anular solo lo puede el admin real y no mientras mira "como" otro usuario.
  const [verComo, setVerComo] = useState(''); // '' = yo; id = ver como ese usuario (solo ADMIN)
  const [usuarios, setUsuarios] = useState([]);
  const vc = useMemo(() => (verComo ? { verComo } : {}), [verComo]);
  const esAdmin = !!esAdminReal && !verComo;
  const veAvisos = esAdmin || (!verComo && String(user?.role || user?.rol || '').toUpperCase() === 'ABOGADO');

  useEffect(() => {
    if (!esAdminReal) return;
    axios.get(`${BASE}/usuarios`).then(({ data }) => setUsuarios(data.usuarios || [])).catch(() => {});
  }, [esAdminReal]);

  /* ── buscador ── */
  const [q, setQ] = useState('');
  const [porActo, setPorActo] = useState({ acto: '', montoDesde: '', montoHasta: '' });
  const [tiposActo, setTiposActo] = useState([]);
  useEffect(() => { axios.get(`${BASE}/tipos-acto`).then(({ data }) => setTiposActo(data.tipos || [])).catch(() => {}); }, []);
  const filtrando = Object.values(porActo).some(Boolean);
  const [orden, setOrden] = useState(''); // '' = último movimiento (así llega del servidor)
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
        const { data } = await axios.get(`${BASE}/clientes`, { params: { q, ...porActo, ...vc } });
        if (vivo) setClientes(data.clientes || []);
        primeraCarga.current = false;
      } catch (e) {
        if (vivo) setErrLista(e?.response?.data?.msg || 'No se pudo buscar');
      } finally {
        if (vivo) setBuscando(false);
      }
    }, silencioso ? 0 : 300);
    return () => { vivo = false; clearTimeout(t); };
  }, [q, porActo, vc, tickLista]);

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
      // si no hay a quién más asignarlo, la persona ya va elegida
      const unica = exp?.personas?.length === 1 && !exp.personas[0].beneficiarios?.length && !exp.beneficiarios?.length && !exp.solicitante?.id;
      nuevos.push({ file: f, categoria: 'Otros', tramite: '', persona: unica ? exp.personas[0].id : '' });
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
    const motivo = await pedirTexto(`Motivo para anular "${doc.nombre}":`);
    if (!motivo || !motivo.trim()) return;
    try {
      await axios.post(`${BASE}/cliente/${sel}/archivo/${doc.id}/anular`, { motivo }, { params: vc });
      await cargar();
    } catch (e) {
      setError(e?.response?.data?.msg || 'No se pudo anular el documento');
    }
  };

  const subiendo = progreso !== null;
  const etiquetaTramite = (t) => `${t.tipo === 'Escritura' ? 'Escritura' : 'Protocolito'} #${t.control} · ${t.tramite || '—'}`;
  const elegirArchivos = () => inputRef.current?.click();
  const editable = !!exp?.puedeEditar && !verComo;
  const nDatos = exp ? exp.personas.reduce((n, p) => n + datosPendientes(p).length, 0) + (exp.solicitante?.pendientes.length || 0) : 0;
  const nDocs = exp ? [...exp.personas, ...exp.personas.flatMap((p) => p.beneficiarios || []), ...(exp.beneficiarios || [])]
    .reduce((n, p) => n + (p.documentos || []).filter((d) => !d.ok && !d.opcional).length, 0) : 0;
  const irACompletar = (id, paso) => { setPersonaACompletar({ id, paso }); setTab('datos'); };
  const irASubir = () => { setTab('documentos'); elegirArchivos(); };

  const limpiarFiltros = () => { setQ(''); setPorActo({ acto: '', montoDesde: '', montoHasta: '' }); setMasFiltros(false); };
  const secciones = [
    { valor: 'resumen', texto: 'Resumen' },
    editable && { valor: 'datos', texto: 'Completar datos', conteo: nDatos || undefined },
    { valor: 'documentos', texto: 'Documentos', conteo: exp?.total },
    veAvisos && { valor: 'avisos', texto: 'Avisos PLD' },
    { valor: 'movimientos', texto: 'Historial' },
  ].filter(Boolean);

  return (
    <div ref={refPantalla} className="ui-pantalla ui-llena" style={{ height: alto }}>
      <Encabezado titulo="Expedientes digitales" Icono={FolderSharedIcon} detalle="Busque al cliente para ver o digitalizar su expediente.">
        {esAdminReal && (
          <Selector label="Ver como" textoVacio="Administrador (todos)" value={verComo} onChange={cambiarVista} sx={{ width: 200 }}
            opciones={usuarios.map((u) => ({ valor: u.id, texto: `${u.nombre} · ${u.role === 'ASISTENTE' ? 'Asistente' : 'Abogado'}` }))} />
        )}
        <Selector label="Tipo de acto" textoVacio="Todos" value={porActo.acto} onChange={(v) => setPorActo({ ...porActo, acto: v })} sx={{ flex: '1 1 210px', maxWidth: 300 }}
          opciones={tiposActo.map((x) => ({ valor: x.id, texto: x.nombre }))} />
        <Selector label="Ordenar por" textoVacio="Lo más reciente primero" value={orden} onChange={setOrden} sx={{ width: 210 }}
          opciones={[{ valor: 'numero', texto: 'Cliente más nuevo' }, { valor: 'nombre', texto: 'Nombre (A–Z)' }]} />
        {!(masFiltros || porActo.montoDesde || porActo.montoHasta)
          ? <button type="button" className="exp-mas" onClick={() => setMasFiltros(true)}>+ Por monto</button>
          : <div className="exp-montos">
            {[['montoDesde', 'Monto desde'], ['montoHasta', 'Monto hasta']].map(([k, etiqueta]) => (
              <CampoTexto key={k} label={etiqueta} type="number" value={porActo[k]} onChange={(v) => setPorActo({ ...porActo, [k]: v })} inputProps={{ min: 0, 'aria-label': etiqueta }} />
            ))}
          </div>}
        <LimpiarFiltros activo={filtrando || !!q} onClick={limpiarFiltros} />
        {verComo && <span className="ui-conteo">Solo lectura: ves exactamente lo que ve esa persona.</span>}
      </Encabezado>
      <div className="ui-cuerpo exp-dos">
        {/* ───── columna: buscador ───── */}
        <aside className="ui-tarjeta exp-lista">
          <Buscador label="Buscar" placeholder="Ej. Juan Pérez, 2733…" value={q} onChange={setQ} />
          <span className="ui-conteo">{q || filtrando ? 'Resultados' : 'Recientes'} · Trámite, escritura o protocolito</span>
          {errLista && <Nota tono="error">{errLista}</Nota>}
          {buscando && <LinearProgress />}
          <div className="exp-clientes ui-renglones">
            {!buscando && !clientes.length && !errLista && <span className="ui-conteo">Sin resultados.</span>}
            {[...clientes].sort(ORDENES[orden]).map((c) => {
              // el cliente abierto usa el dato recién cargado, por si se acaba de completar
              const faltan = exp && sel === c.id && exp.cliente.id === c.id ? nDatos : c.datosFaltantes;
              const aviso = c.sinGenerales ? 'Faltan datos: no tiene datos generales registrados'
                : faltan ? `Faltan datos por llenar (${faltan})` : '';
              // coincidencia en listas: de color para que no pase desapercibido
              const lista = { REVISAR: 'REQUIERE REVISIÓN — coincidencia en listas', CONFIRMADA: 'COINCIDENCIA CONFIRMADA en listas' }[c.lista];
              return (
                <button type="button" key={c.id} onClick={() => setSel(c.id)} className={`exp-cliente${sel === c.id ? ' activo' : ''}${lista ? ` lista ${c.lista.toLowerCase()}` : ''}`}>
                  <span className="exp-cliente-nombre">
                    <strong className="ui-may">{c.nombre}</strong>
                    <span title={aviso || 'Datos completos'} aria-label={aviso || 'Datos completos'} role="img">
                      {aviso ? <WarningAmberIcon className="falta" /> : <CheckCircleIcon className="ok" />}
                    </span>
                  </span>
                  {lista && <b>{lista}</b>}
                  <small>Cliente #{c.id} · {c.documentos} doc.</small>
                  {[['Escritura', c.numerosEscritura, c.escrituras], ['Protocolito', c.numerosProtocolito, c.protocolitos]].map(([tipo, numeros = [], total]) => total > 0 && (
                    <small key={tipo} className="exp-numeros" title={numeros.map((n) => `#${n}`).join(', ')}>
                      {tipo}{total > 1 ? 's' : ''} {numeros.length ? <em>{numeros.slice(0, 6).map((n) => `#${n}`).join(', ')}{numeros.length > 6 ? ` y ${numeros.length - 6} más` : ''}</em> : `(${total})`}
                    </small>
                  ))}
                  {!c.escrituras && !c.protocolitos && <small>Sin trámites todavía</small>}
                  {c.ultimo > 0 && <small>Último movimiento: {new Date(c.ultimo).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })}</small>}
                </button>
              );
            })}
          </div>
        </aside>

        {/* ───── columna: expediente ───── */}
        <div className="exp-detalle">
          {sel == null && <div className="exp-vacio"><FolderSharedIcon /><span>Selecciona un cliente para ver o digitalizar su expediente.</span></div>}
          {sel != null && loading && !exp && <LinearProgress />}
          {error && <Nota tono="error">{error}</Nota>}

          {exp && (
            <>
              <input ref={inputRef} type="file" multiple accept={ACCEPT} hidden onChange={(e) => agregar(e.target.files)} />
              <section key={exp.cliente.id} className="ui-tarjeta exp-ficha anim-subseccion">
                <div className="exp-cab">
                  <div className="exp-avatar chico">{String(exp.cliente.nombre || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase()}</div>
                  <div className="exp-quien">
                    <h3 className="ui-may">{exp.cliente.nombre}</h3>
                    <div className="exp-tenue">Cliente #{exp.cliente.id}{exp.cliente.telefono ? ` · ${exp.cliente.telefono}` : ''}</div>
                  </div>
                  <div className="exp-mini">
                    <button type="button" className={nDatos ? 'falta' : 'ok'} onClick={() => setTab(editable ? 'datos' : 'resumen')}><b>{nDatos}</b> datos por completar</button>
                    <button type="button" className={nDocs ? 'falta' : 'ok'} onClick={() => setTab('resumen')}><b>{nDocs}</b> documentos faltantes</button>
                    <button type="button" onClick={() => setTab('documentos')}><b>{exp.total}</b> en el expediente</button>
                  </div>
                  <div className="exp-botones">
                  <Boton tipo="borde" startIcon={<HistoryIcon />} onClick={() => setTab('movimientos')} title="Historial de movimientos">Historial</Boton>
                  <Boton tipo="primario" startIcon={<UploadFileIcon />} onClick={elegirArchivos} disabled={subiendo}>Agregar documentos</Boton>
                  <IconButton size="small" aria-label="Refrescar" title="Refrescar" onClick={cargar} disabled={loading}><RefreshIcon fontSize="small" /></IconButton>
                  </div>
                </div>
              </section>

              <AvisoRiesgoCliente key={`${exp.cliente.id}-${exp.personas.length}`} clienteId={exp.cliente.id} nombre={exp.cliente.nombre} />
              <QueFalta key={exp.cliente.id} personas={exp.personas} editable={editable} recargar={tickLista}
                onLlenar={(id) => irACompletar(id, 'riesgo')} onSubir={irASubir} onVerAlertas={onVerAlertas} />

              <Segmentos label="Sección del expediente" value={tab} onChange={setTab} opciones={secciones} />

              {tab === 'resumen' && (
                <div className="anim-subseccion">
                  <ResumenExpediente key={exp.cliente.id} exp={exp} puedeEditar={editable}
                    onCompletar={irACompletar} onSubir={elegirArchivos} onHistorial={setHistorialDe}
                    onRegistrar={onRegistrarGenerales && (() => onRegistrarGenerales(exp.cliente.id))} />
                </div>
              )}
              {tab === 'avisos' && veAvisos && <div className="anim-subseccion"><AvisosExpediente key={exp.cliente.id} clienteId={exp.cliente.id} /></div>}
              <HistorialExpediente persona={historialDe} onClose={() => setHistorialDe(null)} />
              {/* se mantiene montado para no perder lo capturado al cambiar de pestaña */}
              {editable && (
                <div className="anim-subseccion" style={{ display: tab === 'datos' ? 'block' : 'none' }}>
                  <ComplementoAbogado key={exp.cliente.id} clienteId={exp.cliente.id} personaInicial={personaACompletar}
                    solicitante={exp.solicitante} onGuardado={cargar}
                    onRegistrar={onRegistrarGenerales && (() => onRegistrarGenerales(exp.cliente.id))} />
                </div>
              )}
              {tab === 'documentos' && (
                <div className="anim-subseccion">
                  <Documentos key={exp.cliente.id} exp={exp} cola={cola} onCambiar={setItem} onQuitar={(i) => setCola((p) => p.filter((_, j) => j !== i))}
                    nota={nota} onNota={setNota} onSubir={subir} progreso={progreso} abiertos={abiertos}
                    onAbrirLote={(l) => setAbiertos((p) => ({ ...p, [l]: !p[l] }))} filtro={filtro} onFiltro={setFiltro}
                    etiquetaTramite={etiquetaTramite} esAdmin={esAdmin} onVer={abrir} onAnular={anular} onElegir={elegirArchivos} />
                </div>
              )}
              {tab === 'movimientos' && <div className="anim-subseccion"><MovimientosExpediente url={`${BASE}/cliente/${sel}/movimientos`} params={vc} /></div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
