// src/components/Protocolito.jsx
import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import { DataGrid } from '@mui/x-data-grid';
import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  Button, TextField, Menu, MenuItem
} from '@mui/material';

import { useAuth } from '../auth/AuthContext';
import { renderAsync as renderDocxAsync } from 'docx-preview';
import { resaltarHallazgos, irAHallazgo } from '../utils/resaltarHallazgos';
import CustodiaControl from './custodia/CustodiaControl';

import '../css/styles.css';
import '../css/Protocolito.css';
import AvisoRiesgoCliente from './AvisoRiesgoCliente';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010';
// Socket.io toma la parte de la URL después del host como namespace, no como
// ruta HTTP: si conectáramos con "API" tal cual (trae "/api"), el cliente
// caería en el namespace "/api" y nunca vería lo que el backend emite sobre
// el namespace por defecto ("/"). Por eso aquí se usa solo el origen.
const SOCKET_ORIGIN = API.replace(/\/api\/?$/, '');

// ----- utils -----
const emptyRow = {
  _id: null,
  volumen: '',   
  numeroTramite: '',
  tipoTramite: '',
  cliente: '',
  fecha: '',
  abogado: ''
};

function formatDateInput(d) {
  if (!d) return '';
  const date = new Date(d);
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}
const norm = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

// Muestra en el picker tanto "Iniciar trámite" como "Finalizar trámite"
const isEligible = (c) => {
  const a = norm(c?.accion);
  return a.includes('iniciar') || a.includes('finalizar');
};

const timeOf = (r) => {
  const v = r?.hora_llegada ?? r?.horaLlegada ?? r?.createdAt ?? r?.fecha;
  const t = v ? new Date(v).getTime() : 0;
  return Number.isFinite(t) ? t : 0;
};

// helpers para filtrado por tipo
const tipoFromRow = (r) =>
  (r?.tipoTramite || r?.motivo || r?.servicio || r?.accion || '').trim();
const incluye = (txt, needle) => norm(txt).includes(norm(needle));

// --- Subtipos extensibles por tipo de trámite ---
const SUBTIPOS_BY_TIPO = {
  poder: ['Revocable', 'Irrevocable'],
};
const getSubtipoFromTipo = (tipo) => {
  const t = norm(tipo);
  if (!t) return '';
  if (t.includes('irrevocable')) return 'Irrevocable';
  if (t.includes('revocable')) return 'Revocable';
  return '';
};
const stripSubtipo = (tipo) =>
  String(tipo || '')
    .replace(/\b(ir)?revocable\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

// >>> PRIORIZA MOTIVO PARA TIPO DE TRÁMITE <<<
function applyClienteToProtocolito(cliente, prev) {
  /*const fechaISO = cliente?.hora_llegada
    ? formatDateInput(cliente.hora_llegada)
    : formatDateInput(new Date());*/
  return {
    ...prev,
    cliente: cliente?.nombre || prev.cliente,
    tipoTramite:
      cliente?.motivo ||
      cliente?.tipoTramite ||
      cliente?.servicio ||
      cliente?.accion ||
      prev.tipoTramite,
    abogado: cliente?.abogado || prev.abogado,
    
  };
}

const pickRowFromVG = (p, row) => (p && p.row) ? p.row : (row || p || {});

// ----- componente -----
function ReciboIndicator({ row, openReciboPdf, isAbogado, canModifyRecibos, openMissing, onViewJustify }) {
  const numero = row?.numeroTramite;
  const estatus = row?.estatus_recibo;
  const [estado, setEstado] = React.useState('loading');

  React.useEffect(() => {
    let alive = true;
    if (estatus === 'JUSTIFICADO') { setEstado('justificado'); return; }
    if (estatus === 'CON_RECIBO') { setEstado('si'); return; }
    if (!numero) { setEstado('no'); return; }

    (async () => {
      try {
        await axios.get(`${API}/recibos/by-control/${encodeURIComponent(numero)}/latest`);
        if (alive) setEstado('si');
      } catch {
        if (alive) setEstado(estatus === 'JUSTIFICADO' ? 'justificado' : 'no');
      }
    })();
    return () => { alive = false; };
  }, [numero, estatus]);

  if (estado === 'si') {
    return (
      <button
        className="btn btn-primary"
        style={{ padding: '6px 10px', fontSize: 13 }}
        onClick={(e) => { e.stopPropagation(); openReciboPdf(row); }}
      >
        Recibo
      </button>
    );
  }

  if (estado === 'justificado') {
    if (isAbogado) {
      return (
        <span
          style={{
            padding: '6px 10px',
            fontSize: 13,
            background: '#e6f4ea',
            border: '1px solid #b7dfc5',
            borderRadius: 6,
            lineHeight: 1.2,
            display: 'inline-block'
          }}
          title="Justificado (solo lectura)"
        >
          Justificado
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onViewJustify(row); }}
        style={{
          padding: '6px 10px',
          fontSize: 13,
          background: '#e6f4ea',
          border: '1px solid #b7dfc5',
          borderRadius: 6,
          lineHeight: 1.2,
          cursor: 'pointer'
        }}
        title="Ver justificante"
      >
        Justificado
      </button>
    );
  }

  if (estado === 'no') {
    if (!canModifyRecibos) {
      return (
        <span
          style={{
            padding: '6px 10px',
            fontSize: 13,
            color: '#6b7280',
            borderRadius: 6,
            border: '1px solid #dcdcdc',
            background: '#f9fafb',
            display: 'inline-block'
          }}
          title="Sin recibo registrado"
        >
          Sin recibo
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); openMissing(row); }}
        style={{
          padding: '6px 10px',
          fontSize: 13,
          background: '#e9ecef',
          border: '1px solid #dcdcdc',
          borderRadius: 6,
          lineHeight: 1.2,
          cursor: 'pointer'
        }}
        title="Opciones para generar/adjuntar justificante"
      >
        No tiene recibo
      </button>
    );
  }

  return null;
}

