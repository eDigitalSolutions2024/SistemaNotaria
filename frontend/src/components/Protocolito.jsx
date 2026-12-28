// src/components/Protocolito.jsx
import React, { useEffect, useRef, useState } from 'react';
import { Flotante } from './ui/flotantes';
import axios from 'axios';
import { io } from 'socket.io-client';
import { DataGrid } from '@mui/x-data-grid';
import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  Button, Menu, MenuItem
} from '@mui/material';

import { useAuth } from '../auth/AuthContext';
import { renderAsync as renderDocxAsync } from 'docx-preview';
import { resaltarHallazgos, irAHallazgo } from '../utils/resaltarHallazgos';
import CustodiaControl from './custodia/CustodiaControl';

import '../css/styles.css';
import '../css/Protocolito.css';
import '../css/Escrituras.css';
import Boton from './ui/Boton';
import Buscador from './ui/Buscador';
import CalendarioForm from './ui/CalendarioForm';
import CampoTexto from './ui/CampoTexto';
import Selector from './ui/Selector';
import Ventana, { Datos } from './ui/Ventana';
import Presencia, { DialogoSuave } from './ui/Presencia';
import useAltoDisponible from './ui/useAltoDisponible';
import AvisoRiesgoCliente from './AvisoRiesgoCliente';
import { confirmar } from './ui/dialogos';
import AvisoVolumen from './ui/AvisoVolumen';
import DescriptionIcon from '@mui/icons-material/Description';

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

  // Renglón abierto en el panel de la derecha, ventana de alertas y alto de la tabla
  const [elegida, setElegida] = useState(null);
  const [alertasOpen, setAlertasOpen] = useState(false);
  const [refTabla, altoTabla] = useAltoDisponible(16, 360);
  // los renglones de la página se reparten el alto de la tabla: sin huecos ni barras
  const [porPagina, setPorPagina] = useState(10);
  const altoFila = Math.max(41, Math.min(66, Math.floor(((altoTabla || 0) - 96) / porPagina)));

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
  const [, setUmbralesAlerta] = useState([100, 50, 10]);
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
    if (!await confirmar('¿Eliminar este registro?')) return;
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


  const custodiaEnLinea = window.innerWidth >= 1700 && !elegida;

  // columnas tabla principal
  const baseColumns = [
    { field: 'numeroTramite', headerName: 'Trámite', width: 100, minWidth: 90, type: 'number', align: 'left', headerAlign: 'left' },
    {
      field: 'tipoTramite',
      headerName: 'Tipo de trámite',
      flex: 1, minWidth: 140,
      valueGetter: (p, row) => {
        const r = p?.row ?? row ?? {};
        return r.tipoTramite || r.motivo || r.servicio || r.accion || '—';
      }
    },
    { field: 'cliente', headerName: 'Cliente', flex: 1.3, minWidth: 170 },
    {
      field: 'fecha',
      headerName: 'Fecha',
      width: 100, minWidth: 90,
      renderCell: (params) => onlyDate(params?.row?.createdAt ?? params?.row?.fecha),
      sortComparator: (_v1, _v2, cellParams1, cellParams2) => {
        const ra = cellParams1?.row?.fecha;
        const rb = cellParams2?.row?.fecha;
        const ta = Date.parse(ra);
        const tb = Date.parse(rb);
        return (Number.isNaN(ta) ? 0 : ta) - (Number.isNaN(tb) ? 0 : tb);
      },
    },
    { field: 'abogado', headerName: 'Abogado', flex: 1, minWidth: 150 },
     { field: 'volumen', headerName: 'Vol.', width: 70, minWidth: 60, type: 'number', align: 'left', headerAlign: 'left' },
    {
      field: 'custodia',
      headerName: 'Custodia',
      width: custodiaEnLinea ? 356 : 205,
      minWidth: custodiaEnLinea ? 352 : 200,
      sortable: false,
      filterable: false,
      renderCell: (p) => {
        const row = p?.row ?? {};
        return (
          <CustodiaControl
            compact={custodiaEnLinea}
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
              key={r._id}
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
    { field: 'nombre', headerName: 'Cliente', flex: 1.3, minWidth: 240 },
    {
      field: 'abogado',
      headerName: 'Abogado',
      flex: 1,
      minWidth: 220,
      valueGetter: (p, row) => pickRowFromVG(p, row)?.abogado || '—'
    },
    {
      field: 'motivo',
      headerName: 'Motivo / Servicio',
      width: 170,
      valueGetter: (p, row) => {
        const r = pickRowFromVG(p, row);
        return r?.motivo || r?.servicio || r?.accion || r?.tipoTramite || '—';
      }
    },
    {
      field: 'hora_llegada',
      headerName: 'Llegada',
      width: 175,
      valueGetter: (p, row) => {
        const v = pickRowFromVG(p, row)?.hora_llegada;
        return v ? new Date(v).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : '—';
      }
    },
    {
      field: 'pick',
      headerName: '',
      width: 90,
      sortable: false,
      renderCell: (p) => (
        <Boton onClick={() => selectClienteFromPicker(p.row)}>Usar</Boton>
      )
    }
  ];

  // En la tabla solo lo esencial; lo demás se ve en el panel del renglón elegido
  const EN_TABLA = ['numeroTramite', 'tipoTramite', 'cliente', 'fecha', 'abogado', 'volumen', 'custodia'];
  const columnasVisibles = Object.fromEntries(columns.map((c) => [c.field, EN_TABLA.includes(c.field)]));

  const filaElegida = elegida == null ? null : rows.find((r) => String(getRowKey(r)) === elegida);
  const columna = (campo) => columns.find((c) => c.field === campo);
  const celda = (campo) => columna(campo)?.renderCell({ row: filaElegida, id: getRowKey(filaElegida) });

  const avisoEnVentana = msg && msg.type !== 'ok' && (
    <div className={`esc-aviso ${msg.type === 'warn' ? 'ojo' : ''}`} role="alert" onClick={() => setMsg(null)}>{msg.text}</div>
  );

  // Cada aviso es un renglón; por debajo se sigue guardando la misma lista separada por comas
  const filasAlerta = umbralesEdit.split(',').map((v) => v.trim());
  const cambiarFilas = (filas) => setUmbralesEdit(filas.join(', '));
  const cuandoAvisa = (u) => {
    if (!volInfo || !u) return '';
    if (volInfo.faltan > u) return `en ${volInfo.faltan - u} trámite${volInfo.faltan - u === 1 ? '' : 's'}`;
    return volInfo.faltan === u ? 'avisa ahora' : 'ya avisó';
  };

  return (
    <div className="protocolito-container" style={{ padding: 16 }}>
      <div className="protocolito-title-wrap">
        <span className="protocolito-title-line" />
        <h2 className="protocolito-title">Protocolito</h2>
        <span className="protocolito-title-line right" />
      </div>

      <AvisoVolumen
        encabezado="Protocolito" Icono={DescriptionIcon}
        volumen={volInfo ? volInfo.volumenActual : undefined}
        faltan={volInfo?.faltan}
        unidad="trámite"
        avance={volInfo ? 100 - (volInfo.faltan / 1184) * 100 : undefined} // 1184 trámites por volumen, igual que el servidor
        titulo={volInfo ? `El volumen ${volInfo.volumenActual + 1} empieza en el trámite #${volInfo.inicioSiguienteVolumen}` : ''}
      >
        {esAdmin && (
          <div className="esc-tira-estado">
            <Boton tipo="borde" onClick={() => setAlertasOpen(true)}>Alertas de volumen</Boton>
            <span className={`esc-punto ${protocolitoHabilitado ? '' : 'apagado'}`} />
            <span>Módulo <strong>{protocolitoHabilitado ? 'habilitado' : 'deshabilitado'}</strong></span>
            <Boton tipo={protocolitoHabilitado ? 'peligro' : 'exito'} onClick={toggleCandado} ocupado={togglingCandado}>
              {protocolitoHabilitado ? 'Deshabilitar' : 'Habilitar'}
            </Boton>
          </div>
        )}
      </AvisoVolumen>

      {soloLectura && (
        <div className="protocolito-candado-banner">
          <span className="protocolito-candado-icono">🔒</span>
          <span>
            Protocolito está <strong>deshabilitado</strong> por administración — modo solo lectura. Nadie puede
            tomar, editar ni entregar trámites hasta que un administrador lo vuelva a habilitar.
          </span>
        </div>
      )}

      {/* Barra de acciones */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        <Buscador value={q} onChange={setQ} placeholder="Ej. 14119, Gael, poder, Wilber" sx={{ flex: 1, minWidth: 240, maxWidth: 520 }} />
        {canTakeProtocolito && (
          <Boton tipo="primario" grande onClick={startAdd} disabled={!!(adding || editingId || soloLectura)}>
            + Agregar trámite
          </Boton>
        )}

        {/* Importar Excel */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          style={{ display: 'none' }}
          onChange={handleSelectFile}
        />
        <Boton tipo="exito" grande onClick={() => fileInputRef.current?.click()} disabled={importing || soloLectura}>
          {importing ? 'Importando…' : 'Importar Excel'}
        </Boton>

        {canExport && (
          <Boton tipo="borde" grande onClick={() => setExportOpen(true)}>Exportar protocolito</Boton>
        )}
        <Boton tipo="borde" grande onClick={fetchData}>Actualizar</Boton>
      </div>

      {/* Mensajes */}
      <Flotante mensaje={msg?.type === 'ok' ? msg.text : ''} disparo={msg} />
      {avisoEnVentana}

      {/* Ventana de alta */}
      <DialogoSuave
        abierta={!!adding}
        maxWidth="md" fullWidth aria-label="Nuevo trámite"
        onClose={(_e, motivo) => { if (motivo !== 'backdropClick') onCancel('new'); }}
      >
        {() => (
        <div className="esc-form esc-en-ventana">
          {avisoEnVentana}
          <div className="esc-form-titulo">Nuevo trámite</div>

          <AvisoRiesgoCliente clienteId={selectedCliente?._id || selectedCliente?.id} nombre={newRow.cliente} />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginBottom: 12 }}>
            <Boton tipo={selectedCliente ? 'borde' : 'primario'} grande onClick={() => openPickerFor('new')}>
              {selectedCliente ? 'Cambiar cliente' : 'Seleccionar cliente'}
            </Boton>
            {incluye(newRow.tipoTramite, 'poder') && (
              <Selector
                label="Tipo de poder"
                value={newSubtipo}
                textoVacio="Sin especificar"
                opciones={SUBTIPOS_BY_TIPO.poder.map((v) => ({ valor: v, texto: v }))}
                onChange={(v) => {
                  setNewSubtipo(v);
                  setNewRow((prev) => {
                    const base = stripSubtipo(prev.tipoTramite || 'Poder');
                    return { ...prev, tipoTramite: v ? `${base} ${v}` : base };
                  });
                }}
              />
            )}
          </div>

          <Datos filas={[
            ['Cliente', newRow.cliente],
            ['Tipo de trámite', newRow.tipoTramite],
            ['Fecha', newRow.fecha],
            ['Abogado responsable', newRow.abogado],
          ]} />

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

          <div className="esc-form-pie" style={{ marginTop: 16 }}>
            <Boton tipo="borde" grande onClick={() => onCancel('new')}>Cancelar</Boton>
            <Boton tipo="primario" grande onClick={onSaveNew} disabled={!selectedCliente} ocupado={savingNew}>
              {savingNew ? 'Guardando…' : 'Guardar'}
            </Boton>
          </div>
        </div>
        )}
      </DialogoSuave>

      {/* Ventana de edición */}
      <DialogoSuave
        abierta={!!editingId}
        maxWidth="md" fullWidth aria-label="Editar trámite"
        onClose={(_e, motivo) => { if (motivo !== 'backdropClick') onCancel(editingId); }}
      >
        {() => (
        <div className="esc-form esc-form-editar esc-en-ventana">
          {avisoEnVentana}
          <div className="esc-form-titulo">Editar trámite #{drafts[editingId]?.numeroTramite ?? ''}</div>

          <label className="esc-campo"><span>Núm. de trámite</span>
            <input type="number" value={drafts[editingId]?.numeroTramite ?? ''} onChange={e => onChangeDraft(editingId, 'numeroTramite', e.target.value)} />
          </label>
          <label className="esc-campo doble"><span>Tipo de trámite</span>
            <input type="text" value={drafts[editingId]?.tipoTramite ?? ''} onChange={e => onChangeDraft(editingId, 'tipoTramite', e.target.value)} />
          </label>
          {incluye(drafts[editingId]?.tipoTramite || '', 'poder') ? (
            <div className="esc-campo"><span>Tipo de poder</span>
              <Selector
                value={getSubtipoFromTipo(drafts[editingId]?.tipoTramite || '')}
                textoVacio="Sin especificar"
                opciones={SUBTIPOS_BY_TIPO.poder.map((v) => ({ valor: v, texto: v }))}
                sx={{ minWidth: 0, width: '100%' }}
                onChange={(v) => {
                  setDrafts((prev) => {
                    const cur = prev[editingId] || {};
                    const base = stripSubtipo(cur.tipoTramite || 'Poder');
                    return { ...prev, [editingId]: { ...cur, tipoTramite: v ? `${base} ${v}` : base } };
                  });
                }}
              />
            </div>
          ) : <span />}

          <div className="esc-campo doble" style={{ gridColumn: 'span 3' }}><span>Cliente</span>
            <div className="esc-cliente">
              <input type="text" value={drafts[editingId]?.cliente ?? ''} onChange={e => onChangeDraft(editingId, 'cliente', e.target.value)} />
              <Boton onClick={() => openPickerFor(editingId)}>Cambiar cliente</Boton>
            </div>
          </div>
          <CalendarioForm label="Fecha" value={drafts[editingId]?.fecha ?? ''} onChange={(v) => onChangeDraft(editingId, 'fecha', v)} />

          <label className="esc-campo doble"><span>Abogado responsable</span>
            <input type="text" value={drafts[editingId]?.abogado ?? ''} onChange={e => onChangeDraft(editingId, 'abogado', e.target.value)} />
          </label>

          {isAdmin && (
            <label className="esc-campo" style={{ gridColumn: '1 / -1' }}><span>Observaciones (solo admin)</span>
              <textarea rows={3} value={drafts[editingId]?.observaciones ?? ''} onChange={e => onChangeDraft(editingId, 'observaciones', e.target.value)} />
            </label>
          )}

          <div className="esc-form-pie">
            <Boton tipo="borde" grande onClick={() => onCancel(editingId)}>Cancelar</Boton>
            <Boton tipo="primario" grande onClick={() => onSaveEdit(editingId)}>Guardar</Boton>
          </div>
        </div>
        )}
      </DialogoSuave>

      {/* Tabla principal y detalle del renglón */}
      <div ref={refTabla} className="esc-zona" style={{ height: altoTabla, '--fila': `${altoFila}px` }}>
        <div className="esc-zona-tabla">
        <DataGrid
          rows={visibleRows}
          getRowId={(row) =>
            row?._id ?? row?.id ?? row?.numeroTramite ?? `${row?.cliente}-${row?.fecha}`
          }
          columns={columns}
          columnVisibilityModel={columnasVisibles}
          loading={loading}
          columnHeaderHeight={38}
          onPaginationModelChange={(m) => setPorPagina(m.pageSize)}
          getRowHeight={() => 'auto'}
          density="standard"
          pageSizeOptions={[10, 15]}
          initialState={{
            pagination: { paginationModel: { pageSize: 10, page: 0 } },
            sorting: { sortModel: [{ field: 'fecha', sort: 'desc' }] }
          }}
          disableRowSelectionOnClick
          onRowClick={(params, event) => {
            // los botones del renglón hacen lo suyo; el segundo clic de un doble clic no cuenta
            if (event.target.closest('button') || event.detail > 1) return;
            const clave = String(getRowKey(params.row));
            setElegida((actual) => (actual === clave ? null : clave));
          }}
          getRowClassName={(params) => (String(getRowKey(params.row)) === elegida ? 'row-elegida' : '')}
          sx={{
            border: '1px solid #eee',
            '& .MuiDataGrid-columnHeaders': { backgroundColor: '#f5f5f5' },
            '& .MuiDataGrid-cell': { py: 0.75, minHeight: 52, display: 'flex', alignItems: 'center' },
            '& .MuiDataGrid-row': { maxHeight: 'unset' },
            '& .MuiDataGrid-cell:focus, & .MuiDataGrid-cell:focus-within, & .MuiDataGrid-columnHeader:focus, & .MuiDataGrid-columnHeader:focus-within': { outline: 'none' },
            '& .MuiDataGrid-cellContent': { overflow: 'visible', whiteSpace: 'normal' }
          }}
        />
        </div>

        <Presencia abierta={!!filaElegida}>{() => (
          <aside className="esc-panel">
            <div className="esc-panel-cab">
              <div>
                <strong>Trámite #{filaElegida.numeroTramite ?? '—'}</strong>
                <em>{columna('tipoTramite').valueGetter(undefined, filaElegida)}</em>
              </div>
              <button type="button" className="esc-panel-cerrar" onClick={() => setElegida(null)} aria-label="Cerrar detalle">×</button>
            </div>

            <p className="esc-panel-cliente">{filaElegida.cliente || '—'}</p>

            <h4>Acciones</h4>
            <div className="esc-panel-acciones">
              {celda('plantillas')}
              {columna('acciones') && celda('acciones')}
            </div>

            {columna('observaciones') && (<><h4>Observaciones</h4>{celda('observaciones')}</>)}
          </aside>
        )}</Presencia>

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

      {/* Alertas de cambio de volumen (admin) */}
      <Ventana
        abierta={alertasOpen} onCerrar={() => setAlertasOpen(false)} ancho="xs"
        titulo="Alertas de cambio de volumen"
        subtitulo={volInfo ? `Volumen ${volInfo.volumenActual} · faltan ${volInfo.faltan} trámites para el siguiente` : 'Cargando estado…'}
        acciones={<Boton tipo="primario" onClick={guardarUmbrales} ocupado={guardandoUmbrales}>{guardandoUmbrales ? 'Guardando…' : 'Guardar cambios'}</Boton>}
      >
        {avisoEnVentana}
        <div className="alv-titulo">Avisar cuando falten</div>
        {filasAlerta.map((valor, i) => (
          <div className="alv-fila" key={i}>
            <input
              type="text" inputMode="numeric" value={valor} aria-label={`Aviso ${i + 1}: trámites que faltan`}
              onChange={(e) => cambiarFilas(filasAlerta.map((v, j) => (j === i ? e.target.value.replace(/\D/g, '') : v)))}
            />
            <span className="alv-unidad">trámites</span>
            <span className="alv-estado">{cuandoAvisa(Number(valor))}</span>
            <button
              type="button" className="alv-quitar" aria-label="Quitar este aviso" title="Quitar este aviso"
              disabled={filasAlerta.length === 1}
              onClick={() => cambiarFilas(filasAlerta.filter((_, j) => j !== i))}
            >×</button>
          </div>
        ))}
        <Boton tipo="borde" onClick={() => cambiarFilas([...filasAlerta, ''])} disabled={filasAlerta.includes('')}>+ Agregar aviso</Boton>
        <p className="alv-fijo">Además, siempre avisa al llegar a 0, cuando cambia el volumen.</p>
      </Ventana>

      {/* Selector de clientes */}
      <Ventana
        abierta={pickerOpen} onCerrar={() => setPickerOpen(false)} ancho="lg"
        titulo="Seleccionar cliente" subtitulo={pickerTarget === 'new'
          ? 'Clic en un renglón para elegirlo. Solo clientes con estatus Iniciar o Finalizar trámite.'
          : 'Clic en un renglón para elegirlo. También se toman su motivo y su abogado.'}
      >
        <Buscador value={pickerQ} onChange={onChangePickerQ} placeholder="Buscar por nombre, abogado o motivo" sx={{ mb: 1.5 }} />
        <DataGrid
          rows={pickerRows}
          getRowId={(r) =>
            r?._id ?? r?.id ?? r?.ID ?? r?.folio ?? `${r?.nombre}-${r?.hora_llegada}`
          }
          columns={pickerCols.filter((c) => !['id', 'pick'].includes(c.field))}
          loading={pickerLoading}
          autoHeight
          density="compact"
          pageSizeOptions={[10, 15]}
          initialState={{ pagination: { paginationModel: { pageSize: 10, page: 0 } } }}
          disableRowSelectionOnClick
          onRowClick={(params) => selectClienteFromPicker(params.row)}
          sx={{ '& .MuiDataGrid-row': { cursor: 'pointer' }, '& .MuiDataGrid-cell:focus, & .MuiDataGrid-cell:focus-within': { outline: 'none' } }}
        />
      </Ventana>

      {/* Exportar */}
      <Ventana
        abierta={exportOpen} onCerrar={() => setExportOpen(false)} titulo="Exportar protocolito"
        acciones={<>
          <Boton tipo="primario" onClick={() => handleExport('excel')}>Exportar Excel</Boton>
          <Boton onClick={() => handleExport('pdf')}>Exportar PDF</Boton>
        </>}
      >
        <div className="esc-ventana-campos">
          <div className="esc-ventana-dos">
            <CalendarioForm label="Desde" value={filtroFrom} onChange={setFiltroFrom} />
            <CalendarioForm label="Hasta" value={filtroTo} onChange={setFiltroTo} />
          </div>
          <CampoTexto label="Cliente (contiene)" placeholder="Ej. Juan Pérez" value={filtroCliente} onChange={setFiltroCliente} />
          <Selector
            label="Abogado" value={filtroAbogado} onChange={setFiltroAbogado}
            textoVacio={abogadosLoading ? 'Cargando…' : 'Todos'}
            opciones={abogadosOpts.map((n) => ({ valor: n, texto: n }))}
          />
        </div>
      </Ventana>

      {/* Entregar */}
      <Ventana
        abierta={deliverOpen} onCerrar={closeDeliver} titulo="Entregar trámite" tono="verde"
        acciones={<Boton tipo="primario" onClick={confirmDeliver} ocupado={deliverLoading}>{deliverLoading ? 'Entregando…' : 'Entregar'}</Boton>}
      >
        {avisoEnVentana}
        <div className="esc-ventana-campos">
          <Datos filas={[['Cliente', deliverRow?.cliente || '—'], ['Número de trámite', deliverRow?.numeroTramite ?? '—']]} />
          <CampoTexto label="Teléfono" value={deliverPhone} onChange={setDeliverPhone} helperText="Para contactar al cliente al momento de entrega" />
          <CampoTexto label="Notas" renglones={2} value={deliverNotes} onChange={setDeliverNotes} />
        </div>
      </Ventana>

      {/* Cuando no hay recibo */}
      <Ventana abierta={missingOpen} onCerrar={closeMissing} titulo="Este trámite no tiene recibo">
        <div className="esc-ventana-campos">
          <Datos filas={[['Trámite', missingRow?.numeroTramite ?? '—'], ['Cliente', missingRow?.cliente ?? '—']]} />
          <Boton tipo="primario" grande fullWidth onClick={() => { closeMissing(); goToGenerarRecibo(missingRow); }}>
            Generar recibo
          </Boton>
          <Boton grande fullWidth onClick={() => {
            setAttachQ('');
            setAttachRows([]);
            setAttachSelectedId(null);
            setAttachOpen(true);
            searchReceipts('');
          }}>
            Adjuntar recibo existente
          </Boton>
          {canJustifyRecibos && (
            <Boton tipo="borde" grande fullWidth onClick={() => setJustifyOpen(true)}>Capturar justificante (sin recibo)</Boton>
          )}
        </div>
      </Ventana>

      <Ventana
        abierta={attachOpen} onCerrar={() => setAttachOpen(false)} ancho="md"
        titulo="Adjuntar recibo existente"
        subtitulo={`Trámite #${missingRow?.numeroTramite ?? '—'} · ${missingRow?.cliente ?? '—'}`}
        acciones={<Boton tipo="primario" onClick={linkReceipt} disabled={!attachSelectedId}>Vincular a este trámite</Boton>}
      >
        {avisoEnVentana}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
          <Buscador
            value={attachQ} onChange={setAttachQ} placeholder="Buscar por folio, cliente o fecha (AAAA-MM-DD)" sx={{ flex: 1 }}
            onKeyDown={(e) => e.key === 'Enter' && searchReceipts(attachQ)}
          />
          <Boton tipo="borde" grande onClick={() => searchReceipts(attachQ)} ocupado={attachLoading}>
            {attachLoading ? 'Buscando…' : 'Buscar'}
          </Boton>
        </div>
        <DataGrid
          rows={attachRows}
          getRowId={(r) => r.id || r._id}
          columns={[
            { field: 'folio', headerName: 'Folio', width: 120 },
            { field: 'cliente', headerName: 'Cliente', flex: 1, minWidth: 200 },
            {
              field: 'fecha', headerName: 'Fecha', width: 120,
              valueGetter: (_v, row) => (row?.fecha ? new Date(row.fecha).toLocaleDateString('es-MX') : '—')
            },
            {
              field: 'total', headerName: 'Total', width: 120,
              valueGetter: (_v, row) => (row?.total != null) ? Number(row.total).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' }) : '—'
            },
            {
              field: 'controles', headerName: 'Vinculados', width: 110,
              valueGetter: (_v, row) => Array.isArray(row?.controls) ? row.controls.length : 0
            }
          ]}
          autoHeight loading={attachLoading} density="compact"
          pageSizeOptions={[10, 15]}
          initialState={{ pagination: { paginationModel: { pageSize: 10, page: 0 } } }}
          disableRowSelectionOnClick
          onRowClick={(params) => setAttachSelectedId(params.id)}
          getRowClassName={(params) => (params.id === attachSelectedId ? 'row-elegida' : '')}
          sx={{ '& .MuiDataGrid-row': { cursor: 'pointer' }, '& .row-elegida': { background: '#dbeafe' }, '& .MuiDataGrid-cell:focus, & .MuiDataGrid-cell:focus-within': { outline: 'none' } }}
        />
      </Ventana>

      <Ventana
        abierta={justifyOpen} onCerrar={() => setJustifyOpen(false)}
        titulo="Justificante: no se ha generado recibo" subtitulo={`Trámite #${missingRow?.numeroTramite ?? '—'}`}
        acciones={<Boton
          tipo="primario"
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
        </Boton>}
      >
        {avisoEnVentana}
        <CampoTexto label="Motivo / Justificación" renglones={3} value={justifyText} onChange={setJustifyText} placeholder="Ejemplo: Falta documentación, pago en validación, etc." />
      </Ventana>

      <Ventana abierta={justifyViewOpen} onCerrar={() => setJustifyViewOpen(false)} titulo="Justificante del trámite">
        <Datos filas={[
          ['Trámite', justifyViewRow?.numeroTramite ?? '—'],
          ['Cliente', justifyViewRow?.cliente ?? '—'],
          ['Motivo / Justificación', justifyViewRow?.justificante_text || '—'],
          ['Capturado por', justifyViewRow?.justificante_by || '—'],
          ['Fecha', justifyViewRow?.justificante_at ? new Date(justifyViewRow.justificante_at).toLocaleString('es-MX') : '—'],
        ]} />
      </Ventana>
    </div>
  );
}