// ----- componente -----
export default function Protocolito({ onOpenRecibo }) {

  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canExport = ['ADMIN', 'PROTOCOLITO', 'RECEPCION', 'admin', 'protocolito', 'recepcion'].includes(user?.role);
  const canDeliver = ['ADMIN', 'RECEPCION', 'admin', 'recepcion'].includes(user?.role);
  const canSeeAll = ['ADMIN','RECEPCION','admin','recepcion'].includes(user?.role);
  const isAbogado = ['ABOGADO','ASISTENTE','abogado','asistente'].includes(user?.role);
  const canSeeReciboBtn =
  isAbogado || canDeliver; // abogado/asistente + recepcion/admin

  const canTakeProtocolito = !['RECEPCION', 'recepcion'].includes(user?.role);

const canModifyRecibos =
  canDeliver; // generar / adjuntar recibo

const canJustifyRecibos =
  isAdmin; // solo admin puede justificar



  const currentUserName =
    user?.nombre || user?.name || user?.fullName || user?.username || '';

  const [rows, setRows] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [adding, setAdding] = useState(false);
  const [newRow, setNewRow] = useState(emptyRow);
  const [savingNew, setSavingNew] = useState(false);
  const savingNewRef = useRef(false);
  const [newSubtipo, setNewSubtipo] = useState('');
  const [selectedCliente, setSelectedCliente] = useState(null);

  // PODER (alta): documento Word ya redactado + inspección IA — mismo
  // mecanismo que en Escrituras.
  const [poderFile, setPoderFile] = useState(null);
  const [poderInspeccion, setPoderInspeccion] = useState(null);
  const [poderInspeccionando, setPoderInspeccionando] = useState(false);
  const [poderInspeccionError, setPoderInspeccionError] = useState('');
  const [poderHallazgosOk, setPoderHallazgosOk] = useState([]); // por hallazgo: ¿se localizó y subrayó en la vista previa?
  const [poderPreviewOpen, setPoderPreviewOpen] = useState(false);
  const [poderPreviewFullScreen, setPoderPreviewFullScreen] = useState(false);
  const [poderDocxError, setPoderDocxError] = useState('');
  const poderDocxContainerRef = useRef(null);

  // Renderiza el .docx tal cual se ve en Word (fuente, sangrías, justificado,
  // listas con letras/números reales) en vez de la conversión genérica a
  // HTML. Se dispara desde TransitionProps.onEntered del Dialog (no desde un
  // useEffect por apertura) porque MUI monta el contenido del Dialog en un
  // portal con una transición de por medio — un efecto disparado por el
  // simple cambio de "open" puede correr antes de que el <div> de destino
  // esté realmente pintado, y entonces no hay dónde insertar los nodos.
  const renderPoderDocxPreview = () => {
    if (!poderFile || !poderDocxContainerRef.current) {
      console.warn('docx-preview: nada que mostrar todavía', { hayArchivo: !!poderFile, hayContenedor: !!poderDocxContainerRef.current });
      return;
    }
    setPoderDocxError('');
    poderDocxContainerRef.current.innerHTML = '';
    renderDocxAsync(poderFile, poderDocxContainerRef.current, undefined, {
      className: 'docx-preview',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: true,
    }).then(() => {
      console.log('docx-preview: render OK, nodos:', poderDocxContainerRef.current?.childNodes.length);
      try {
        setPoderHallazgosOk(resaltarHallazgos(poderDocxContainerRef.current, poderInspeccion?.hallazgos));
      } catch (e) {
        console.error('resaltarHallazgos ERROR:', e);
      }
    }).catch((e) => {
      setPoderDocxError('No se pudo mostrar la vista previa del documento.');
      console.error('docx-preview ERROR:', e);
    });
  };

  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState(null);
  const fileInputRef = useRef(null);
  const [importing, setImporting] = useState(false);

  // Picker clientes
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQ, setPickerQ] = useState('');
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerRows, setPickerRows] = useState([]);
  const [pickerTarget, setPickerTarget] = useState(null); // 'new' | id
  const pickerTimer = useRef(null);

  // plantillas .docx
  const [plantillas, setPlantillas] = useState([]);
  const [tplAnchorEl, setTplAnchorEl] = useState(null);
  const [tplRow, setTplRow] = useState(null);
  const [tplOptions, setTplOptions] = useState([]);

  // --- Export ---
  const [exportOpen, setExportOpen] = useState(false);
  const [filtroFrom, setFiltroFrom] = useState('');
  const [filtroTo, setFiltroTo] = useState('');
  const [filtroCliente, setFiltroCliente] = useState('');
  const [filtroAbogado, setFiltroAbogado] = useState('');

  // --- Entregar ---
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [deliverRow, setDeliverRow] = useState(null);
  const [deliverPhone, setDeliverPhone] = useState('—');
  const [deliverNotes, setDeliverNotes] = useState('');
  const [deliverLoading, setDeliverLoading] = useState(false);

  // Abogados (export)
  const [abogadosOpts, setAbogadosOpts] = useState([]);
  const [abogadosLoading, setAbogadosLoading] = useState(false);

  // --- Modal: opciones cuando NO hay recibo ---
  const [missingOpen, setMissingOpen] = useState(false);
  const [missingRow, setMissingRow] = useState(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [attachQ, setAttachQ] = useState('');
  const [attachLoading, setAttachLoading] = useState(false);
  const [attachRows, setAttachRows] = useState([]);
  const [attachSelectedId, setAttachSelectedId] = useState(null);
  const [justifyOpen, setJustifyOpen] = useState(false);
  const [justifyText, setJustifyText] = useState('');

  // --- Modal: lectura de justificante ---
  const [justifyViewOpen, setJustifyViewOpen] = useState(false);
  const [justifyViewRow, setJustifyViewRow] = useState(null);

  // Observaciones locales por fila
  const [obsDrafts, setObsDrafts] = useState({}); // { [rowId]: "texto" }
  const [obsSaving, setObsSaving] = useState({});   // { [rowId]: boolean }

  const getRowKey = (r) => r?._id ?? r?.id ?? r?.numeroTramite;

  /** Guarda solo 'observaciones' usando tu PUT actual (requiere campos obligatorios) */
 const saveObs = async (id, fallbackRow) => {
  const row = rows.find((r) => getRowKey(r) === id) || fallbackRow;
  if (!row) return;

  const nuevaObs = String(obsDrafts[id] ?? '').trim();
  const actualObs = String(row.observaciones ?? '').trim();

  if (nuevaObs === actualObs) return;

  const payload = {
    numeroTramite: Number(row.numeroTramite),
    tipoTramite: String(row.tipoTramite || row.motivo || row.servicio || row.accion || '').trim(),
    cliente: String(row.cliente || '').trim(),
    fecha: row.fecha,
    abogado: String(row.abogado || '').trim(),
    observaciones: nuevaObs,
  };

  try {
    setObsSaving((p) => ({ ...p, [id]: true }));
    await axios.put(`${API}/protocolito/${id}`, payload);
    setMsg({ type: 'ok', text: 'Observaciones guardadas' });
    await fetchData();
    setObsDrafts((p) => ({ ...p, [id]: nuevaObs }));
  } catch (e) {
    console.error('saveObs error:', e?.response?.data || e);
    setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo guardar observaciones' });
  } finally {
    setObsSaving((p) => ({ ...p, [id]: false }));
  }
};

  const openMissing = (row) => {
    setMissingRow(row || null);
    setMissingOpen(true);
  };
  const closeMissing = () => {
    setMissingOpen(false);
    setMissingRow(null);
  };

  // Navega a la pantalla de generar recibo
  const goToGenerarRecibo = (row) => {
    const payload = {
      control: row?.numeroTramite ?? '',
      cliente: row?.cliente ?? '',
      protocoloId: row?._id ?? '',
      // ⚠️ "Protocolito" fijo — el selector de Recibo distingue de qué
      // colección sale el # (Escrituras vs Protocolito), no el tipo legal
      // del trámite (Poder, Ratificación, etc.) que trae este row.
      tipoTramite: 'Protocolito',
    };
    if (typeof onOpenRecibo === 'function') onOpenRecibo(payload);
  };

  // Busca recibos existentes
  const searchReceipts = async (q) => {
    setAttachLoading(true);
    try {
      const { data } = await axios.get(`${API}/recibos/search`, { params: { q } });
      const arr = Array.isArray(data?.items) ? data.items : (Array.isArray(data) ? data : []);
      const normed = arr.map((r) => {
        const id = r.id || r._id;
        const folio =
          r.folio || r.numero || r.numeroRecibo || (id ? String(id).slice(-4).toUpperCase() : '—');
        const cliente = r.cliente || r.recibiDe || r.nombreCliente || '—';
        const totalRaw = r.total ?? r.totalPagado ?? r.monto ?? r.importe;
        const fechaRaw = r.fecha || r.createdAt || r.fechaEmision || r.fechaPago;
        let controls = r.controls || r.controles || r.vinculos || r.vinculados || null;
        if (!Array.isArray(controls)) {
          const c1 = r.control ?? r.numeroControl ?? r.protocoloControl ?? null;
          controls = c1 != null ? [c1] : [];
        }
        return {
          id,
          folio,
          cliente,
          total: (totalRaw != null) ? Number(totalRaw) : null,
          fecha: fechaRaw ? new Date(fechaRaw).toISOString() : null,
          controls
        };
      });
      setAttachRows(normed);
    } catch {
      setAttachRows([]);
    } finally {
      setAttachLoading(false);
    }
  };

  // Vincula recibo
  const linkReceipt = async () => {
    if (!attachSelectedId || !missingRow?.numeroTramite) return;
    try {
      await axios.post(`${API}/recibos/link`, {
        reciboId: attachSelectedId,
        control: Number(missingRow.numeroTramite)
      });
      setMsg({ type: 'ok', text: 'Recibo vinculado al trámite.' });
      setAttachOpen(false);
      setMissingOpen(false);
      setAttachSelectedId(null);
      fetchData();
    } catch (e) {
      setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo vincular.' });
    }
  };

  // Equipo (abogado jefe + asistentes): cada uno ve los trámites de todo el equipo
  const [nombresEquipo, setNombresEquipo] = useState([]);
  useEffect(() => {
    if (canSeeAll) return;
    axios.get(`${API}/abogados/mi-equipo`)
      .then(({ data }) => setNombresEquipo(Array.isArray(data?.nombres) ? data.nombres : []))
      .catch(() => setNombresEquipo([]));
  }, [canSeeAll]);

  // --- Filas visibles por rol ---
  const visibleRows = React.useMemo(() => {
    if (canSeeAll) return rows;
    const equipo = [...new Set([currentUserName, ...nombresEquipo].map(norm).filter(Boolean))];
    if (!equipo.length) return [];
    return rows.filter(r => equipo.some((n) => norm(r?.abogado).includes(n)));
  }, [rows, canSeeAll, currentUserName, nombresEquipo]);

  // Helpers usuarios
  const getUserName = (u) =>
    (u?.nombre || u?.name || u?.fullName || u?.username || '').trim();

  const getUserRoles = (u) => {
    const roles = [];
    if (Array.isArray(u?.roles)) roles.push(...u.roles);
    if (u?.role) roles.push(u.role);
    if (u?.rol) roles.push(u.rol);
    return roles.map((r) => String(r).toLocaleUpperCase('es-MX'));
  };

  // Cargar catálogo de abogados (para export)
  const loadAbogadosFromRegistry = async () => {
    setAbogadosLoading(true);
    try {
      const attempt = async (url, params) => {
        try {
          const { data } = await axios.get(url, params ? { params } : undefined);
          return data;
        } catch {
          return null;
        }
      };

      let raw =
        (await attempt(`${API}/abogados`)) ||
        (await attempt(`${API}/usuarios`, { rol: 'ABOGADO' })) ||
        (await attempt(`${API}/users`, { role: 'ABOGADO' })) ||
        (await attempt(`${API}/usuarios`)) ||
        (await attempt(`${API}/users`));

      let arr = Array.isArray(raw?.data) ? raw.data : (Array.isArray(raw) ? raw : []);
      if (!Array.isArray(arr)) arr = [];

      const soloAbogados = arr.filter((u) => {
        const roles = getUserRoles(u);
        return roles.some((r) => /(ABOGADO|ASISTENTE)/i.test(r));
      });

      const uniq = new Set();
      for (const u of soloAbogados) {
        const name = getUserName(u);
        if (name) uniq.add(name.toLocaleUpperCase('es-MX'));
      }

      setAbogadosOpts(Array.from(uniq).sort((a, b) => a.localeCompare(b, 'es')));
    } finally {
      setAbogadosLoading(false);
    }
  };

  useEffect(() => {
    if (exportOpen) loadAbogadosFromRegistry();
  }, [exportOpen]);

  // Rehidrata obsDrafts solo si cambian realmente las filas visibles
  useEffect(() => {
    const vis = Array.isArray(visibleRows) ? visibleRows : [];
    setObsDrafts((prev) => {
      const next = { ...prev };
      let changed = false;

      for (const r of vis) {
        const id = r?._id ?? r?.id ?? r?.numeroTramite;
        if (id == null) continue;
        if (!(id in next)) { next[id] = r?.observaciones ?? ''; changed = true; }
      }

      const visIds = new Set(
        vis.map((r) => r?._id ?? r?.id ?? r?.numeroTramite).filter((x) => x != null)
      );
      for (const k of Object.keys(next)) {
        if (!visIds.has(k)) { delete next[k]; changed = true; }
      }
      return changed ? next : prev;
    });
  }, [visibleRows]);

  // Data inicial
  const handleExport = async (format) => {
    try {
      const params = { format };
      if (filtroFrom) params.from = filtroFrom;
      if (filtroTo) params.to = filtroTo;
      if (filtroCliente) params.cliente = filtroCliente;
      if (filtroAbogado) params.abogado = filtroAbogado;

      const res = await axios.get(`${API}/protocolito/export`, {
        params,
        responseType: 'blob',
      });

      const isPdf = format === 'pdf';
      const blob = new Blob([res.data], {
        type: isPdf
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `protocolito_${Date.now()}.${isPdf ? 'pdf' : 'xlsx'}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error al exportar reporte de Protocolito:', err);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const { data } = await axios.get(`${API}/plantillas`);
        setPlantillas(Array.isArray(data) ? data : []);
      } catch {
        setPlantillas([]);
      }
    })();
  }, []);

  const openTplMenu = (evt, row) => {
  setTplAnchorEl(evt.currentTarget);
  setTplRow(row);

  const tipo = tipoFromRow(row);
  const isPoder        = incluye(tipo, 'poder');
  const isRatif        = incluye(tipo, 'ratific');
  const isCompraventa  = incluye(tipo, 'compraventa');
  const isConstitucion = incluye(tipo, 'constituc');

  let opciones = [];
  if (isPoder)        opciones = plantillas.filter(p => p.type === 'poder');
  else if (isRatif)        opciones = plantillas.filter(p => p.type === 'ratificacion');
  else if (isCompraventa)  opciones = plantillas.filter(p => p.type === 'compraventa');
  else if (isConstitucion) opciones = plantillas.filter(p => p.type === 'constitucion');
  setTplOptions(opciones);
};

const closeTplMenu = () => { setTplAnchorEl(null); setTplRow(null); setTplOptions([]); };

// Descarga por id único — usa el endpoint dinámico que consulta la BD
const descargarPlantilla = (id) => {
  const row = tplRow;
  if (row?._id) {
    window.open(`${API}/Protocolito/${row._id}/plantilla/${id}`, '_blank');
  } else {
    window.open(`${API}/plantillas/${id}/download`, '_blank');
  }
  closeTplMenu();
};


  const fetchPicker = async (query) => {
    setPickerLoading(true);
    try {
      let list = [];
      try {
        const { data } = await axios.get(`${API}/clientes/search`, { params: { q: query} });
        if (Array.isArray(data) && data.length) list = data;
      } catch { /* fallback */ }

      if (!Array.isArray(list) || list.length === 0) {
        const { data } = await axios.get(`${API}/clientes`);
        list = Array.isArray(data) ? data : [];
      }

      const qstr = norm(query);
      let elegibles = list.filter(isEligible);
      if (qstr) {
        elegibles = elegibles.filter(
          (c) =>
            norm(c?.nombre).includes(qstr) ||
            norm(c?.abogado).includes(qstr) ||
            norm(c?.motivo).includes(qstr)
        );
      }
      elegibles = elegibles.filter(Boolean).sort((a, b) => timeOf(b) - timeOf(a));
      setPickerRows(elegibles);
    } catch {
      setPickerRows([]);
    } finally {
      setPickerLoading(false);
    }
  };

  const openPickerFor = (target) => {
    setPickerTarget(target);
    setPickerOpen(true);
    setPickerQ('');
    fetchPicker('');
  };
  const onChangePickerQ = (v) => {
    setPickerQ(v);
    clearTimeout(pickerTimer.current);
    pickerTimer.current = setTimeout(() => fetchPicker(v), 250);
  };

  const selectClienteFromPicker = (cliente) => {
    if (!cliente) return;
    if (pickerTarget === 'new') {
      setSelectedCliente(cliente);
      setNewRow((prev) => applyClienteToProtocolito(cliente, prev));
      const baseTipo =
        cliente?.motivo || cliente?.tipoTramite || cliente?.servicio || cliente?.accion || '';
      setNewSubtipo(getSubtipoFromTipo(baseTipo));
    } else if (pickerTarget) {
      setDrafts((prev) => ({
        ...prev,
        [pickerTarget]: applyClienteToProtocolito(cliente, prev[pickerTarget] || {})
      }));
    }
    setPickerOpen(false);
  };

  // Contador de volumen: se refresca junto con fetchData (después de cada
  // alta/edición propia) y además en tiempo real vía socket cada vez que
  // CUALQUIER usuario toma un número nuevo, sin necesidad de recargar.
  const [volInfo, setVolInfo] = useState(null);
  const fetchVolumenActual = async () => {
    try {
      const { data } = await axios.get(`${API}/protocolito/volumen-actual`);
      if (data?.ok) setVolInfo(data.data);
    } catch {
      // silencioso: si falla, simplemente no se muestra el contador
    }
  };

  useEffect(() => {
    const socket = io(SOCKET_ORIGIN, { path: '/socket.io' });
    socket.on('protocolito:volumen', (data) => setVolInfo(data));
    return () => socket.disconnect();
  }, []);

  // Candado de solo lectura: solo ADMIN lo puede cambiar; cuando está
  // deshabilitado, TODOS quedan en modo lectura (incluido ADMIN).
  const esAdmin = user?.role === 'ADMIN' || user?.role === 'admin';
  const [protocolitoHabilitado, setProtocolitoHabilitado] = useState(true);
  const [togglingCandado, setTogglingCandado] = useState(false);
  const soloLectura = !protocolitoHabilitado;

  // Umbrales de la alerta automática de cambio de volumen (100/50/10 por
  // defecto, editables por ADMIN). El de "salto de volumen" (faltan=0) no
  // es editable: siempre existe, es el evento en sí.
  const [umbralesAlerta, setUmbralesAlerta] = useState([100, 50, 10]);
  const [umbralesEdit, setUmbralesEdit] = useState('100, 50, 10');
  const [guardandoUmbrales, setGuardandoUmbrales] = useState(false);

  const fetchCandado = async () => {
    try {
      const { data } = await axios.get(`${API}/protocolito/config`);
      if (data?.ok) {
        setProtocolitoHabilitado(data.data.habilitado !== false);
        const u = Array.isArray(data.data.umbralesAlerta) && data.data.umbralesAlerta.length
          ? data.data.umbralesAlerta
          : [100, 50, 10];
        setUmbralesAlerta(u);
        setUmbralesEdit(u.join(', '));
      }
    } catch {
      // silencioso: si falla, se asume habilitado (no se bloquea por error de red)
    }
  };

  useEffect(() => {
    fetchCandado();
    const socket = io(SOCKET_ORIGIN, { path: '/socket.io' });
    socket.on('protocolito:config', (data) => {
      setProtocolitoHabilitado(data.habilitado !== false);
      if (Array.isArray(data.umbralesAlerta) && data.umbralesAlerta.length) {
        setUmbralesAlerta(data.umbralesAlerta);
        setUmbralesEdit(data.umbralesAlerta.join(', '));
      }
    });
    return () => socket.disconnect();
  }, []);

  const toggleCandado = async () => {
    setTogglingCandado(true);
    try {
      const { data } = await axios.patch(`${API}/protocolito/config`, { habilitado: !protocolitoHabilitado });
      if (data?.ok) setProtocolitoHabilitado(data.data.habilitado !== false);
    } catch (err) {
      setMsg({ type: 'error', text: err?.response?.data?.mensaje || 'No se pudo cambiar el candado de Protocolito' });
    } finally {
      setTogglingCandado(false);
    }
  };

  const guardarUmbrales = async () => {
    const nums = umbralesEdit
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);

    if (!nums.length) {
      setMsg({ type: 'warn', text: 'Escribe al menos un número de umbral válido, separados por coma' });
      return;
    }

    setGuardandoUmbrales(true);
    try {
      const { data } = await axios.patch(`${API}/protocolito/config`, { umbralesAlerta: nums });
      if (data?.ok) {
        setUmbralesAlerta(data.data.umbralesAlerta);
        setUmbralesEdit(data.data.umbralesAlerta.join(', '));
        setMsg({ type: 'ok', text: 'Umbrales de alerta actualizados' });
      }
    } catch (err) {
      setMsg({ type: 'error', text: err?.response?.data?.mensaje || 'No se pudieron guardar los umbrales' });
    } finally {
      setGuardandoUmbrales(false);
    }
  };

  // Guardia común para toda acción que escribe: si está en solo lectura,
  // avisa y corta antes de siquiera llamar al backend (que de todos modos
  // lo rechazaría con 423).
  const bloqueadoPorSoloLectura = () => {
    if (soloLectura) {
      setMsg({ type: 'warn', text: 'Protocolito está deshabilitado temporalmente por administración (modo solo lectura).' });
      return true;
    }
    return false;
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API}/protocolito`, {
        params: q ? { q } : {}
      });
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.mensaje || 'Error cargando datos' });
    } finally {
      setLoading(false);
    }
    fetchVolumenActual();
  };
  useEffect(() => { fetchData(); }, [q]);

  // acciones
  const onEdit = (row) => {
    if (bloqueadoPorSoloLectura()) return;
    setEditingId(row._id);
    setDrafts(prev => ({
      ...prev,
      [row._id]: {
        numeroTramite: row.numeroTramite,
        tipoTramite: row.tipoTramite || row.motivo || row.servicio || row.accion || '',
        cliente: row.cliente,
        fecha: formatDateInput(row.fecha),
        abogado: row.abogado,
        observaciones: row.observaciones || ''
      }
    }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onCancel = (id) => {
    if (adding && id === 'new') {
      setNewRow(emptyRow);
      setSelectedCliente(null);
      setAdding(false);
      setNewSubtipo('');
      setPoderFile(null);
      setPoderInspeccion(null);
      setPoderInspeccionError('');
    }
    setEditingId(null);
    setDrafts(prev => {
      const cp = { ...prev };
      delete cp[id];
      return cp;
    });
  };

  const onChangeDraft = (id, field, value) => {
    if (id === 'new') setNewRow(prev => ({ ...prev, [field]: value }));
    else setDrafts(prev => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  };

  const validateRow = ({ numeroTramite, tipoTramite, cliente, fecha, abogado }) => {
    if (!numeroTramite || !tipoTramite || !cliente || !fecha || !abogado) {
      return 'Todos los campos son obligatorios';
    }
    if (isNaN(Number(numeroTramite))) return 'El número de trámite debe ser numérico';
    return null;
  };

  // Sube el .docx del Poder para que Claude lo revise antes de guardar —
  // informativo, no bloquea. Mismo flujo que en Escrituras.
  const inspeccionarPoderFile = async (file) => {
    setPoderFile(file);
    setPoderInspeccion(null);
    setPoderInspeccionError('');
    if (!file) return;

    setPoderInspeccionando(true);
    try {
      const fd = new FormData();
      fd.append('documento', file);
      const cidInsp = selectedCliente?._id ?? selectedCliente?.id;
      if (cidInsp != null) fd.append('clienteId', String(cidInsp));
      if (newRow?.tipoTramite) fd.append('tipoTramite', String(newRow.tipoTramite));
      const { data } = await axios.post(`${API}/protocolito/poder/inspeccionar`, fd);
      setPoderInspeccion(data?.data || null);
    } catch (e) {
      setPoderInspeccionError(e?.response?.data?.mensaje || 'No se pudo analizar el documento.');
    } finally {
      setPoderInspeccionando(false);
    }
  };

  const onSaveNew = async () => {
    // Candado contra doble clic / doble submit: si ya hay un guardado en
    // curso, ignora clics adicionales en vez de crear el trámite duplicado.
    if (savingNewRef.current) return;
    savingNewRef.current = true;
    setSavingNew(true);
    try {
    if (bloqueadoPorSoloLectura()) return;
    const cid = selectedCliente?._id || selectedCliente?.id;
    if (!cid) return setMsg({ type: 'warn', text: 'Selecciona un cliente primero' });

    try {
      const finalTipo = String(newRow.tipoTramite || '').trim();
      const { data: resp } = await axios.post(`${API}/protocolito`, { clienteId: cid });

      let createdId = resp?.id || resp?._id || resp?.data?._id || null;
      let createdNumero = resp?.numeroTramite || resp?.data?.numeroTramite || null;

      if (!createdId && createdNumero != null) {
        try {
          const { data: list } = await axios.get(`${API}/protocolito`, {
            params: { q: String(createdNumero) }
          });
          const arr = Array.isArray(list) ? list : [];
          const found = arr.find((r) => Number(r?.numeroTramite) === Number(createdNumero));
          if (found?._id) {
            createdId = found._id;
            createdNumero = createdNumero ?? found.numeroTramite;
          }
        } catch {}
      }

      if (createdId && finalTipo) {
        const payloadPut = {
          numeroTramite: Number(createdNumero || 0),
          tipoTramite: finalTipo,
          cliente: String(newRow.cliente || ''),
          fecha: newRow.fecha,
          clienteId: String(cid),
          // Marca este PUT como el que finaliza el alta recién creada (vs.
          // una edición posterior desde el panel de edición) — así el
          // backend solo exige/analiza el documento de Poder aquí.
          altaInicial: 'true',
          //abogado: String(newRow.abogado || ''),
        };

        // Poder: manda multipart con el Word adjunto. Si ya se analizó en
        // la vista previa, manda ese resultado también para que el backend
        // no vuelva a llamar a la IA una segunda vez.
        const esPoderConArchivo = incluye(finalTipo, 'poder') && poderFile;
        let bodyToSend = payloadPut;
        if (esPoderConArchivo) {
          const fd = new FormData();
          Object.entries(payloadPut).forEach(([k, v]) => {
            if (v === null || v === undefined) return;
            fd.append(k, v);
          });
          fd.append('documento', poderFile);
          if (poderInspeccion) {
            fd.append('poderInspeccionJSON', JSON.stringify(poderInspeccion));
          }
          bodyToSend = fd;
        }

        await axios.put(`${API}/protocolito/${createdId}`, bodyToSend);
      }

      await fetchData();
      setNewRow(emptyRow);
      setSelectedCliente(null);
      setAdding(false);
      setNewSubtipo('');
      setPoderFile(null);
      setPoderInspeccion(null);
      setPoderInspeccionError('');
      setMsg({ type: 'ok', text: `Trámite ${createdNumero ?? ''} creado` });
    } catch (err2) {
      const t = err2.response?.data?.mensaje || 'Error al crear';
      setMsg({ type: 'error', text: t });
    }
    } finally {
      savingNewRef.current = false;
      setSavingNew(false);
    }
  };

  const onSaveEdit = async (id) => {
    if (bloqueadoPorSoloLectura()) return;
    const draft = drafts[id];
    const err = validateRow(draft);
    if (err) return setMsg({ type: 'warn', text: err });

    try {
      const payload = {
        numeroTramite: Number(draft.numeroTramite),
        tipoTramite: draft.tipoTramite.trim(),
        cliente: draft.cliente.trim(),
        fecha: draft.fecha,
        abogado: draft.abogado.trim(),
        ...(isAdmin ? { observaciones: (draft.observaciones || '').trim() } : {})
      };
      await axios.put(`${API}/protocolito/${id}`, payload);
      await fetchData();
      onCancel(id);
      setMsg({ type: 'ok', text: 'Registro actualizado' });
    } catch (err2) {
      const t = err2.response?.status === 409
        ? 'El número de trámite ya existe'
        : (err2.response?.data?.mensaje || 'Error al actualizar');
      setMsg({ type: 'error', text: t });
    }
  };

  const onDelete = async (id) => {
    if (bloqueadoPorSoloLectura()) return;
    if (!window.confirm('¿Eliminar este registro?')) return;
    try {
      await axios.delete(`${API}/protocolito/${id}`);
      await fetchData();
      setMsg({ type: 'ok', text: 'Registro eliminado' });
    } catch (err2) {
      setMsg({ type: 'error', text: err2.response?.data?.mensaje || 'Error al eliminar' });
    }
  };

  const startAdd = () => {
  if (bloqueadoPorSoloLectura()) return;
  if (!canTakeProtocolito) {
    setMsg({ type: 'warn', text: 'Tu usuario no tiene permiso para tomar número de protocolito' });
    return;
  }

  setAdding(true);
  setNewRow(emptyRow);
  setSelectedCliente(null);
  setNewSubtipo('');
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

  const handleSelectFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (bloqueadoPorSoloLectura()) { e.target.value = ''; return; }
    setImporting(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await axios.post(`${API}/protocolito/import`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      await fetchData();
      setMsg({
        type: 'ok',
        text:
          `Importado: recibidas=${data.recibidas}, procesadas=${data.procesadas}, insertadas=${data.insertadas}, actualizadas=${data.actualizadas}` +
          (data.errores?.length ? `, con ${data.errores.length} fila(s) con error` : '')
      });
    } catch (err2) {
      const t = err2.response?.data?.mensaje || 'Error al importar';
      setMsg({ type: 'error', text: t });
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const onlyDate = (raw) => {
    if (!raw) return '—';
    const d = raw instanceof Date ? raw : new Date(raw);
    if (!Number.isNaN(d.getTime())) return d.toLocaleDateString('es-MX');
    const m = String(raw).match(/\d{4}-\d{2}-\d{2}/);
    if (m) return m[0];
    const i = String(raw).indexOf('T');
    return i > 0 ? String(raw).slice(0, i) : String(raw);
  };

  // ======= Entregar =======
  const openDeliver = async (row) => {
    try {
      setDeliverRow(row);
      setDeliverPhone('—');
      setDeliverNotes('');
      setDeliverOpen(true);

      const { data } = await axios.get(`${API}/protocolito/${row._id}/entrega-info`);
      setDeliverPhone(data?.telefono || '—');
    } catch {
      setDeliverPhone('—');
    }
  };

  const closeDeliver = () => {
    setDeliverOpen(false);
    setDeliverRow(null);
    setDeliverPhone('—');
    setDeliverNotes('');
    setDeliverLoading(false);
  };

  const confirmDeliver = async () => {
    if (!deliverRow?._id) return;
    if (bloqueadoPorSoloLectura()) return;
    setDeliverLoading(true);
    try {
      await axios.post(`${API}/protocolito/${deliverRow._id}/entregar`, {
        telefono: deliverPhone && deliverPhone !== '—' ? String(deliverPhone) : undefined,
        notas: deliverNotes || undefined
      });
      setMsg({ type: 'ok', text: 'Trámite marcado como entregado' });
      closeDeliver();
      fetchData();
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.mensaje || 'No se pudo marcar como entregado' });
      setDeliverLoading(false);
    }
  };
  // ======= FIN Entregar =======

  // Abrir PDF de recibo
  const openReciboPdf = async (row) => {
    try {
      const numero = row?.numeroTramite;
      if (!numero) {
        setMsg({ type: 'warn', text: 'Este registro no tiene # de trámite.' });
        return;
      }
      const { data } = await axios.get(
        `${API}/recibos/by-control/${encodeURIComponent(numero)}/latest`
      );
      const pdfUrl = `${API}/recibos/${data.id}/pdf`;
      window.open(pdfUrl, '_blank');
    } catch (e) {
      const msg =
        e?.response?.data?.msg ||
        (e?.response?.status === 404
          ? 'No existe un recibo guardado para este trámite.'
          : 'No se pudo abrir el PDF del recibo.');
      setMsg({ type: 'warn', text: msg });
    }
  };


  // columnas tabla principal
  const baseColumns = [
    { field: 'numeroTramite', headerName: '# Trámite', width: 110, minWidth: 100, type: 'number' },
    {
      field: 'tipoTramite',
      headerName: 'Tipo de trámite',
      flex: 0.9, minWidth: 160,
      valueGetter: (p, row) => {
        const r = p?.row ?? row ?? {};
        return r.tipoTramite || r.motivo || r.servicio || r.accion || '—';
      }
    },
    { field: 'cliente', headerName: 'Cliente', flex: 1.4, minWidth: 240 },
    {
      field: 'fecha',
      headerName: 'Fecha',
      width: 120, minWidth: 110,
      renderCell: (params) => onlyDate(params?.row?.createdAt ?? params?.row?.fecha),
      sortComparator: (_v1, _v2, cellParams1, cellParams2) => {
        const ra = cellParams1?.row?.fecha;
        const rb = cellParams2?.row?.fecha;
        const ta = Date.parse(ra);
        const tb = Date.parse(rb);
        return (Number.isNaN(ta) ? 0 : ta) - (Number.isNaN(tb) ? 0 : tb);
      },
    },
    { field: 'abogado', headerName: 'Abogado', width: 140, minWidth: 130 },
     { field: 'volumen', headerName: 'Volumen', width: 110, minWidth: 90, type: 'number' }, // ✅ NUEVO
    {
      field: 'custodia',
      headerName: 'Custodia',
      width: 220,
      minWidth: 200,
      sortable: false,
      filterable: false,
      renderCell: (p) => {
        const row = p?.row ?? {};
        return (
          <CustodiaControl
            tipoTramite="Protocolito"
            control={row.numeroTramite}
            custodia={row.custodia}
            abogadoAsignado={row.abogado}
            onChanged={(nueva) =>
              setRows((prev) =>
                prev.map((r) => (r.numeroTramite === row.numeroTramite ? { ...r, custodia: nueva } : r))
              )
            }
          />
        );
      },
    },
  ];

  const plantillasColumn = {
  field: 'plantillas',
  headerName: 'Plantillas',
  width: 150, minWidth: 140,
  sortable: false,
  filterable: false,
  renderCell: (params) => {
    const t = tipoFromRow(params.row);
    const label =
      incluye(t, 'poder')       ? 'Descargar (Poder)' :
      incluye(t, 'ratific')     ? 'Descargar (Ratificación)' :
      incluye(t, 'compraventa') ? 'Descargar (Compraventa)' :
      incluye(t, 'constituc')   ? 'Descargar (Constitución)' :
      'Descargar';
    return (
      <button
        className="btn btn-editar"
        style={{ padding: '6px 10px', fontSize: 13 }}
        onClick={(e) => { e.stopPropagation(); openTplMenu(e, params.row); }}

      >
        {label}
      </button>
    );
  }
};


  const actionsColumn = {
    field: 'acciones',
    headerName: 'Acciones',
    width: 360, minWidth: 300,
    sortable: false,
    filterable: false,
    renderCell: (params) => {
      const r = params.row || {};
      const entregado = r?.estatus_entrega === 'Entregado';
      return (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {isAdmin && (
            <>
              <button
                className="btn btn-editar"
                style={{ padding: '6px 10px', fontSize: 13 }}
                onClick={() => onEdit(r)}
              >
                Editar
              </button>
              <button
                className="btn btn-danger"
                style={{ padding: '6px 10px', fontSize: 13 }}
                onClick={() => onDelete(r._id)}
              >
                Eliminar
              </button>
            </>
          )}
          {canSeeReciboBtn && (
            <ReciboIndicator
              row={r}
              openReciboPdf={openReciboPdf}
              isAbogado={isAbogado}
              canModifyRecibos={canModifyRecibos}
              openMissing={openMissing}
              onViewJustify={(vrow) => { setJustifyViewRow(vrow); setJustifyViewOpen(true); }}
            />
          )}

          {canDeliver && (
            <button
              className="btn btn-editar"
              style={{ padding: '6px 10px', fontSize: 13, background: entregado ? '#e8e8e8' : undefined }}
              disabled={entregado}
              onClick={() => openDeliver(r)}
              title={entregado ? 'Ya entregado' : 'Marcar como entregado'}
            >
              {entregado ? 'Entregado' : 'Entregar'}
            </button>
          )}
        </div>
      );
    }
  };

  // Columna de Observaciones (solo admin)
  const observacionesColumn = {
  field: 'observaciones',
  headerName: 'Observaciones',
  flex: 1.4,
  minWidth: 260,
  sortable: false,
  filterable: false,
  renderCell: (params) => {
    const row = params?.row || {};
    const id = getRowKey(row) ?? params?.id;
    const value = obsDrafts[id] ?? '';

    const stopGrid = (e) => {
      e.stopPropagation();
      if (e.nativeEvent?.stopImmediatePropagation) {
        e.nativeEvent.stopImmediatePropagation();
      }
    };

    const onKeyDown = async (e) => {
      stopGrid(e);
      if (e.key === 'Enter' && e.shiftKey) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (!obsSaving[id]) {
          await saveObs(id, row);
        }
      }
    };

    return (
      <div style={{ display: 'flex', alignItems: 'stretch', width: '100%', gap: 6 }}>
        <textarea
          rows={3}
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            setObsDrafts((prev) => (prev[id] === v ? prev : { ...prev, [id]: v }));
          }}
          onBlur={async () => {
            if (!obsSaving[id]) {
              await saveObs(id, row);
            }
          }}
          onKeyDown={onKeyDown}
          onKeyDownCapture={stopGrid}
          onClick={stopGrid}
          onFocus={stopGrid}
          placeholder="Escribe aquí… (Enter = guardar · Shift+Enter = salto de línea · al salir también guarda)"
          style={{
            width: '100%',
            minHeight: 56,
            resize: 'vertical',
            padding: 6,
            borderRadius: 8,
            border: '1px solid #ddd',
            lineHeight: 1.35,
            fontSize: 13,
            boxSizing: 'border-box'
          }}
        />
        {obsSaving[id] && (
          <span style={{ fontSize: 12, alignSelf: 'center', whiteSpace: 'nowrap' }}>
            Guardando…
          </span>
        )}
      </div>
    );
  }
};

  // === Construcción de columnas ===
  const showActionsColumn = isAdmin || canSeeReciboBtn;
  const columns = [
    ...baseColumns,
    plantillasColumn,
    ...(showActionsColumn ? [actionsColumn] : []),
    ...(isAdmin ? [observacionesColumn] : []), // <- SOLO ADMIN
  ];

  // columnas picker
  const pickerCols = [
    {
      field: 'id',
      headerName: 'ID',
      width: 90,
      valueGetter: (p, row) => {
        const r = pickRowFromVG(p, row);
        return r?.id ?? r?._id ?? '';
      }
    },
    { field: 'nombre', headerName: 'Cliente', flex: 1, minWidth: 220 },
    {
      field: 'abogado',
      headerName: 'Abogado',
      width: 180,
      valueGetter: (p, row) => pickRowFromVG(p, row)?.abogado || '—'
    },
    {
      field: 'motivo',
      headerName: 'Motivo / Servicio',
      width: 200,
      valueGetter: (p, row) => {
        const r = pickRowFromVG(p, row);
        return r?.motivo || r?.servicio || r?.accion || r?.tipoTramite || '—';
      }
    },
    {
      field: 'hora_llegada',
      headerName: 'Llegada',
      width: 180,
      valueGetter: (p, row) => {
        const v = pickRowFromVG(p, row)?.hora_llegada;
        return v ? new Date(v).toLocaleString() : '—';
      }
    },
    {
      field: 'pick',
      headerName: 'Seleccionar',
      width: 150,
      sortable: false,
      renderCell: (p) => (
        <button onClick={() => selectClienteFromPicker(p.row)}>Usar</button>
      )
    }
  ];

  return (
    <div className="protocolito-container" style={{ padding: 16 }}>
      <div className="protocolito-title-wrap">
        <span className="protocolito-title-line" />
        <h2 className="protocolito-title">Protocolito</h2>
        <span className="protocolito-title-line right" />
      </div>

      {volInfo && (
        <div
          className={`protocolito-volumen-banner ${volInfo.faltan <= 20 ? 'alerta' : ''}`}
          title={`El volumen ${volInfo.volumenActual + 1} empieza en el trámite #${volInfo.inicioSiguienteVolumen}`}
        >
          <span className="protocolito-volumen-banner-vol">Volumen {volInfo.volumenActual}</span>
          <span className="protocolito-volumen-banner-txt">
            Faltan <strong className="protocolito-volumen-numero">{volInfo.faltan}</strong> trámite{volInfo.faltan === 1 ? '' : 's'} para cambiar de volumen
          </span>
        </div>
      )}

      {soloLectura && (
        <div className="protocolito-candado-banner">
          <span className="protocolito-candado-icono">🔒</span>
          <span>
            Protocolito está <strong>deshabilitado</strong> por administración — modo solo lectura. Nadie puede
            tomar, editar ni entregar trámites hasta que un administrador lo vuelva a habilitar.
          </span>
        </div>
      )}

      {esAdmin && (
        <div className="protocolito-candado-admin">
          <span>
            Estado del módulo: <strong>{protocolitoHabilitado ? 'Habilitado' : 'Deshabilitado'}</strong>
          </span>
          <button
            className={`protocolito-candado-btn ${protocolitoHabilitado ? 'apagar' : 'encender'}`}
            onClick={toggleCandado}
            disabled={togglingCandado}
          >
            {togglingCandado
              ? 'Actualizando…'
              : protocolitoHabilitado ? '🔒 Deshabilitar Protocolito' : '🔓 Habilitar Protocolito'}
          </button>
        </div>
      )}

      {esAdmin && (
        <div className="protocolito-alertas-admin">
          <div className="protocolito-alertas-admin-titulo">
            Alerta automática de cambio de volumen
          </div>

          <div className="protocolito-alertas-admin-estado">
            {volInfo ? (
              [...umbralesAlerta].sort((a, b) => b - a).map((u) => {
                let estado;
                if (volInfo.faltan > u) estado = `faltan ${volInfo.faltan - u} para esta alerta`;
                else if (volInfo.faltan === u) estado = 'se dispara ahora mismo';
                else estado = 'ya se disparó en este volumen';
                return (
                  <span key={u} className="protocolito-alertas-admin-pill">
                    <strong>{u}</strong> restantes — {estado}
                  </span>
                );
              })
            ) : (
              <span>Cargando estado…</span>
            )}
            <span className="protocolito-alertas-admin-pill fijo">
              <strong>Salto de volumen</strong> — {volInfo?.faltan === 0 ? 'se dispara ahora mismo' : 'siempre se dispara al llegar a 0 (no editable)'}
            </span>
          </div>

          <div className="protocolito-alertas-admin-edit">
            <label>
              Umbrales de preaviso (separados por coma):
              <input
                type="text"
                value={umbralesEdit}
                onChange={(e) => setUmbralesEdit(e.target.value)}
                placeholder="100, 50, 10"
              />
            </label>
            <button
              className="protocolito-candado-btn encender"
              onClick={guardarUmbrales}
              disabled={guardandoUmbrales}
            >
              {guardandoUmbrales ? 'Guardando…' : 'Guardar umbrales'}
            </button>
          </div>
        </div>
      )}

      {/* Barra de acciones */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        {canTakeProtocolito && (
          <button className="btn btn-primary" onClick={startAdd} disabled={adding || editingId || soloLectura}>
            + Agregar trámite
          </button>
        )}

        {/* Importar Excel */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          style={{ display: 'none' }}
          onChange={handleSelectFile}
        />
        <button
          className="btn btn-primary btn-excel"
          onClick={() => fileInputRef.current?.click()}
          disabled={importing || soloLectura}
        >
          {importing ? 'Importando…' : 'Importar Excel'}
        </button>

        {/* Exportar */}
        {canExport && (
          <Button variant="text" onClick={() => setExportOpen(true)}>
            Exportar protocolito
          </Button>
        )}

        <input
          type="text"
          placeholder="Buscar por número, cliente, tipo o abogado"
          value={q}
          onChange={e => setQ(e.target.value)}
          style={{ flex: 1, minWidth: 260, maxWidth: 520 }}
        />
        <button className='btn btn-primary' onClick={fetchData}>Actualizar</button>
      </div>

      {/* Mensajes */}
      {msg && (
        <div
          style={{
            marginBottom: 10,
            padding: '8px 12px',
            borderRadius: 8,
            background: msg.type === 'ok' ? '#e8fff1' : msg.type === 'warn' ? '#fff9e6' : '#ffecec',
            border: `1px solid ${msg.type === 'ok' ? '#62c28e' : msg.type === 'warn' ? '#f2c200' : '#e57373'}`
          }}
          onClick={() => setMsg(null)}
        >
          {msg.text}
        </div>
      )}

      {/* Panel de agregar */}
      {adding && (
        <div style={{
          border: '1px solid #e3e7ee',
          borderRadius: 14,
          padding: 20,
          marginBottom: 16,
          background: '#fafbfd',
          boxShadow: '0 1px 3px rgba(16,24,40,0.04)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <span style={{ fontSize: 20 }}>📝</span>
            <div style={{ fontWeight: 700, fontSize: 14.5, color: '#1a2233' }}>Nuevo trámite</div>
          </div>

          <AvisoRiesgoCliente clienteId={selectedCliente?._id || selectedCliente?.id} nombre={newRow.cliente} />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#667085', letterSpacing: 0.3 }}>CLIENTE</span>
              <Button
                variant="outlined"
                onClick={() => openPickerFor('new')}
                style={{ height: 40, whiteSpace: 'nowrap', fontWeight: 700 }}
              >
                {selectedCliente ? 'Cambiar cliente' : 'Seleccionar cliente'}
              </Button>
            </div>

            <input type="hidden" value={newRow.numeroTramite ? String(newRow.numeroTramite) : ''} readOnly />

            <TextField
              label="Tipo de trámite"
              size="small"
              value={newRow.tipoTramite || ''}
              InputProps={{ readOnly: true }}
              style={{ minWidth: 200 }}
            />

            {incluye(newRow.tipoTramite, 'poder') && (
              <TextField
                select
                label="Tipo de poder"
                size="small"
                value={newSubtipo}
                onChange={(e) => {
                  const v = e.target.value;
                  setNewSubtipo(v);
                  setNewRow((prev) => {
                    const base = stripSubtipo(prev.tipoTramite || 'Poder');
                    return { ...prev, tipoTramite: v ? `${base} ${v}` : base };
                  });
                }}
                style={{ minWidth: 180 }}
              >
                <MenuItem value="">— Tipo de poder —</MenuItem>
                {SUBTIPOS_BY_TIPO.poder.map((s) => (
                  <MenuItem key={s} value={s}>{s}</MenuItem>
                ))}
              </TextField>
            )}

            <TextField label="Cliente" size="small" value={newRow.cliente || ''} InputProps={{ readOnly: true }} style={{ minWidth: 200 }} />
            <TextField label="Fecha" size="small" value={newRow.fecha || ''} InputProps={{ readOnly: true }} style={{ minWidth: 140 }} />
            <TextField label="Abogado responsable" size="small" value={newRow.abogado || ''} InputProps={{ readOnly: true }} style={{ minWidth: 220 }} />
          </div>

          {/* Poder: documento Word ya redactado — la IA lo revisa pero no
              bloquea por el puntaje. Mismo mecanismo que en Escrituras. */}
          {incluye(newRow.tipoTramite, 'poder') && (
            <div
              style={{
                border: '1px solid #e3e7ee',
                borderRadius: 14,
                padding: 16,
                marginTop: 16,
                background: '#fafbfd',
                boxShadow: '0 1px 3px rgba(16,24,40,0.04)',
              }}
            >
              <style>{'@keyframes spin { to { transform: rotate(360deg); } }'}</style>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <span style={{ fontSize: 20 }}>📄</span>
                <div style={{ fontWeight: 700, fontSize: 14.5, color: '#1a2233' }}>Documento del Poder (Word)</div>
              </div>

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 14px',
                  borderRadius: 8,
                  background: '#fff',
                  border: '1px solid #d7deea',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 600,
                  color: '#2b4bff',
                }}
              >
                ⬆ Elegir archivo .docx
                <input
                  type="file"
                  accept=".docx"
                  onChange={(e) => inspeccionarPoderFile(e.target.files?.[0] || null)}
                  style={{ display: 'none' }}
                />
              </label>
              {poderFile && (
                <span style={{ marginLeft: 10, fontSize: 13, color: '#44506b' }}>{poderFile.name}</span>
              )}

              {poderInspeccionando && (
                <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#666' }}>
                  <span style={{
                    width: 14, height: 14, borderRadius: '50%',
                    border: '2px solid #cfd6e4', borderTopColor: '#2b4bff',
                    display: 'inline-block', animation: 'spin 0.8s linear infinite',
                  }} />
                  Analizando con IA…
                </div>
              )}

              {poderInspeccionError && (
                <div style={{
                  marginTop: 12, padding: '8px 12px', borderRadius: 8,
                  background: '#fff4f4', border: '1px solid #f3c6c6',
                  fontSize: 13, color: '#9a2a2a',
                }}>
                  {poderInspeccionError} — puedes continuar de todos modos, la revisión es solo informativa.
                </div>
              )}

              {poderInspeccion && (() => {
                const pct = poderInspeccion.porcentaje;
                const tono =
                  pct == null ? { bg: '#eef0f4', fg: '#667085', ring: '#c2c8d4' }
                    : pct >= 90 ? { bg: '#e9f9ee', fg: '#1a7f37', ring: '#2e7d32' }
                    : pct >= 70 ? { bg: '#fff6e5', fg: '#9a6400', ring: '#ed6c02' }
                    : { bg: '#fdeceb', fg: '#b42318', ring: '#c62828' };
                return (
                  <div
                    style={{
                      marginTop: 14,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      padding: '12px 14px',
                      borderRadius: 10,
                      background: tono.bg,
                      border: `1px solid ${tono.ring}33`,
                    }}
                  >
                    <div
                      style={{
                        flexShrink: 0,
                        width: 52, height: 52, borderRadius: '50%',
                        border: `3px solid ${tono.ring}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontWeight: 800, fontSize: pct != null ? 15 : 11,
                        color: tono.fg, background: '#fff',
                      }}
                    >
                      {pct != null ? `${pct}%` : 'N/D'}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 13, color: tono.fg }}>
                        {pct == null ? 'No se pudo calificar' : pct >= 90 ? 'Listo para guardar' : pct >= 70 ? 'Revisar antes de continuar' : 'Necesita correcciones importantes'}
                      </div>
                      {poderInspeccion.resumen && (
                        <div style={{
                          marginTop: 2, fontSize: 12.5, color: '#44506b',
                          overflow: 'hidden', textOverflow: 'ellipsis',
                          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                        }}>
                          {poderInspeccion.resumen}
                        </div>
                      )}
                    </div>

                    <Button
                      variant="outlined"
                      size="small"
                      onClick={() => setPoderPreviewOpen(true)}
                      style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                    >
                      Ver documento y sugerencias
                    </Button>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Modal: vista previa del Word + sugerencias completas de la IA.
              Pura lectura — nunca modifica el documento real. */}
          <Dialog
            open={poderPreviewOpen}
            onClose={() => setPoderPreviewOpen(false)}
            maxWidth={poderPreviewFullScreen ? false : 'xl'}
            fullWidth={!poderPreviewFullScreen}
            fullScreen={poderPreviewFullScreen}
            TransitionProps={{ onEntered: renderPoderDocxPreview }}
            PaperProps={{
              style: poderPreviewFullScreen ? {} : { height: '92vh' },
            }}
          >
            <DialogTitle style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <span>Revisión del Poder{poderFile ? ` — ${poderFile.name}` : ''}</span>
              <Button
                variant="outlined"
                size="small"
                onClick={() => setPoderPreviewFullScreen((v) => !v)}
                style={{ flexShrink: 0 }}
              >
                {poderPreviewFullScreen ? '⤡ Salir de pantalla completa' : '⤢ Pantalla completa'}
              </Button>
            </DialogTitle>
            <DialogContent dividers style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, padding: 0, overflow: 'hidden' }}>
              <div style={{ display: 'flex', flex: 1, minHeight: 0, gap: 20, width: '100%', padding: 20, boxSizing: 'border-box' }}>
                <div style={{ flex: '2 1 600px', minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#44506b', marginBottom: 8, flexShrink: 0 }}>
                    Vista previa del documento
                  </div>
                  <div
                    style={{
                      flex: 1, minHeight: 0, overflowY: 'auto',
                      border: '1px solid #e3e7ee', borderRadius: 10,
                      background: '#f1f3f6',
                    }}
                  >
                    {poderDocxError && (
                      <div style={{ padding: 16, color: '#9a2a2a', fontSize: 13 }}>{poderDocxError}</div>
                    )}
                    <div ref={poderDocxContainerRef} />
                  </div>
                </div>

                <div style={{ flex: '1 1 340px', minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#44506b', marginBottom: 8, flexShrink: 0 }}>
                    Revisión de la IA
                  </div>

                  <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: 4 }}>

                  {poderInspeccion?.porcentaje != null && (
                    <div style={{ fontSize: 28, fontWeight: 800, marginBottom: 4 }}>
                      {poderInspeccion.porcentaje}% <span style={{ fontSize: 13, fontWeight: 600, color: '#667085' }}>listo</span>
                    </div>
                  )}
                  {poderInspeccion?.desglose && poderInspeccion.desglose.descuento > 0 && (
                    <div style={{ fontSize: 11.5, color: '#667085', marginBottom: 8 }}>
                      100 − {poderInspeccion.desglose.descuento} puntos:{' '}
                      {[
                        ['critico', 'crítico', 'críticos'],
                        ['importante', 'importante', 'importantes'],
                        ['menor', 'menor', 'menores'],
                      ].filter(([k]) => poderInspeccion.desglose[k] > 0).map(([k, s, p]) => (
                        `${poderInspeccion.desglose[k]} ${poderInspeccion.desglose[k] === 1 ? s : p} (×${poderInspeccion.desglose.pesos[k]})`
                      )).join(' · ')}
                    </div>
                  )}

                  {poderInspeccion?.resumen && (
                    <div style={{ fontSize: 13.5, color: '#333', marginBottom: 14 }}>{poderInspeccion.resumen}</div>
                  )}

                  {Array.isArray(poderInspeccion?.comparacionDatos) && poderInspeccion.comparacionDatos.length > 0 && (
                    <div style={{ marginBottom: 16 }}>
                      <div style={{ fontWeight: 700, fontSize: 12.5, color: '#44506b', marginBottom: 6 }}>
                        Comparativa con datos del sistema
                      </div>
                      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                        {poderInspeccion.comparacionDatos.map((d, i) => (
                          <li
                            key={i}
                            style={{
                              display: 'flex', gap: 8, alignItems: 'flex-start',
                              fontSize: 12.5, padding: '7px 10px',
                              background: d.coincide ? '#e9f9ee' : '#fdeceb',
                              border: `1px solid ${d.coincide ? '#bfe6c9' : '#f3c6c6'}`,
                              borderRadius: 8,
                            }}
                          >
                            <span>{d.coincide ? '✅' : '❌'}</span>
                            <span>
                              <strong>{d.campo}</strong>{d.persona ? ` — ${d.persona}` : ''}
                              {d.esperado ? <>: <span style={{ color: '#667085' }}>{d.esperado}</span></> : null}
                              {!d.coincide && d.nota && (
                                <div style={{ marginTop: 2, color: '#9a2a2a' }}>{d.nota}</div>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {Array.isArray(poderInspeccion?.hallazgos) && poderInspeccion.hallazgos.length > 0 ? (
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
                      {poderInspeccion.hallazgos.map((h, i) => {
                        const localizado = poderHallazgosOk[i];
                        return (
                          <li
                            key={i}
                            onClick={() => localizado && irAHallazgo(poderDocxContainerRef.current, i)}
                            title={localizado ? 'Clic para ir a esta parte del documento' : undefined}
                            style={{
                              display: 'flex', gap: 8, alignItems: 'flex-start',
                              fontSize: 13, padding: '8px 10px',
                              background: '#fff6e5', border: '1px solid #f3dfa8',
                              borderRadius: 8, cursor: localizado ? 'pointer' : 'default',
                            }}
                          >
                            <span>⚠️</span>
                            <span>
                              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#9a6400', marginBottom: 2 }}>
                                <span style={{
                                  display: 'inline-block', marginRight: 6, padding: '1px 6px', borderRadius: 6, color: '#fff',
                                  background: h.gravedad === 'critico' ? '#c62828' : h.gravedad === 'menor' ? '#8a94a6' : '#ed6c02',
                                }}>
                                  {h.gravedad === 'critico' ? 'CRÍTICO' : h.gravedad === 'menor' ? 'MENOR' : 'IMPORTANTE'}
                                </span>
                                {h.ubicacion && <>📍 {h.ubicacion}</>}
                              </div>
                              <div>{h.problema}</div>
                              {h.cita && (
                                <div style={{ marginTop: 4, fontSize: 12, color: '#667085', fontStyle: 'italic' }}>
                                  <mark style={{ background: '#ffe14d', padding: '0 2px', borderRadius: 2 }}>“{h.cita}”</mark>
                                  {localizado === false && ' — no se pudo ubicar en la vista previa'}
                                </div>
                              )}
                              {h.correccion && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  style={{ marginTop: 6, padding: '6px 8px', background: '#e9f9ee', border: '1px solid #bfe6c9', borderRadius: 6 }}
                                >
                                  <div style={{ fontSize: 11.5, fontWeight: 700, color: '#1a7f37', marginBottom: 2, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                                    <span>{h.cita ? '✏️ Reemplazar por:' : '➕ Agregar:'}</span>
                                    <span
                                      role="button"
                                      style={{ cursor: 'pointer', textDecoration: 'underline' }}
                                      onClick={() => { try { navigator.clipboard.writeText(h.correccion); } catch (_) { /* sin permiso de portapapeles */ } }}
                                    >
                                      Copiar
                                    </span>
                                  </div>
                                  <div style={{ fontSize: 12.5, whiteSpace: 'pre-wrap', userSelect: 'text' }}>{h.correccion}</div>
                                </div>
                              )}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : Array.isArray(poderInspeccion?.sugerencias) && poderInspeccion.sugerencias.length > 0 ? (
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
                      {poderInspeccion.sugerencias.map((s, i) => (
                        <li
                          key={i}
                          style={{
                            display: 'flex', gap: 8, alignItems: 'flex-start',
                            fontSize: 13, padding: '8px 10px',
                            background: '#fff6e5', border: '1px solid #f3dfa8',
                            borderRadius: 8,
                          }}
                        >
                          <span>⚠️</span>
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (typeof poderInspeccion?.porcentaje === 'number' && poderInspeccion.porcentaje < 90) ? (
                    <div style={{ fontSize: 13, color: '#9a6a00', display: 'flex', gap: 8, alignItems: 'center' }}>
                      ⚠️ La IA detectó problemas pero no los detalló. Revisa el resumen de arriba.
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: '#1a7f37', display: 'flex', gap: 8, alignItems: 'center' }}>
                      ✅ No se encontraron pendientes.
                    </div>
                  )}

                  </div>

                  <div style={{ marginTop: 10, fontSize: 11.5, color: '#98a1b3', flexShrink: 0 }}>
                    Esta revisión es informativa — corrige el documento en Word y vuelve a subirlo para reanalizar.
                    No modifica el archivo original.
                  </div>
                </div>
              </div>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setPoderPreviewOpen(false)}>Cerrar</Button>
            </DialogActions>
          </Dialog>

          <div style={{
            display: 'flex', justifyContent: 'flex-end', gap: 10,
            marginTop: 20, paddingTop: 16, borderTop: '1px solid #e3e7ee',
          }}>
            <Button variant="outlined" onClick={() => onCancel('new')}>
              Cancelar
            </Button>
            <Button variant="contained" onClick={onSaveNew} disabled={!selectedCliente || savingNew}>
              {savingNew ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
        </div>
      )}

      {/* Panel de edición */}
      {editingId && (
        <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr 1.2fr 180px 220px auto', gap: 8, marginBottom: 12, background: '#f9fafb', padding: 8, borderRadius: 8 }}>
          <input
            type="number"
            value={drafts[editingId]?.numeroTramite ?? ''}
            onChange={e => onChangeDraft(editingId, 'numeroTramite', e.target.value)}
            placeholder="# Trámite"
          />
          <input
            type="text"
            value={drafts[editingId]?.tipoTramite ?? ''}
            onChange={e => onChangeDraft(editingId, 'tipoTramite', e.target.value)}
            placeholder="Tipo de trámite"
          />

          {incluye(drafts[editingId]?.tipoTramite || '', 'poder') && (
            <select
              value={getSubtipoFromTipo(drafts[editingId]?.tipoTramite || '')}
              onChange={(e) => {
                const v = e.target.value;
                setDrafts((prev) => {
                  const cur = prev[editingId] || {};
                  const base = stripSubtipo(cur.tipoTramite || 'Poder');
                  return { ...prev, [editingId]: { ...cur, tipoTramite: v ? `${base} ${v}` : base } };
                });
              }}
            >
              <option value="">— Tipo de poder —</option>
              {SUBTIPOS_BY_TIPO.poder.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              value={drafts[editingId]?.cliente ?? ''}
              onChange={e => onChangeDraft(editingId, 'cliente', e.target.value)}
              placeholder="Nombre del cliente"
              style={{ flex: 1 }}
            />
            <Button variant="outlined" onClick={() => openPickerFor(editingId)}>
              Seleccionar cliente
            </Button>
          </div>
          <input type="date" value={drafts[editingId]?.fecha ?? ''} onChange={e => onChangeDraft(editingId, 'fecha', e.target.value)} />
          <input
            type="text"
            value={drafts[editingId]?.abogado ?? ''}
            onChange={e => onChangeDraft(editingId, 'abogado', e.target.value)}
            placeholder="Abogado responsable"
          />

          {isAdmin && (
            <div style={{ gridColumn: '1 / -1' }}>
              <textarea
                rows={3}
                placeholder="Observaciones (solo admin)"
                value={drafts[editingId]?.observaciones ?? ''}
                onChange={e => onChangeDraft(editingId, 'observaciones', e.target.value)}
                style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #ddd' }}
              />
            </div>
          )}

          <div style={{ whiteSpace: 'nowrap' }}>
            <button onClick={() => onSaveEdit(editingId)}>Guardar</button>
            <button onClick={() => onCancel(editingId)} style={{ marginLeft: 8 }}>Cancelar</button>
          </div>
        </div>
      )}

      {/* Tabla principal */}
      <div style={{ width: '100%', overflowX: 'auto' }}>
        <DataGrid
          rows={visibleRows}
          getRowId={(row) =>
            row?._id ?? row?.id ?? row?.numeroTramite ?? `${row?.cliente}-${row?.fecha}`
          }
          columns={columns}
          loading={loading}
          getRowHeight={() => 'auto'} // la fila crece con el textarea
          density="standard"
          pageSizeOptions={[10, 25, 50, 100]}
          initialState={{
            pagination: { paginationModel: { pageSize: 25, page: 0 } },
            sorting: { sortModel: [{ field: 'fecha', sort: 'desc' }] }
          }}
          disableRowSelectionOnClick
          sx={{
            border: '1px solid #eee',
            '& .MuiDataGrid-columnHeaders': { backgroundColor: '#f5f5f5' },
            '& .MuiDataGrid-cell': { py: 0.5, alignItems: 'stretch' },
            '& .MuiDataGrid-row': { maxHeight: 'unset' },
            '& .MuiDataGrid-cellContent': {
              overflow: 'visible',
              whiteSpace: 'normal'
            }
          }}
        />

        <Menu anchorEl={tplAnchorEl} open={Boolean(tplAnchorEl)} onClose={closeTplMenu}>
          {tplRow?.poderInspeccion?.archivoPath && (
            <MenuItem
              onClick={() => {
                window.open(`${API}/Protocolito/${tplRow._id}/poder-documento`, '_blank');
                closeTplMenu();
              }}
              style={{ fontWeight: 700 }}
            >
              📄 Documento subido (el que se validó al guardar)
            </MenuItem>
          )}
          {tplOptions.length > 0
            ? tplOptions.map(p => (
                <MenuItem key={p.key} onClick={() => descargarPlantilla(p.id)}>
                  {p.label}
                </MenuItem>
              ))
            : <MenuItem disabled>
                No hay plantillas para “{tplRow ? tipoFromRow(tplRow) : '—'}”
              </MenuItem>}
        </Menu>
      </div>

      {/* Modal selector de clientes */}
      <Dialog open={pickerOpen} onClose={() => setPickerOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Seleccionar cliente (estatus: Iniciar trámite)</DialogTitle>
        <DialogContent dividers>
          <TextField
            fullWidth size="small" placeholder="Buscar cliente…"
            value={pickerQ} onChange={(e) => onChangePickerQ(e.target.value)} sx={{ mb: 2 }}
          />
          <div style={{ width: '100%' }}>
            <DataGrid
              rows={pickerRows}
              getRowId={(r) =>
                r?._id ?? r?.id ?? r?.ID ?? r?.folio ?? `${r?.nombre}-${r?.hora_llegada}-${Math.random()}`
              }
              columns={pickerCols}
              loading={pickerLoading}
              autoHeight
              pageSizeOptions={[5, 10, 25]}
              initialState={{ pagination: { paginationModel: { pageSize: 10, page: 0 } } }}
              disableRowSelectionOnClick
              onRowDoubleClick={(params) => selectClienteFromPicker(params.row)}
            />
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPickerOpen(false)}>Cerrar</Button>
        </DialogActions>
      </Dialog>

      {/* Modal Exportar protocolito */}
      <Dialog open={exportOpen} onClose={() => setExportOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Exportar protocolito</DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <TextField label="Desde" type="date" size="small" InputLabelProps={{ shrink: true }} value={filtroFrom} onChange={(e) => setFiltroFrom(e.target.value)} />
              <TextField label="Hasta" type="date" size="small" InputLabelProps={{ shrink: true }} value={filtroTo} onChange={(e) => setFiltroTo(e.target.value)} />
            </div>
            <TextField label="Cliente (contiene)" placeholder="Ej. Juan Pérez" size="small" value={filtroCliente} onChange={(e) => setFiltroCliente(e.target.value)} />
            <TextField select label="Abogado" size="small" value={filtroAbogado} onChange={(e) => setFiltroAbogado(e.target.value)} helperText="Selecciona un abogado para filtrar">
              <MenuItem value="">(Todos)</MenuItem>
              {abogadosLoading ? (
                <MenuItem disabled>Cargando…</MenuItem>
              ) : (
                abogadosOpts.map((nombre) => (
                  <MenuItem key={nombre} value={nombre}>{nombre}</MenuItem>
                ))
              )}
            </TextField>
          </div>
        </DialogContent>
        <DialogActions style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button variant="contained" onClick={() => handleExport('excel')}>Exportar Excel</Button>
            <Button variant="outlined" onClick={() => handleExport('pdf')}>Exportar PDF</Button>
          </div>
          <Button onClick={() => setExportOpen(false)}>Cerrar</Button>
        </DialogActions>
      </Dialog>

      {/* Modal de Entregar */}
      <Dialog open={deliverOpen} onClose={closeDeliver} fullWidth maxWidth="sm">
        <DialogTitle>Entregar trámite</DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'grid', gap: 12 }}>
            <TextField label="Cliente" size="small" value={deliverRow?.cliente || '—'} InputProps={{ readOnly: true }} />
            <TextField label="Número de trámite" size="small" value={deliverRow?.numeroTramite ?? '—'} InputProps={{ readOnly: true }} />
            <TextField label="Teléfono" size="small" value={deliverPhone} onChange={(e) => setDeliverPhone(e.target.value)} helperText="Para contactar al cliente al momento de entrega" />
            <TextField label="Notas" size="small" multiline minRows={2} value={deliverNotes} onChange={(e) => setDeliverNotes(e.target.value)} />
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDeliver}>Cancelar</Button>
          <Button variant="contained" onClick={confirmDeliver} disabled={deliverLoading}>
            {deliverLoading ? 'Entregando…' : 'Entregar'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Modal: opciones cuando NO hay recibo */}
      <Dialog open={missingOpen} onClose={closeMissing} fullWidth maxWidth="sm">
        <DialogTitle>Este trámite no tiene recibo</DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'grid', gap: 12 }}>
            <div><b>Trámite:</b> {missingRow?.numeroTramite ?? '—'}</div>
            <div><b>Cliente:</b> {missingRow?.cliente ?? '—'}</div>
            <div style={{ display: 'grid', gap: 8 }}>
  <Button
    variant="contained"
    onClick={() => {
      closeMissing();
      goToGenerarRecibo(missingRow);
    }}
  >
    Generar recibo
  </Button>

  <Button
    variant="outlined"
    onClick={() => {
      setAttachQ('');
      setAttachRows([]);
      setAttachSelectedId(null);
      setAttachOpen(true);
      searchReceipts('');
    }}
  >
    Adjuntar recibo existente
  </Button>

  {canJustifyRecibos && (
    <Button variant="text" onClick={() => setJustifyOpen(true)}>
      Capturar justificante (sin recibo)
    </Button>
  )}
</div>
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeMissing}>Cerrar</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={attachOpen} onClose={() => setAttachOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Adjuntar recibo existente</DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'grid', gap: 12 }}>
            <div><b># Trámite:</b> {missingRow?.numeroTramite ?? '—'} · <b>Cliente:</b> {missingRow?.cliente ?? '—'}</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <TextField fullWidth size="small" placeholder="Buscar por folio, cliente o fecha (YYYY-MM-DD)…"
                value={attachQ} onChange={(e) => setAttachQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && searchReceipts(attachQ)} />
              <Button variant="outlined" onClick={() => searchReceipts(attachQ)} disabled={attachLoading}>
                {attachLoading ? 'Buscando…' : 'Buscar'}
              </Button>
            </div>
            <div style={{ width: '100%' }}>
              <DataGrid
                rows={attachRows}
                getRowId={(r) => r.id || r._id}
                columns={[
                  { field: 'folio', headerName: 'Folio', width: 120 },
                  { field: 'cliente', headerName: 'Cliente', flex: 1, minWidth: 220 },
                  {
                    field: 'fecha', headerName: 'Fecha', width: 130,
                    valueGetter: (p) => (p?.row?.fecha ? new Date(p.row.fecha).toLocaleDateString('es-MX') : '—')
                  },
                  {
                    field: 'total', headerName: 'Total', width: 120,
                    valueGetter: (p) => (p?.row?.total != null) ? `$ ${Number(p.row.total).toFixed(2)}` : '—'
                  },
                  {
                    field: 'controles', headerName: '# Trámites vinculados', width: 190,
                    valueGetter: (p) => Array.isArray(p?.row?.controls) ? p.row.controls.length : 0
                  }
                ]}
                autoHeight loading={attachLoading}
                pageSizeOptions={[5, 10, 25]}
                initialState={{ pagination: { paginationModel: { pageSize: 10, page: 0 } } }}
                disableRowSelectionOnClick
                onRowClick={(params) => setAttachSelectedId(params.id)}
                getRowClassName={(params) => (params.id === attachSelectedId ? 'row-selected' : '')}
              />
            </div>
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAttachOpen(false)}>Cancelar</Button>
          <Button variant="contained" onClick={linkReceipt} disabled={!attachSelectedId}>
            Vincular a este trámite
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={justifyOpen} onClose={() => setJustifyOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Justificante: no se ha generado recibo</DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'grid', gap: 12 }}>
            <div><b># Trámite:</b> {missingRow?.numeroTramite ?? '—'}</div>
            <TextField
              label="Motivo / Justificación" size="small" multiline minRows={3}
              value={justifyText} onChange={(e) => setJustifyText(e.target.value)}
              placeholder="Ejemplo: Falta documentación, pago en validación, etc."
            />
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setJustifyOpen(false)}>Cancelar</Button>
          <Button
            variant="contained"
            onClick={async () => {
              if (bloqueadoPorSoloLectura()) return;
              try {
                await axios.post(`${API}/protocolito/${missingRow._id}/justificante`, { motivo: justifyText });
                setJustifyOpen(false);
                setMsg({ type: 'ok', text: 'Justificante guardado y estatus actualizado a JUSTIFICADO.' });
                setJustifyText('');
                setMissingOpen(false);
                await fetchData();
              } catch (e) {
                setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo guardar el justificante' });
              }
            }}
            disabled={!justifyText?.trim() || soloLectura}
          >
            Guardar justificante
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={justifyViewOpen} onClose={() => setJustifyViewOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Justificante del trámite</DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'grid', gap: 12 }}>
            <div><b># Trámite:</b> {justifyViewRow?.numeroTramite ?? '—'}</div>
            <div><b>Cliente:</b> {justifyViewRow?.cliente ?? '—'}</div>
            <TextField
              label="Motivo / Justificación" size="small" multiline minRows={3}
              value={justifyViewRow?.justificante_text || '—'} InputProps={{ readOnly: true }}
            />
            <div style={{ fontSize: 12, color: '#666' }}>
              <b>Capturado por:</b> {justifyViewRow?.justificante_by || '—'} ·{' '}
              <b>Fecha:</b>{' '}
              {justifyViewRow?.justificante_at
                ? new Date(justifyViewRow.justificante_at).toLocaleString('es-MX')
                : '—'}
            </div>
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setJustifyViewOpen(false)}>Cerrar</Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
