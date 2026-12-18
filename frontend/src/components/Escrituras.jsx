// src/components/Escrituras.jsx
import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import { DataGrid } from '@mui/x-data-grid';
import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  Button, TextField, Menu, MenuItem, Chip
} from '@mui/material';

import { useAuth } from '../auth/AuthContext';
import { renderAsync as renderDocxAsync } from 'docx-preview';
import { resaltarHallazgos, irAHallazgo } from '../utils/resaltarHallazgos';
import '../css/styles.css';
import '../css/Escrituras.css';
import AvisoRiesgoCliente from './AvisoRiesgoCliente';
import EscrituraEstatus from './EscriturasEstatus';
import ExpedientePLD from './pld/ExpedientePLD';
import { listarAvisos } from './pld/pldApi';
import { estadoMeta, puedeAccederPLD } from './pld/pldHelpers';
import CustodiaControl from './custodia/CustodiaControl';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010';
// Socket.io toma la parte de la URL después del host como namespace, no como
// ruta HTTP: si conectáramos con "API" tal cual (trae "/api"), el cliente
// caería en el namespace "/api" y nunca vería lo que el backend emite sobre
// el namespace por defecto ("/"). Por eso aquí se usa solo el origen.
const SOCKET_ORIGIN = API.replace(/\/api\/?$/, '');

// ----- utils -----
const emptyRow = {
  _id: null,
  numeroControl: '',
  tipoTramite: '',
  cliente: '',
  clienteNumero: '',
  fecha: '',
  abogado: '',
  // nuevos campos monetarios
  totalImpuestos: null,
  valorAvaluo: null,
  totalGastosExtra: null,
  totalHonorarios: null,
  presupuestoId: null,

  // --- ESTATUS / CHECKLIST ---
  documentos: {},
  anticipos: { anticipo1: '', anticipo2: '', anticipo3: '' },
  comentariosEstatus: '',
};

const same = (a, b) => String(a ?? '') === String(b ?? '');
const fmtRange = (d, h) => (d && h ? `${d} a ${h}` : '—');

// formato dinero simple
const fmtMoney = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2) : '0.00';
};


// --- Helpers para totales de presupuesto ---
const PRES_IMPUESTOS_KEYS = [
  'isr', 'isrAdquisicion',
  'traslacionDominio', 'traslacionDominio2', 'traslacionDominioRecargos',
  'ivaLocalComerc', 'actosJuridicos',
  'impuestoCedular', 'impuestoPredial',
];

const PRES_GASTOS_KEYS = [
  'registroPublico', 'registroPubVtaHip', 'registroPubPoderes',
  'registroPubOtros', 'registroPublicoRecargos',
  'solicPermiso', 'avisoPermiso', 'costoAvaluo', 'gastosGestiones',
  'tramiteForaneo', 'otrosConceptos',
  'certificados1', 'certificados2', 'certificados3',
];

const sumKeys = (obj, keys) =>
  keys.reduce((acc, k) => acc + (Number(obj?.[k]) || 0), 0);

const numSafe = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};



function formatDateInput(raw) {
  if (!raw) return '';

  // Si viene como string con formato "YYYY-MM-DD" o "YYYY-MM-DDTHH:mm:ss",
  // tomamos SOLO la parte de fecha sin crear un Date (evitamos el cambio por huso horario)
  if (typeof raw === 'string') {
    const m = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) {
      return m[1]; // "YYYY-MM-DD"
    }
  }

  // Para objetos Date (por ejemplo: new Date() para hoy) sí usamos la zona local del navegador
  const date = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(date.getTime())) return '';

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

// Solo para el texto del modal "Brincar volumen" — mismo incremento que
// incVolumenTag() del backend, únicamente para mostrarle al ADMIN a qué
// volumen va a saltar antes de confirmar (el cálculo real lo hace el server).
const incVolumenTagPreview = (vol) => {
  const s = String(vol ?? '').trim();
  if (!s) return '—';
  const m = s.match(/^(.*?)(\d+)\s*$/);
  if (m) return `${m[1]}${Number(m[2]) + 1}`;
  if (/^\d+$/.test(s)) return String(Number(s) + 1);
  return '—';
};

// Muestra en el picker tanto "Iniciar trámite" como "Finalizar trámite"
const isEligible = (c) => {
  const a = norm(c?.accion);
  const s = norm(c?.servicio);
  const m = norm(c?.motivo);

  // ⛔ excluir cualquier registro que sea presupuesto
  const esPresupuesto =
    a.includes('presupuesto') || s.includes('presupuesto') || m.includes('presupuesto');

  if (esPresupuesto) return false;

  // ✅ permitir iniciar / finalizar
  return a.includes('iniciar') || a.includes('finalizar');
};


// ====== TESTAMENTO: helpers HH:mm ======
const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const isHHMM = (s) => HHMM_RE.test(String(s || '').trim());

async function checkHorarioTestamento({ apiBase, fecha, inicio, fin, excludeId }) {
  // Compat: backend actual acepta "hora", así que consultamos con la hora de inicio.
  const params = { fecha };
  if (inicio) params.hora = inicio;
  if (excludeId) params.excludeId = excludeId;
  const { data } = await axios.get(`${apiBase}/escrituras/testamento/check`, { params });
  return Boolean(data?.available);
}

const isTestamentoTipo = (tipo) => /testamento/i.test(String(tipo || ''));

const TRAMITES_CON_MONTOS_PATTERNS = [
  /\besc\b/,
  /\bescr\b/,
  /\bescrit\b/,
  /\bescritura\b/,
  /\besscritura\b/,
  /\bcompra\s*venta\b/,
  /\bcompraventa\b/,
  /\bcompra\b/,
  /\bventa\b/,
  /\bcv\b/,
  /\bc\s+v\b/,
  /\bproto\b/,
  /\bprotocolizacion\b/,
  /\bdon\b/,
  /\bdonacion\b/,
  /\badj\b/,
  /\badjudicacion\b/,
];

// 💰 Solo estos tipos de trámite llevan montos (impuestos, avalúo, etc.)
const isTramiteConMontos = (tipo) => {
  // Las sociedades nunca llevan presupuesto/montos. Se quita el sufijo del
  // tipo de sociedad ("SA DE CV", "SRL DE CV") porque su "CV" chocaba con el
  // patrón /\bcv\b/ de compraventa.
  const t = norm(esSociedad(tipo) ? stripTipoSociedad(tipo) : tipo)
    .replace(/[./-]+/g, ' ')   // C/V, COMPRA-VENTA, etc.
    .replace(/\s+/g, ' ')
    .trim();

  if (!t) return false;

  // Nunca aplicar montos a testamentos
  if (isTestamentoTipo(t)) return false;

  return TRAMITES_CON_MONTOS_PATTERNS.some((rx) => rx.test(t));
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





// ✅ Confirmación de folios antes de guardar
function folioCount(desde, hasta) {
  const d = Number(desde), h = Number(hasta);
  if (!Number.isFinite(d) || !Number.isFinite(h)) return 0;
  if (d <= 0 || h <= 0) return 0;
  return Math.max(0, h - d + 1);
}

function confirmFoliosBeforeSave({ volumen, desde, hasta, tipo, control }) {
  const v = String(volumen ?? '').trim();
  const d = Number(desde), h = Number(hasta);

  // Si no capturaron folios, no preguntamos
  const hasAny = v || String(desde ?? '').trim() || String(hasta ?? '').trim();
  if (!hasAny) return true;

  // Si están incompletos/invalidos, deja que tus validaciones lo manejen
  if (!v || !Number.isFinite(d) || !Number.isFinite(h) || d <= 0 || h <= 0) return true;

  const qty = folioCount(d, h);

  const msg =
    `⚠️ Confirmación de folios\n\n` +
    `${control ? `# Control: ${control}\n` : ''}` +
    `${tipo ? `Trámite: ${tipo}\n` : ''}` +
    `Volumen: ${v}\n` +
    `Folios: ${d} a ${h}\n` +
    `Cantidad: ${qty} folio(s)\n\n` +
    `¿Confirmas que este rango es correcto?`;

  return window.confirm(msg);
}

// ---------- Volumen y folios (helpers alineados a tus rutas) ----------
// Límite máximo de folios por libro/volumen
const MAX_FOLIO_POR_LIBRO = 300;

// ⚠️ REGLA REAL DE USO DE FOLIOS (no se usa 1,2 ni 299,300)
const FIRST_USABLE_FOLIO = 3;
const LAST_USABLE_FOLIO = 298; // 300 - 2 últimos reservados


// Incrementa etiquetas de volumen “Libro 3” -> “Libro 4” o “5” -> “6”
function incVolumenTag(vol) {
  const s = String(vol ?? '').trim();
  if (!s) return null;
  const m = s.match(/^(.*?)(\d+)\s*$/);
  if (m) return `${m[1]}${Number(m[2]) + 1}`;
  if (/^\d+$/.test(s)) return String(Number(s) + 1);
  return null;
}

// Volumen vigente: toma el último con volumen y consulta /escrituras/folio/next
async function fetchVolumenActual(apiBase) {
  const { data: items } = await axios.get(`${apiBase}/escrituras`);
  const arr = Array.isArray(items) ? items : [];
  const lastWithVol = arr.find(r =>
    r?.volumen != null || r?.libro != null || r?.numLibro != null || r?.numeroLibro != null
  );
  if (!lastWithVol) return null;

  const lastVol =
    lastWithVol.volumen ?? lastWithVol.libro ?? lastWithVol.numLibro ?? lastWithVol.numeroLibro;

  try {
    const { data } = await axios.get(`${apiBase}/escrituras/folio/next`, {
      params: { volumen: String(lastVol), len: 1 }
    });
    return data?.volumen ?? lastVol; // si el libro está lleno, backend devuelve el siguiente
  } catch {
    return lastVol;
  }
}

// Sugiere el siguiente folio disponible para un volumen
async function suggestNextFolioFor(apiBase, volumen, len = 1) {
  if (!volumen && volumen !== 0) return null;
  try {
    const { data } = await axios.get(`${apiBase}/escrituras/folio/next`, {
      params: { volumen: String(volumen).trim(), len }
    });
    return data?.siguienteDesde ?? null;
  } catch {
    return null;
  }
}

// Chequeo local de traslape (UI). El backend sigue siendo autoridad (409).
function foliosTraslapanLocal(rows, volumen, desde, hasta, excludeId = null) {
  const v = String(volumen ?? '').trim();
  const d = Number(desde), h = Number(hasta);
  if (!v || !Number.isFinite(d) || !Number.isFinite(h)) return null;

  const overlaps = (a1, a2, b1, b2) => a1 <= b2 && b1 <= a2;

  for (const r of rows || []) {
    if (excludeId && (r?._id === excludeId)) continue;
    const rv = r?.volumen ?? r?.libro ?? r?.numLibro ?? r?.numeroLibro;
    const rd = Number(r?.folioDesde ?? r?.folio_inicio ?? r?.folioStart ?? r?.folio);
    const rh = Number(r?.folioHasta ?? r?.folio_fin ?? r?.folioEnd ?? r?.folio);
    if (String(rv) === v && Number.isFinite(rd) && Number.isFinite(rh)) {
      if (overlaps(d, h, rd, rh)) return { conflict: true, with: r };
    }
  }
  return { conflict: false };
}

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

// --- Tipo de sociedad (se agrega al final del tipo de trámite "SOCIEDAD") ---
// Se usa después para el candado de monto mínimo de recibos de sociedades.
const TIPOS_SOCIEDAD = ['SA DE CV', 'SRL DE CV', 'SA', 'AC'];
const RX_TIPO_SOCIEDAD = /\s+(SA DE CV|SRL DE CV|SA|AC)$/i;
const getTipoSociedad = (tipo) => {
  const m = String(tipo || '').trim().match(RX_TIPO_SOCIEDAD);
  return m ? m[1].toUpperCase() : '';
};
const stripTipoSociedad = (tipo) => String(tipo || '').replace(RX_TIPO_SOCIEDAD, '').trim();
const esSociedad = (tipo) => norm(tipo).includes('sociedad');

function applyClienteToEscritura(cliente, prev) {
  const numero =
    cliente?.idCliente ?? cliente?.idClienteNumero ?? cliente?.numeroCliente ?? cliente?.id ?? null;
 const nombre = String(cliente?.nombre || '').trim();
  return {
    ...prev,
    // ✅ guardar NOMBRE en "cliente"
    cliente: nombre || prev.cliente,

    // ✅ guardar NUMERO aparte (opcional pero recomendado)
    clienteNumero: numero != null ? String(numero) : (prev.clienteNumero ?? ''),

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

// dd/mm/aa
const onlyDateDMY2 = (raw) => {
  if (!raw) return '—';

  // 1) Si es string con "YYYY-MM-DD" (con o sin hora), tomamos solo la parte de fecha
  if (typeof raw === 'string') {
    const m = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) {
      const [y, mo, da] = m[1].split('-');
      return `${da}/${mo}/${String(y).slice(-2)}`; // dd/mm/yy
    }
  }

  // 2) Si es Date (por ejemplo algo que tú mismo creaste con new Date())
  const d = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';

  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
};


// ---- Horario (testamento) helpers ----
const hhmmOrNull = (s) => (isHHMM(s) ? s : null);
const getHoraInicio = (r) =>
  hhmmOrNull(r?.horaLecturaInicio) ||
  hhmmOrNull(r?.horaLectura) ||     // compat legacy: único campo
  hhmmOrNull(r?.hora_inicio) ||
  hhmmOrNull(r?.horaInicio) || null;

const getHoraFin = (r) =>
  hhmmOrNull(r?.horaLecturaFin) ||
  hhmmOrNull(r?.hora_fin) ||
  hhmmOrNull(r?.horaFin) || null;

const formatHorarioCell = (row) => {
  const tipo = tipoFromRow(row);
  if (!isTestamentoTipo(tipo)) return '—';
  const i = getHoraInicio(row);
  const f = getHoraFin(row);
  if (i && f) return `${i} a ${f}`;
  if (i) return i;   // legacy: solo inicio
  return '—';
};

// ----- componente -----
function ReciboIndicator({ row, openReciboPdf, canModifyRecibos, openMissing, onViewJustify }) {
  const numero = row?.numeroControl;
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
        onClick={() => openReciboPdf(row)}
      >
        Recibo
      </button>
    );
  }

  if (estado === 'justificado') {
    return (
      <button
        type="button"
        onClick={() => onViewJustify(row)}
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
            background: '#f9fafb'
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
        onClick={() => openMissing(row)}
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
export default function Escrituras({ onOpenRecibo }) {
  const { user } = useAuth();
 

  // 🔹 Helpers de usuario
  const getUserName = (u) =>
    (u?.nombre || u?.name || u?.fullName || u?.username || '').trim();

  const getUserRoles = (u) => {
    const roles = [];
    if (Array.isArray(u?.roles)) roles.push(...u.roles);
    if (u?.role) roles.push(u.role);
    if (u?.rol) roles.push(u.rol);
    return roles.map((r) => String(r).toLocaleUpperCase('es-MX'));
  };

  const getUserId = (u) =>
    u?.id ?? u?._id ?? u?.ID ?? u?.userId ?? u?.numeroEmpleado ?? null;

  // 🔹 Datos del usuario actual
  const currentUserId = getUserId(user);
  const currentUserName = getUserName(user);
  const roles = getUserRoles(user);

  const isAdmin = roles.includes('ADMIN');
  // 🔒 Antes era un _id fijo (1008); ahora es un permiso gestionable desde
  // el Panel de administrador (Abogado.permisosEspeciales.escriturasVistaTotal).
  const isSpecialViewer = user?.permisosEspeciales?.escriturasVistaTotal === true;
  // Cancelar folios: solo ADMIN, o quien tenga el permiso especial
  // `cancelarFolios` (Panel de administrador).
  const canCancelFolios = isAdmin || user?.permisosEspeciales?.cancelarFolios === true;
  // Marcar folios no entregados: ADMIN o quien tenga el permiso especial
  // `marcarFoliosNoEntregados` (Panel de administrador).
  const canMarcarNoEntregados = isAdmin || user?.permisosEspeciales?.marcarFoliosNoEntregados === true;

  // 🔹 Permisos
  const canExport =
    isSpecialViewer ||
    roles.some((r) => ['ADMIN', 'PROTOCOLITO', 'RECEPCION'].includes(r));

  // Entregar es un derecho que viene del rol (ADMIN/RECEPCION), no del
  // candado "Ver todas las Escrituras" — ese candado solo amplía qué ve
  // alguien que de otro modo no vería todo (ej. un ABOGADO puntual); nunca
  // debe quitarle "Entregar" a quien ya lo tiene por su rol.
  const canDeliver = roles.some((r) => ['ADMIN', 'RECEPCION'].includes(r));

  const canSeeAll =
    isSpecialViewer ||
    roles.some((r) => ['ADMIN', 'RECEPCION'].includes(r));

      // 🔹 Quién puede ver el botón de Recibo
  const canSeeReciboBtn =
    isSpecialViewer ||
    roles.some((r) => ['ADMIN', 'RECEPCION', 'ABOGADO'].includes(r));

  // 🔹 Quién puede generar / adjuntar recibos
const canModifyRecibos =
  roles.some((r) => ['ADMIN', 'RECEPCION'].includes(r));

// 🔹 Quién puede justificar recibos (solo admin)
const canJustifyRecibos =
  roles.some((r) => ['ADMIN'].includes(r));

    const canTakeEscritura =
  !roles.some((r) => ['RECEPCION'].includes(r));

  // 🔹 Acceso al módulo PLD (MVP) — mismo mapeo de roles que Backend/pld/roles.js
  const canAccessPLD = puedeAccederPLD(roles);

  const [rows, setRows] = useState([]);

  // ID de la escritura con mayor numeroControl — la única donde se pueden editar folios
  const lastEscrituraId = React.useMemo(() => {
    if (!rows || rows.length === 0) return null;
    return rows.reduce(
      (best, r) => Number(r.numeroControl) > Number(best.numeroControl) ? r : best,
      rows[0]
    )?._id ?? null;
  }, [rows]);

  const [editingId, setEditingId] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [adding, setAdding] = useState(false);
  const [newRow, setNewRow] = useState(emptyRow);
  const [savingNew, setSavingNew] = useState(false);
  const savingNewRef = useRef(false);
  const [newSubtipo, setNewSubtipo] = useState('');
  const [selectedCliente, setSelectedCliente] = useState(null);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState(null);
  const fileInputRef = useRef(null);
  const [importing, setImporting] = useState(false);

  // Volumen (auto) y Folios (editables) para alta
  const [newVolumen, setNewVolumen] = useState('');
  const [newFolioDesde, setNewFolioDesde] = useState('');
  const [newFolioHasta, setNewFolioHasta] = useState('');

  const [volumenEditable, setVolumenEditable] = useState(false);
  // TESTAMENTO (alta)
  const [newHoraInicio, setNewHoraInicio] = useState('');
  const [newHoraFin, setNewHoraFin] = useState('');

  // PODER (alta): documento Word ya redactado + inspección IA — obligatorio
  // subirlo para trámites de Poder, el puntaje no bloquea.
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

// --- Modal Estatus (detalle) ---
const [estatusOpen, setEstatusOpen] = useState(false);
const [estatusRow, setEstatusRow] = useState(null);

// 🔹 PLD (MVP) — Dialog del expediente + mapa numeroControl -> aviso para la columna
const [pldOpen, setPldOpen] = useState(false);
const [pldRow, setPldRow] = useState(null);
const [pldMap, setPldMap] = useState({});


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

  // Cancelar folios (marca visual en rojo + justificación obligatoria)
  const [cancelFoliosRow, setCancelFoliosRow] = useState(null);
  const [cancelFoliosText, setCancelFoliosText] = useState('');
  const [cancelFoliosSaving, setCancelFoliosSaving] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);  // fuerza recarga de la lista (socket)
  const [noEntRow, setNoEntRow] = useState(null);      // escritura a marcar / desmarcar
  const [noEntText, setNoEntText] = useState('');
  const [noEntSaving, setNoEntSaving] = useState(false);

    // --- Modal: selección de presupuesto ---
  const [presupOpen, setPresupOpen] = useState(false);
  const [presupLoading, setPresupLoading] = useState(false);
  const [presupRows, setPresupRows] = useState([]);
  const [presupTarget, setPresupTarget] = useState(null); // 'new' | (en futuro: id de edición)
  const [presupQ, setPresupQ] = useState('');


  // --- Modal: lectura de justificante ---
  const [justifyViewOpen, setJustifyViewOpen] = useState(false);
  const [justifyViewRow, setJustifyViewRow] = useState(null);

  // Observaciones locales por fila
  const [obsDrafts, setObsDrafts] = useState({}); // { [rowId]: "texto" }
  const [obsSaving, setObsSaving] = useState({});   // { [rowId]: boolean }

  const getRowKey = (r) => r?._id ?? r?.id ?? r?.numeroControl;

  /** Guarda solo 'observaciones' (PUT completo de la escritura) */
  const saveObs = async (id, fallbackRow) => {
    const row = rows.find((r) => getRowKey(r) === id) || fallbackRow;
    if (!row) return;

    const payload = {
      numeroControl: Number(row.numeroControl),
      tipoTramite: (row.tipoTramite || row.motivo || row.servicio || row.accion || '').trim(),
      cliente: String(row.cliente || '').trim(),
      fecha: row.fecha,
      abogado: String(row.abogado || '').trim(),
      observaciones: String(obsDrafts[id] ?? '').trim(),
    };

    try {
      setObsSaving((p) => ({ ...p, [id]: true }));
      await axios.put(`${API}/escrituras/${id}`, payload);
      setMsg({ type: 'ok', text: 'Observaciones guardadas' });
      await fetchData();
      setObsDrafts((p) => ({ ...p, [id]: payload.observaciones }));
    } catch (e) {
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
      control: row?.numeroControl ?? '',
      cliente: row?.cliente ?? '',
      protocoloId: row?._id ?? '',
      // ⚠️ "Escritura" fijo — el selector de Recibo distingue de qué
      // colección sale el # (Escrituras vs Protocolito), no el tipo legal
      // del trámite (Donación, Poder, etc.) que trae este row.
      tipoTramite: 'Escritura',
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
    if (!attachSelectedId || !missingRow?.numeroControl) return;
    try {
      await axios.post(`${API}/recibos/link`, {
        reciboId: attachSelectedId,
        control: Number(missingRow.numeroControl)
      });
      setMsg({ type: 'ok', text: 'Recibo vinculado al control.' });
      setAttachOpen(false);
      setMissingOpen(false);
      setAttachSelectedId(null);
      fetchData();
    } catch (e) {
      setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo vincular.' });
    }
  };


  // ---- Validaciones de "alta" (new) ----
const isNonEmpty = (v) => String(v ?? '').trim().length > 0;

function isNewCoreComplete(newRow) {
  return (
    isNonEmpty(newRow?.tipoTramite) &&
    isNonEmpty(newRow?.cliente) &&
    isNonEmpty(newRow?.fecha) &&
    isNonEmpty(newRow?.abogado)
  );
}



const isNum = (v) => v !== '' && v !== null && v !== undefined && !Number.isNaN(Number(v));
const isNonNeg = (v) => isNum(v) && Number(v) >= 0;

function isNewMoneyComplete(row) {
  // Si el trámite NO es de los que llevan montos, consideramos esto como "ok"
  if (!isTramiteConMontos(row?.tipoTramite)) return true;

  return (
    isNonNeg(row?.totalImpuestos) &&
    isNonNeg(row?.valorAvaluo) &&
    isNonNeg(row?.totalGastosExtra) &&
    isNonNeg(row?.totalHonorarios)
  );
}



function isNewFoliosValid(volumen, desde, hasta) {
  const hasAny = isNonEmpty(volumen) || isNonEmpty(desde) || isNonEmpty(hasta);
  if (!hasAny) return true;

  const vOk = isNonEmpty(volumen);
  const dNum = Number(desde), hNum = Number(hasta);

  const nums = Number.isFinite(dNum) && Number.isFinite(hNum) && dNum > 0 && hNum > 0;
  const orden = dNum <= hNum;

  // ✅ NUEVO: rango utilizable
  const dentroRangoUtil =
    dNum >= FIRST_USABLE_FOLIO &&
    hNum <= LAST_USABLE_FOLIO;

  return vOk && nums && orden && dentroRangoUtil;
}




function isNewTestamentoValid(tipo, hi, hf) {
  if (!isTestamentoTipo(tipo)) return true;
  if (!isHHMM(hi) || !isHHMM(hf)) return false;
  return hi < hf;
}

function getNewFormErrors({ newRow, newVolumen, newFolioDesde, newFolioHasta, newHoraInicio, newHoraFin }) {
  const errors = [];
  if (!isNewCoreComplete(newRow)) errors.push('Tipo de trámite, Cliente, Fecha y Abogado son obligatorios.');
  if (!isNewFoliosValid(newVolumen, newFolioDesde, newFolioHasta)) {
  errors.push(
  `Si registras folios: Volumen, “Desde” y “Hasta” son obligatorios y deben estar dentro del rango utilizable ${FIRST_USABLE_FOLIO} a ${LAST_USABLE_FOLIO} (no se usan 1, 2, ${LAST_USABLE_FOLIO + 1}, ${LAST_USABLE_FOLIO + 2}).`
);

}

  if (!isNewTestamentoValid(newRow?.tipoTramite, newHoraInicio, newHoraFin)) {
    errors.push('Para testamento: Hora inicio/fin en formato HH:mm y fin mayor a inicio.');
  }
  if (isTramiteConMontos(newRow?.tipoTramite) && !isNewMoneyComplete(newRow)) {
    errors.push('Total Impuestos, Valor Avalúo, Gastos Extra y Honorarios son obligatorios y deben ser números ≥ 0 para este tipo de trámite.');
  }


  return errors;
}


  // --- Filas visibles por rol ---
  // Equipo (abogado jefe + asistentes): cada uno ve las escrituras de todo el equipo
  const [nombresEquipo, setNombresEquipo] = useState([]);
  useEffect(() => {
    if (canSeeAll) return;
    axios.get(`${API}/abogados/mi-equipo`)
      .then(({ data }) => setNombresEquipo(Array.isArray(data?.nombres) ? data.nombres : []))
      .catch(() => setNombresEquipo([]));
  }, [canSeeAll]);

  const visibleRows = React.useMemo(() => {
    if (canSeeAll) return rows;
    const equipo = [...new Set([currentUserName, ...nombresEquipo].map(norm).filter(Boolean))];
    if (!equipo.length) return [];
    return rows.filter(r => equipo.some((n) => norm(r?.abogado).includes(n)));
  }, [rows, canSeeAll, currentUserName, nombresEquipo]);

  
  // --- Candado: máximo 2 escrituras sin recibo por abogado ---
  const hasReciboLocal = (row) => {
    const estatus = String(row?.estatus_recibo || '').toUpperCase();
    // CON_RECIBO = tiene recibo
    // JUSTIFICADO = tiene justificante autorizado
    if (estatus === 'CON_RECIBO' || estatus === 'JUSTIFICADO') return true;
    // Por si el backend aún no pone estatus pero ya hay justificante
    if (row?.justificante_text) return true;
    return false;
  };

  const mySinReciboCount = React.useMemo(() => {
    const me = norm(currentUserName);
    if (!me) return 0;
    // Folios cancelados = ya no necesita recibo: no cuenta para el candado.
    return rows.filter((r) =>
      norm(r?.abogado).includes(me) &&
      !hasReciboLocal(r) &&
      !r?.foliosCancelados?.cancelado
    ).length;
  }, [rows, currentUserName]);

  // Candado solo para abogados / asistentes (no para ADMIN)
  const bloqueoPorRecibo = !isAdmin && mySinReciboCount >= 5;

  // Candado por folios no entregados: si se marcó una escritura del abogado (o de su
  // equipo) porque faltan folios por devolver, no puede tomar números nuevos hasta
  // que quien la marcó la desmarque. El servidor también lo valida.
  const escriturasPorDevolver = React.useMemo(() => {
    if (isAdmin) return [];
    const eq = [...new Set([currentUserName, ...nombresEquipo].map(norm).filter((n) => n.length > 3))];
    if (!eq.length) return [];
    return rows.filter((r) => {
      if (!r?.foliosNoEntregados?.marcado || r?.foliosCancelados?.cancelado) return false;
      const ab = norm(r?.abogado);
      return ab.length > 3 && eq.some((n) => n === ab || n.includes(ab) || ab.includes(n));
    });
  }, [rows, isAdmin, currentUserName, nombresEquipo]);
  const foliosPorDevolver = escriturasPorDevolver.map((r) => r.numeroControl);
  const bloqueoPorFolios = escriturasPorDevolver.length > 0;
  // quién tiene que confirmar la devolución (quien marcó los folios como faltantes)
  const quienConfirmaFolios = [...new Set(escriturasPorDevolver.map((r) => r.foliosNoEntregados?.por).filter(Boolean))].join(', ');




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
        const id = r?._id ?? r?.id ?? r?.numeroControl;
        if (id == null) continue;
        if (!(id in next)) { next[id] = r?.observaciones ?? ''; changed = true; }
      }

      const visIds = new Set(
        vis.map((r) => r?._id ?? r?.id ?? r?.numeroControl).filter((x) => x != null)
      );
      for (const k of Object.keys(next)) {
        if (!visIds.has(k)) { delete next[k]; changed = true; }
      }
      return changed ? next : prev;
    });
  }, [visibleRows]);

  // Data inicial
  const buildExportUrl = (format) => {
    const url = new URL(`${API}/escrituras/export`);
    url.searchParams.set('format', format);
    if (filtroFrom) url.searchParams.set('from', filtroFrom);
    if (filtroTo) url.searchParams.set('to', filtroTo);
    if (filtroCliente) url.searchParams.set('cliente', filtroCliente);
    if (filtroAbogado) url.searchParams.set('abogado', filtroAbogado);
    return url.toString();
  };

  const handleExport = (format) => {
    const href = buildExportUrl(format);
    window.open(href, '_blank');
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

  // 🔹 PLD (MVP): una sola carga de solo lectura para pintar la columna PLD
  // en toda la grid, sin hacer una llamada por fila. NUNCA se llama
  // /pld/detectar aquí — ese endpoint puede crear un aviso, y solo debe
  // dispararse cuando el usuario abre el expediente a propósito.
  useEffect(() => {
    if (!canAccessPLD) return;
    (async () => {
      try {
        const { avisos } = await listarAvisos({ limit: 5000 });
        const mapa = {};
        (avisos || []).forEach((a) => { mapa[a.numeroControl] = a; });
        setPldMap(mapa);
      } catch {
        setPldMap({});
      }
    })();
  }, [canAccessPLD]);

  const openTplMenu = (evt, row) => {
    setTplAnchorEl(evt.currentTarget);
    setTplRow(row);

    const tipo = tipoFromRow(row);
    let opciones = [];
    if (incluye(tipo, 'poder')) {
      opciones = plantillas.filter(p => p.type === 'poder');
    } else if (incluye(tipo, 'compraventa')) {
      opciones = plantillas.filter(p => p.type === 'compraventa');
    } else if (incluye(tipo, 'constituci') || incluye(tipo, 'sociedad')) {
      opciones = plantillas.filter(p => p.type === 'constitucion');
    }

    setTplOptions(opciones);
  };

  const closeTplMenu = () => { setTplAnchorEl(null); setTplRow(null); setTplOptions([]); };
  const descargarPlantilla = (plantillaId) => {
    const escrituraId = tplRow?._id;
    const url = escrituraId
      ? `${API}/plantillas/${plantillaId}/generar?escrituraId=${encodeURIComponent(escrituraId)}`
      : `${API}/plantillas/${plantillaId}/download`;
    window.location.href = url;
    closeTplMenu();
  };

  async function fetchUltimoPresupuesto(apiBase, clienteNumero) {
  if (!clienteNumero) return null;
  try {
    const { data } = await axios.get(`${apiBase}/presupuestos/ultimo/cliente/${clienteNumero}`);
    return data; // puede ser null
  } catch (e) {
    return null;
  }
}
async function fetchPresupuestosAll(apiBase) {
  try {
    // 👇 AJUSTA AQUÍ a tu ruta real si es otra
    const { data } = await axios.get(`${apiBase}/escrituras/presupuestos`);
    const arr = Array.isArray(data) ? data : [];

    const normed = arr.map((p) => {
      const cargos = p.cargos || {};
      const honor = p.honorariosCalc || {};

      const totalImpuestos =
        p.totalImpuestos != null || p.total_impuestos != null
          ? numSafe(p.totalImpuestos ?? p.total_impuestos)
          : sumKeys(cargos, PRES_IMPUESTOS_KEYS);

      const totalGastosExtra =
        p.totalGastosExtra != null || p.total_gastos_extra != null
          ? numSafe(p.totalGastosExtra ?? p.total_gastos_extra)
          : sumKeys(cargos, PRES_GASTOS_KEYS);

      const valorAvaluo =
        p.valorAvaluo != null || p.valor_avaluo != null
          ? numSafe(p.valorAvaluo ?? p.valor_avaluo)
          : p.avaluo != null && p.avaluo !== 0
          ? numSafe(p.avaluo)
          : numSafe(p.valorOperacion);

      const totalHonorarios =
        p.totalHonorarios != null ||
        p.total_honorarios != null ||
        honor.totalHonorarios != null ||
        honor.total_honorarios != null
          ? numSafe(
              p.totalHonorarios ??
                p.total_honorarios ??
                honor.totalHonorarios ??
                honor.total_honorarios
            )
          : 0;

      const descripcion =
        p.descripcion || p.concepto || p.observaciones || p.tipoTramite || '';

      const fecha = p.fecha || p.createdAt || null;

      return {
        id: String(p._id || p.id),
        clienteNombre: p.clienteNombre || p.cliente || p.nombreCliente || '—',
        responsable: p.responsable || '—',
        fecha,
        descripcion,
        totalImpuestos,
        valorAvaluo,
        totalGastosExtra,
        totalHonorarios,
        raw: p,
      };
    });

    return normed;
  } catch (e) {
    console.error('Error cargando presupuestos (all):', e);
    return [];
  }
}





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

  const selectClienteFromPicker = async (cliente) => {
  if (!cliente) return;

  const clienteNumero =
    cliente?.idCliente ?? cliente?.numeroCliente ?? cliente?.id ?? null;

  if (pickerTarget === 'new') {
    setSelectedCliente(cliente);

    // 1) aplica datos base
    setNewRow((prev) => {
      const next = applyClienteToEscritura(cliente, prev);
      return {
        ...next,
        // limpia montos antes de cargar (opcional)
        totalImpuestos: null,
        valorAvaluo: null,
        totalGastosExtra: null,
        totalHonorarios: null,
      };
    });

    const baseTipo =
      cliente?.motivo || cliente?.tipoTramite || cliente?.servicio || cliente?.accion || '';
    setNewSubtipo(getSubtipoFromTipo(baseTipo));

    // 2) si el trámite lleva montos, trae presupuesto y rellena
    const tipoFinal =
      (cliente?.motivo || cliente?.tipoTramite || cliente?.servicio || cliente?.accion || '').trim();

    if (isTramiteConMontos(tipoFinal) && clienteNumero) {
      const p = await fetchUltimoPresupuesto(API, clienteNumero);

      if (p) {
        setNewRow((prev) => ({
          ...prev,
          totalImpuestos: p.totalImpuestos ?? 0,
          valorAvaluo: p.valorAvaluo ?? 0,
          totalGastosExtra: p.totalGastosExtra ?? 0,
          totalHonorarios: p.totalHonorarios ?? 0,
          presupuestoId: p.presupuestoId ?? p._id ?? p.id ?? null,
        }));
      } else {
        // si no hay presupuesto para ese cliente
        setNewRow((prev) => ({
          ...prev,
          totalImpuestos: 0,
          valorAvaluo: 0,
          totalGastosExtra: 0,
          totalHonorarios: 0,
          presupuestoId: null,
        }));
      }
    }
  } else if (pickerTarget) {
    // edición: también podrías cargar presupuesto aquí si quieres
    setDrafts((prev) => ({
      ...prev,
      [pickerTarget]: applyClienteToEscritura(cliente, prev[pickerTarget] || {})
    }));
  }

  setPickerOpen(false);
};


// Sube el .docx del Poder para que Claude lo revise ANTES de tomar el
// número — informativo, no bloquea, pero sí es obligatorio subir algo
// (poderFile) para poder guardar.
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
    const { data } = await axios.post(`${API}/escrituras/poder/inspeccionar`, fd);
    setPoderInspeccion(data?.data || null);
  } catch (e) {
    setPoderInspeccionError(e?.response?.data?.mensaje || 'No se pudo analizar el documento.');
  } finally {
    setPoderInspeccionando(false);
  }
};

const openPresupuestoPicker = async (target) => {
  setPresupTarget(target);
  setPresupQ('');
  setPresupOpen(true);
  setPresupLoading(true);

  try {
    const lista = await fetchPresupuestosAll(API);
    setPresupRows(lista);
  } catch {
    setPresupRows([]);
  } finally {
    setPresupLoading(false);
  }
};


  const closePresupuestoPicker = () => {
  setPresupOpen(false);
  setPresupRows([]);
  setPresupQ('');
  setPresupTarget(null);
};

  // ✅ Aplica el presupuesto seleccionado al formulario correspondiente
  const applyPresupuestoToTarget = (presupuesto) => {
    if (!presupuesto || !presupTarget) return;

    const valores = {
      totalImpuestos: presupuesto.totalImpuestos ?? presupuesto.total_impuestos ?? 0,
      valorAvaluo: presupuesto.valorAvaluo ?? presupuesto.valor_avaluo ?? 0,
      totalGastosExtra: presupuesto.totalGastosExtra ?? presupuesto.total_gastos_extra ?? 0,
      totalHonorarios: presupuesto.totalHonorarios ?? presupuesto.total_honorarios ?? 0,
      presupuestoId:
        presupuesto.presupuestoId ??
        presupuesto._id ??
        presupuesto.id ??
        null,
    };

    if (presupTarget === 'new') {
      setNewRow((prev) => ({ ...prev, ...valores }));
    } else {
      setDrafts((prev) => ({
        ...prev,
        [presupTarget]: { ...(prev[presupTarget] || {}), ...valores },
      }));
    }

    closePresupuestoPicker();
  };


  // Contador de folios: se refresca junto con fetchData (después de cada
  // alta/edición propia) y además en tiempo real vía socket cada vez que
  // CUALQUIER usuario toma un folio nuevo, sin necesidad de recargar.
  const [folioInfo, setFolioInfo] = useState(null);
  const fetchFolioActual = async () => {
    try {
      const { data } = await axios.get(`${API}/escrituras/folio-actual`);
      if (data?.ok) setFolioInfo(data.data);
    } catch {
      // silencioso: si falla, simplemente no se muestra el contador
    }
  };

  useEffect(() => {
    const socket = io(SOCKET_ORIGIN, { path: '/socket.io' });
    socket.on('escrituras:folio', (data) => setFolioInfo(data));
    // marcaron / quitaron "folios no entregados": recarga la lista para que la
    // pantalla de bloqueo aparezca o se quite sin recargar la página
    socket.on('escrituras:foliosNoEntregados', () => setRefreshTick((n) => n + 1));
    return () => socket.disconnect();
  }, []);

  // Candado de solo lectura: solo ADMIN lo puede cambiar; cuando está
  // deshabilitado, TODOS quedan en modo lectura (incluido ADMIN).
  const [escriturasHabilitado, setEscriturasHabilitado] = useState(true);
  const [togglingCandado, setTogglingCandado] = useState(false);
  const soloLectura = !escriturasHabilitado;

  const fetchCandado = async () => {
    try {
      const { data } = await axios.get(`${API}/escrituras/config`);
      if (data?.ok) setEscriturasHabilitado(data.data.habilitado !== false);
    } catch {
      // silencioso: si falla, se asume habilitado (no se bloquea por error de red)
    }
  };

  useEffect(() => {
    fetchCandado();
    const socket = io(SOCKET_ORIGIN, { path: '/socket.io' });
    socket.on('escrituras:config', (data) => setEscriturasHabilitado(data.habilitado !== false));
    return () => socket.disconnect();
  }, []);

  const toggleCandado = async () => {
    setTogglingCandado(true);
    try {
      const { data } = await axios.patch(`${API}/escrituras/config`, { habilitado: !escriturasHabilitado });
      if (data?.ok) setEscriturasHabilitado(data.data.habilitado !== false);
    } catch (err) {
      setMsg({ type: 'error', text: err?.response?.data?.mensaje || 'No se pudo cambiar el candado de Escrituras' });
    } finally {
      setTogglingCandado(false);
    }
  };

  // "Brincar volumen": solo ADMIN, solo cuando quedan pocos folios — cierra
  // el volumen a propósito (folios restantes se dejan sin usar) y salta al
  // siguiente. El backend vuelve a validar el límite de 15 por su cuenta.
  const [brincarOpen, setBrincarOpen] = useState(false);
  const [brincarMotivo, setBrincarMotivo] = useState('');
  const [brincarSaving, setBrincarSaving] = useState(false);
  const [brincarError, setBrincarError] = useState('');

  const confirmarBrincarVolumen = async () => {
    if (!brincarMotivo.trim()) {
      setBrincarError('Indica el motivo del brinco de volumen.');
      return;
    }
    try {
      setBrincarSaving(true);
      setBrincarError('');
      const { data } = await axios.post(`${API}/escrituras/brincar-volumen`, {
        motivo: brincarMotivo.trim(),
      });
      if (data?.data) setFolioInfo(data.data);
      setBrincarOpen(false);
      setBrincarMotivo('');
      setMsg({ type: 'ok', text: 'Volumen brincado correctamente.' });
    } catch (err) {
      setBrincarError(err?.response?.data?.mensaje || 'No se pudo brincar de volumen');
    } finally {
      setBrincarSaving(false);
    }
  };

  // Guardia común para toda acción que escribe: si está en solo lectura,
  // avisa y corta antes de siquiera llamar al backend (que de todos modos
  // lo rechazaría con 423).
  const bloqueadoPorSoloLectura = () => {
    if (soloLectura) {
      setMsg({ type: 'warn', text: 'Escrituras está deshabilitado temporalmente por administración (modo solo lectura).' });
      return true;
    }
    return false;
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API}/escrituras`, {
        params: q ? { q } : {}
      });
      setRows(Array.isArray(data) ? data : []);
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.mensaje || 'Error cargando datos' });
    } finally {
      setLoading(false);
    }
    fetchFolioActual();
  };
  useEffect(() => { fetchData(); }, [q, refreshTick]);

  // acciones
  const onEdit = (row) => {
    if (bloqueadoPorSoloLectura()) return;
    setEditingId(row._id);
    setDrafts(prev => ({
      ...prev,
      [row._id]: {
        numeroControl: row.numeroControl,
        tipoTramite: row.tipoTramite || row.motivo || row.servicio || row.accion || '',
        cliente: row.cliente,
        fecha: formatDateInput(row.fecha),
        abogado: row.abogado,
        // traer volumen y folios existentes si los hay
        volumen: row.volumen ?? row.libro ?? row.numLibro ?? row.numeroLibro ?? '',
        folioDesde: (row.folioDesde ?? row.folio_inicio ?? row.folioStart ?? ''),
        folioHasta: (row.folioHasta ?? row.folio_fin ?? row.folioEnd ?? ''),
        observaciones: row.observaciones || '',
        // TESTAMENTO (compat legacy y nuevo)
        horaLecturaInicio: row.horaLecturaInicio || row.horaLectura || '',
        horaLecturaFin: row.horaLecturaFin || '',
        // montos
        totalImpuestos: row.totalImpuestos ?? row.total_impuestos ?? null,
        valorAvaluo: row.valorAvaluo ?? row.valor_avaluo ?? null,
        totalGastosExtra: row.totalGastosExtra ?? row.total_gastos_extra ?? null,
        totalHonorarios: row.totalHonorarios ?? row.total_honorarios ?? null,
        presupuestoId: row.presupuestoId ?? null,
      }
    }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onCancel = (id) => {
    if (adding && id === 'new') {
      setNewRow({ ...emptyRow, fecha: formatDateInput(new Date()) });
      setSelectedCliente(null);
      setAdding(false);
      setNewSubtipo('');
      setNewVolumen('');
      setNewFolioDesde('');
      setNewFolioHasta('');
      setNewHoraInicio('');
      setNewHoraFin('');
      setPoderFile(null);
      setPoderInspeccion(null);
      setPoderInspeccionError('');
      setPoderPreviewOpen(false);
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

  const validateRow = ({ numeroControl, tipoTramite, cliente, fecha, abogado }) => {
    if (!numeroControl || !tipoTramite || !cliente || !fecha || !abogado) {
      return 'Todos los campos son obligatorios';
    }
    if (isNaN(Number(numeroControl))) return 'El número de control debe ser numérico';
    return null;
  };

  const onSaveNew = async () => {
  // Candado contra doble clic / doble submit: si ya hay un guardado en
  // curso, ignora clics adicionales en vez de crear la escritura duplicada.
  if (savingNewRef.current) return;
  savingNewRef.current = true;
  setSavingNew(true);
  try {
  // 1) Validación central (obligatorios + folios + testamento HH:mm + montos si aplica)

    if (bloqueadoPorSoloLectura()) return;

    if (!canTakeEscritura) {
  return setMsg({
    type: 'warn',
    text: 'Tu usuario no tiene permiso para tomar número de escritura pública'
  });
}


  const errs = getNewFormErrors({
    newRow,
    newVolumen,
    newFolioDesde,
    newFolioHasta,
    newHoraInicio,
    newHoraFin
  });

  if (errs.length) {
    return setMsg({ type: 'warn', text: errs.join(' ') });
  }

  // 2) Cliente seleccionado
  const cid = selectedCliente?._id || selectedCliente?.id;
  if (!cid) {
    return setMsg({ type: 'warn', text: 'Selecciona un cliente primero' });
  }

  // 🔒 Candado: debe seleccionar presupuesto si el trámite usa montos
if (isTramiteConMontos(newRow?.tipoTramite) && !newRow?.presupuestoId) {
  return setMsg({
    type: 'warn',
    text: 'Debes seleccionar un presupuesto antes de guardar la escritura.'
  });
}

  // 3) Si es testamento: validar disponibilidad (solo una vez)
  const finalTipo = String(newRow.tipoTramite || '').trim();

  if (isTestamentoTipo(finalTipo)) {
    try {
      const disponible = await checkHorarioTestamento({
        apiBase: API,
        fecha: newRow.fecha,
        inicio: newHoraInicio,
        fin: newHoraFin
      });

      if (!disponible) {
        return setMsg({
          type: 'error',
          text: 'La hora de lectura seleccionada ya está ocupada para ese día.'
        });
      }
    } catch (e) {
      return setMsg({
        type: 'error',
        text: 'No se pudo validar disponibilidad de horario. Intenta de nuevo.'
      });
    }
  }

  // 4) Confirmación de folios (si capturaron rango)
  const okFolios = confirmFoliosBeforeSave({
    volumen: newVolumen,
    desde: newFolioDesde,
    hasta: newFolioHasta,
    tipo: finalTipo,
    control: null // aún no existe en alta
  });

  if (!okFolios) {
    return setMsg({ type: 'warn', text: 'Guardado cancelado por confirmación de folios.' });
  }

  try {
    // 5) Crear escritura (backend genera # de control)
    const postPayload = {
  clienteId: cid,
  clienteNumero: selectedCliente?.idCliente ?? selectedCliente?.id ?? selectedCliente?.numeroCliente ?? null,
  presupuestoId: newRow?.presupuestoId ?? null,

  volumen: newVolumen || null,
  folioDesde: newFolioDesde ? Number(newFolioDesde) : null,
  folioHasta: newFolioHasta ? Number(newFolioHasta) : null,
  ...(isTestamentoTipo(finalTipo)
    ? { horaLecturaInicio: newHoraInicio, horaLecturaFin: newHoraFin }
    : {})
};

    // Poder: manda multipart con el Word adjunto. Si ya se analizó en la
    // vista previa (caso normal), manda ese resultado también para que el
    // backend no vuelva a llamar a la IA una segunda vez — ahorra tiempo y
    // costo. Si por algún motivo no hay resultado todavía, el backend lo
    // calcula él mismo como respaldo.
    const esPoderConArchivo = incluye(finalTipo, 'poder') && poderFile;
    let bodyToSend = postPayload;
    if (esPoderConArchivo) {
      const fd = new FormData();
      Object.entries(postPayload).forEach(([k, v]) => {
        if (v === null || v === undefined) return;
        fd.append(k, v);
      });
      fd.append('documento', poderFile);
      if (poderInspeccion) {
        fd.append('poderInspeccionJSON', JSON.stringify(poderInspeccion));
      }
      bodyToSend = fd;
    }

    const { data: resp } = await axios.post(`${API}/escrituras`, bodyToSend);

    let createdId = resp?.id || resp?._id || resp?.data?._id || null;
    let createdNumero = resp?.numeroControl || resp?.data?.numeroControl || null;

    // Fallback: si el POST no devolvió _id pero sí numeroControl, lo buscamos
    if (!createdId && createdNumero != null) {
      try {
        const { data: list } = await axios.get(`${API}/escrituras`, {
          params: { q: String(createdNumero) }
        });
        const arr = Array.isArray(list) ? list : [];
        const found = arr.find((r) => Number(r?.numeroControl) === Number(createdNumero));
        if (found?._id) {
          createdId = found._id;
          createdNumero = createdNumero ?? found.numeroControl;
        }
      } catch {}
    }

    const aplicaMontos = isTramiteConMontos(finalTipo);
    const userPusoMontos =
  newRow.totalImpuestos !== '' && newRow.totalImpuestos != null &&
  newRow.valorAvaluo !== '' && newRow.valorAvaluo != null &&
  newRow.totalGastosExtra !== '' && newRow.totalGastosExtra != null &&
  newRow.totalHonorarios !== '' && newRow.totalHonorarios != null;

    // 6) PUT de aseguramiento (por si POST ignora campos)
    if (createdId) {
      const payloadPut = {
  numeroControl: Number(createdNumero || 0),
  tipoTramite: finalTipo || undefined,
  cliente: String(newRow.cliente || '').trim(),
  fecha: newRow.fecha,
  abogado: String(newRow.abogado || '').trim(),
  presupuestoId: newRow?.presupuestoId ?? null,
  ...(newVolumen ? { volumen: newVolumen } : {}),
  ...(newFolioDesde ? { folioDesde: Number(newFolioDesde) } : {}),
  ...(newFolioHasta ? { folioHasta: Number(newFolioHasta) } : {}),
  ...(isTestamentoTipo(finalTipo)
    ? { horaLecturaInicio: newHoraInicio, horaLecturaFin: newHoraFin }
    : {}),
  ...(aplicaMontos && userPusoMontos
    ? {
        totalImpuestos: Number(newRow.totalImpuestos),
        valorAvaluo: Number(newRow.valorAvaluo),
        totalGastosExtra: Number(newRow.totalGastosExtra),
        totalHonorarios: Number(newRow.totalHonorarios)
      }
    : {})
};

      const { data: updated } = await axios.put(`${API}/escrituras/${createdId}`, payloadPut);

      const volDespues = updated?.volumen ?? newVolumen ?? '';
      const dDespues = updated?.folioDesde ?? newFolioDesde ?? '';
      const hDespues = updated?.folioHasta ?? newFolioHasta ?? '';

      if (volDespues || dDespues || hDespues) {
        setMsg({
          type: 'ok',
          text: `Escritura ${createdNumero ?? ''} creada. Volumen ${volDespues || '—'}, Folios ${fmtRange(dDespues, hDespues)}.`
        });
      } else {
        setMsg({ type: 'ok', text: `Escritura ${createdNumero ?? ''} creada` });
      }
    } else {
      // Si no tenemos id, al menos avisamos (y refrescamos)
      setMsg({ type: 'ok', text: `Escritura ${createdNumero ?? ''} creada` });
    }

    // 7) Refrescar y limpiar formulario
    await fetchData();
    setNewRow(emptyRow);
    setSelectedCliente(null);
    setAdding(false);
    setNewSubtipo('');
    setNewVolumen('');
    setNewFolioDesde('');
    setNewFolioHasta('');
    setNewHoraInicio('');
    setNewHoraFin('');
    setPoderFile(null);
    setPoderInspeccion(null);
    setPoderInspeccionError('');
    setPoderPreviewOpen(false);
  } catch (err2) {
    const t = err2?.response?.data?.mensaje || 'Error al crear';
    setMsg({ type: 'error', text: t });
  }
  } finally {
    savingNewRef.current = false;
    setSavingNew(false);
  }
};


const onSaveEdit = async (id) => {
  if (bloqueadoPorSoloLectura()) return;
  const draft = drafts[id] || {};

  // ---------- helpers locales ----------
  const isNonEmpty = (v) => String(v ?? '').trim().length > 0;
  const isNum = (v) => v !== '' && v !== null && v !== undefined && !Number.isNaN(Number(v));
  const isNonNeg = (v) => isNum(v) && Number(v) >= 0;

  const validateEditCore = (d) => {
    if (!isNonEmpty(d.numeroControl) || !isNonEmpty(d.tipoTramite) || !isNonEmpty(d.cliente) || !isNonEmpty(d.fecha) || !isNonEmpty(d.abogado)) {
      return 'Todos los campos son obligatorios';
    }
    if (Number.isNaN(Number(d.numeroControl))) return 'El número de control debe ser numérico';
    return null;
  };

  const validateEditFolios = (volumen, desde, hasta) => {
    const hasAny = isNonEmpty(volumen) || isNonEmpty(desde) || isNonEmpty(hasta);
    if (!hasAny) return null; // no capturaron folios → ok

    if (!isNonEmpty(volumen)) return 'Volumen es obligatorio si registras folios';

    const d = Number(desde), h = Number(hasta);
    if (!Number.isFinite(d) || !Number.isFinite(h) || d <= 0 || h <= 0) {
      return 'Folio inválido: usa números positivos';
    }
    if (d > h) return 'Folio inválido: "desde" no puede ser mayor que "hasta"';

    if (d < FIRST_USABLE_FOLIO || h > LAST_USABLE_FOLIO) {
      return `Folios inválidos: solo se permite del ${FIRST_USABLE_FOLIO} al ${LAST_USABLE_FOLIO} (no se usan 1, 2, ${LAST_USABLE_FOLIO + 1} y ${LAST_USABLE_FOLIO + 2}).`;
    }

    return null;
  };

  const validateEditMoney = (d) => {
    if (!isTramiteConMontos(d?.tipoTramite)) return null;
    if (!isNonNeg(d.totalImpuestos) || !isNonNeg(d.valorAvaluo) || !isNonNeg(d.totalGastosExtra) || !isNonNeg(d.totalHonorarios)) {
      return 'Total Impuestos, Valor Avalúo, Gastos Extra y Honorarios son obligatorios y deben ser números ≥ 0 para este tipo de trámite.';
    }
    return null;
  };

  const validateEditTestamento = (d) => {
    if (!isTestamentoTipo(d?.tipoTramite)) return null;
    const hi = String(d.horaLecturaInicio || '').trim();
    const hf = String(d.horaLecturaFin || '').trim();

    if (!isHHMM(hi) || !isHHMM(hf)) return 'Para testamento: usa formato HH:mm en Hora inicio y Hora fin.';
    if (hi >= hf) return 'Hora fin debe ser mayor que hora inicio.';
    return null;
  };

  // ---------- 1) Validaciones ----------
  const isLastEscritura = id === lastEscrituraId;

  const errCore = validateEditCore(draft);
  if (errCore) return setMsg({ type: 'warn', text: errCore });

  if (isLastEscritura) {
    const errFolios = validateEditFolios(draft?.volumen, draft?.folioDesde, draft?.folioHasta);
    if (errFolios) return setMsg({ type: 'warn', text: errFolios });

    if (isNonEmpty(draft?.folioDesde) || isNonEmpty(draft?.folioHasta)) {
      const vol = draft?.volumen ?? '';
      const chk = foliosTraslapanLocal(rows, vol, draft?.folioDesde, draft?.folioHasta, id);
      if (chk?.conflict) {
        const r = chk.with || {};
        return setMsg({
          type: 'error',
          text: `Folio ocupado en Volumen ${vol}. Traslapa con el control ${r?.numeroControl ?? 'desconocido'} (${fmtRange(r?.folioDesde ?? r?.folio, r?.folioHasta ?? r?.folio)}).`
        });
      }
    }
  }

  const errTest = validateEditTestamento(draft);
  if (errTest) return setMsg({ type: 'warn', text: errTest });

  const errMoney = validateEditMoney(draft);
  if (errMoney) return setMsg({ type: 'warn', text: errMoney });

  // Disponibilidad de testamento (solo una vez)
  if (isTestamentoTipo(draft?.tipoTramite)) {
    const hi = String(draft.horaLecturaInicio || '').trim();
    const hf = String(draft.horaLecturaFin || '').trim();
    try {
      const disponible = await checkHorarioTestamento({
        apiBase: API,
        fecha: draft.fecha,
        inicio: hi,
        fin: hf,
        excludeId: id
      });
      if (!disponible) {
        return setMsg({ type: 'error', text: 'La hora de lectura seleccionada ya está ocupada para ese día.' });
      }
    } catch {
      return setMsg({ type: 'error', text: 'No se pudo validar disponibilidad de horario. Intenta de nuevo.' });
    }
  }

  // ---------- 2) Payload ----------
  const aplicaMontos = isTramiteConMontos(draft?.tipoTramite);

  const horasEdit =
    isTestamentoTipo(draft?.tipoTramite) && isHHMM(draft?.horaLecturaInicio) && isHHMM(draft?.horaLecturaFin)
      ? { horaLecturaInicio: draft.horaLecturaInicio, horaLecturaFin: draft.horaLecturaFin }
      : {};

  const payload = {
    numeroControl: Number(draft.numeroControl),
    tipoTramite: String(draft.tipoTramite || '').trim(),
    cliente: String(draft.cliente || '').trim(),
    fecha: draft.fecha,
    abogado: String(draft.abogado || '').trim(),
      presupuestoId: draft.presupuestoId ?? null,

    // folios: solo se envían si es la última escritura (único caso editable)
    ...(isLastEscritura && draft.volumen != null && String(draft.volumen).trim() !== '' ? { volumen: draft.volumen } : {}),
    ...(isLastEscritura && draft.folioDesde != null && String(draft.folioDesde).trim() !== '' ? { folioDesde: Number(draft.folioDesde) } : {}),
    ...(isLastEscritura && draft.folioHasta != null && String(draft.folioHasta).trim() !== '' ? { folioHasta: Number(draft.folioHasta) } : {}),

    ...(isAdmin ? { observaciones: String(draft.observaciones || '').trim() } : {}),
    ...horasEdit,

    ...(aplicaMontos
      ? {
          totalImpuestos: Number(draft.totalImpuestos),
          valorAvaluo: Number(draft.valorAvaluo),
          totalGastosExtra: Number(draft.totalGastosExtra),
          totalHonorarios: Number(draft.totalHonorarios)
        }
      : {})
  };

  // ---------- 3) Guardar ----------
  try {
    const { data: updated } = await axios.put(`${API}/escrituras/${id}`, payload);

    await fetchData();
    onCancel(id);

    // mensaje final
    const volDespues = updated?.volumen ?? draft?.volumen ?? '';
    const dDespues = updated?.folioDesde ?? draft?.folioDesde ?? '';
    const hDespues = updated?.folioHasta ?? draft?.folioHasta ?? '';

    if (volDespues || dDespues || hDespues) {
      setMsg({
        type: 'ok',
        text: `Registro actualizado. Rango final: Volumen ${volDespues || '—'}, Folios ${fmtRange(dDespues, hDespues)}.`
      });
    } else {
      setMsg({ type: 'ok', text: 'Registro actualizado' });
    }
  } catch (err2) {
    const t =
      err2?.response?.status === 409
        ? (err2?.response?.data?.mensaje || 'Traslape de folio en este volumen')
        : (err2?.response?.data?.mensaje || 'Error al actualizar');

    setMsg({ type: 'error', text: t });
  }
};


  const onDelete = async (id) => {
    if (bloqueadoPorSoloLectura()) return;
    if (!window.confirm('¿Eliminar esta escritura?')) return;
    try {
      await axios.delete(`${API}/escrituras/${id}`);
      await fetchData();
      setMsg({ type: 'ok', text: 'Registro eliminado' });
    } catch (err2) {
      setMsg({ type: 'error', text: err2.response?.data?.mensaje || 'Error al eliminar' });
    }
  };

    const startAdd = async () => {
  if (bloqueadoPorSoloLectura()) return;
  if (!canTakeEscritura) {
    setMsg({
      type: 'warn',
      text: 'Tu usuario no tiene permiso para tomar número de escritura pública'
    });
    return;
  }

  // Candado por recibos pendientes
  if (bloqueoPorRecibo) {
    setMsg({
      type: 'warn',
      text: `No puedes tomar un nuevo número de escritura: tienes ${mySinReciboCount} escritura(s) sin recibo o justificante.`
    });
    return;
  }

  if (bloqueoPorFolios) {
    setMsg({
      type: 'warn',
      text: `No puedes tomar un nuevo número de escritura: faltan por devolver los folios de la(s) escritura(s) #${foliosPorDevolver.join(', #')}.`
    });
    return;
  }

  setAdding(true);
  setNewRow({ ...emptyRow, fecha: formatDateInput(new Date()) });

  setSelectedCliente(null);
  setNewSubtipo('');
  setNewVolumen('');
  setNewFolioDesde('');
  setNewFolioHasta('');
  setNewHoraInicio('');
  setNewHoraFin('');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  try {
    const vol = await fetchVolumenActual(API);
    if (vol != null) {
      setNewVolumen(String(vol));
      setVolumenEditable(false);
      const sugerido = await suggestNextFolioFor(API, vol);
      if (sugerido != null) {
        setNewFolioDesde(String(sugerido));
        setNewFolioHasta((prev) => prev || String(sugerido));
      }
    } else {
      setVolumenEditable(true);
      setMsg({ type: 'warn', text: 'No fue posible determinar el volumen actual.' });
    }
  } catch {
    setVolumenEditable(true);
    setMsg({ type: 'warn', text: 'No fue posible determinar el volumen actual.' });
  }
};


  const handleSelectFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (bloqueadoPorSoloLectura()) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setImporting(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await axios.post(`${API}/escrituras/import`, fd, {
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

  // ======= Entregar =======
  const openDeliver = async (row) => {
    try {
      setDeliverRow(row);
      setDeliverPhone('—');
      setDeliverNotes('');
      setDeliverOpen(true);

      const { data } = await axios.get(`${API}/escrituras/${row._id}/entrega-info`);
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
      await axios.post(`${API}/escrituras/${deliverRow._id}/entregar`, {
        telefono: deliverPhone && deliverPhone !== '—' ? String(deliverPhone) : undefined,
        notas: deliverNotes || undefined
      });
      setMsg({ type: 'ok', text: 'Escritura marcada como entregada' });
      closeDeliver();
      fetchData();
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.mensaje || 'No se pudo marcar como entregada' });
      setDeliverLoading(false);
    }
  };
  // ======= FIN Entregar =======

  // Abrir PDF de recibo
  const openReciboPdf = async (row) => {
    try {
      const numero = row?.numeroControl;
      if (!numero) {
        setMsg({ type: 'warn', text: 'Este registro no tiene # de control.' });
        return;
      }
      const { data } = await axios.get(
        `${API}/recibos/by-control/${encodeURIComponent(numero)}/latest`
      );
      const pdfUrl = `${API}/recibos/${data.id}/pdf`;
      window.open(pdfUrl, '_blank');
    } catch (e) {
      const m =
        e?.response?.data?.msg ||
        (e?.response?.status === 404
          ? 'No existe un recibo guardado para este control.'
          : 'No se pudo abrir el PDF del recibo.');
      setMsg({ type: 'warn', text: m });
    }
  };


  // columnas tabla principal
  const baseColumns = [
    {
  field: 'numeroControl',
  headerName: 'Núm. de Escritura',
  width: 150,
  minWidth: 130,
  type: 'number',
  renderCell: (params) => (
    <span
      className="escritura-num-link"
      title="Doble click en la fila para abrir Estatus"
    >
      {params.value ?? '—'}
    </span>
  )
},

    {
      field: 'fecha',
      headerName: 'Fecha',
      width: 110, minWidth: 100,
      renderCell: (params) => onlyDateDMY2(params?.row?.createdAt ?? params?.row?.fecha),
      sortComparator: (_v1, _v2, a, b) => {
        const ta = Date.parse(a?.row?.createdAt ?? a?.row?.fecha);
        const tb = Date.parse(b?.row?.createdAt ?? b?.row?.fecha);
        return (Number.isNaN(ta) ? 0 : ta) - (Number.isNaN(tb) ? 0 : tb);
      },

    },
    {
      field: 'folio',
      headerName: 'Número de Folio',
      width: 160, minWidth: 150,
      valueGetter: (p, row) => {
        const r = p?.row ?? row ?? {};
        const d = r.folioDesde ?? r.folio_inicio ?? r.folioStart;
        const h = r.folioHasta ?? r.folio_fin ?? r.folioEnd;
        if (Number.isFinite(Number(d)) && Number.isFinite(Number(h))) return `${d} a ${h}`;
        return r.folio ?? r.numeroFolio ?? r.noFolio ?? r.folioEscritura ?? '—';
      }
    },
    {
      field: 'volumen',
      headerName: 'Volumen',
      width: 120, minWidth: 110,
      valueGetter: (p, row) => {
        const r = p?.row ?? row ?? {};
        return r.volumen ?? r.libro ?? r.numLibro ?? r.numeroLibro ?? '—';
      }
    },
    { field: 'cliente', headerName: 'Otorgante', flex: 1.2, minWidth: 220 },
    {
      field: 'tipoTramite',
      headerName: 'Tipo de trámite',
      flex: 1, minWidth: 160,
      valueGetter: (p, row) => {
        const r = p?.row ?? row ?? {};
        return r.tipoTramite || r.motivo || r.servicio || r.accion || '—';
      }
    },
    // >>> NUEVA COLUMNA: Horario (después de Tipo de trámite)
    {
      field: 'horario',
      headerName: 'Horario',
      width: 140,
      minWidth: 120,
      sortable: true,
      valueGetter: (p, row) => formatHorarioCell(p?.row ?? row ?? {}),
      sortComparator: (_v1, _v2, a, b) => {
        const ha = formatHorarioCell(a?.row ?? {});
        const hb = formatHorarioCell(b?.row ?? {});
        return String(ha).localeCompare(String(hb));
      },
    },
    // Abogado
    {
      field: 'abogado',
      headerName: 'Abogado responsable',
      width: 180,
      minWidth: 160,
    },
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
            tipoTramite="Escritura"
            control={row.numeroControl}
            custodia={row.custodia}
            abogadoAsignado={row.abogado}
            onChanged={(nueva) =>
              setRows((prev) =>
                prev.map((r) => (r.numeroControl === row.numeroControl ? { ...r, custodia: nueva } : r))
              )
            }
          />
        );
      },
    },
  ];

  // columnas de montos
  const moneyCols = [
    {
      field: 'totalImpuestos',
      headerName: 'Total Impuestos',
      width: 140, minWidth: 130,
      valueGetter: (p, row) => {
        const r = p?.row ?? row ?? {};
        return r.totalImpuestos ?? r.total_impuestos ?? null;
      },
      renderCell: (p) => `$ ${fmtMoney(p.value)}`,
      sortComparator: (a, b) => Number(a ?? 0) - Number(b ?? 0),
    },
    {
      field: 'valorAvaluo',
      headerName: 'Valor Avalúo',
      width: 140, minWidth: 130,
      valueGetter: (p, row) => (p?.row ?? row ?? {}).valorAvaluo ?? (p?.row ?? row ?? {}).valor_avaluo ?? null,
      renderCell: (p) => `$ ${fmtMoney(p.value)}`,
      sortComparator: (a, b) => Number(a ?? 0) - Number(b ?? 0),
    },
    {
      field: 'totalGastosExtra',
      headerName: 'Gastos Extra',
      width: 140, minWidth: 130,
      valueGetter: (p, row) => (p?.row ?? row ?? {}).totalGastosExtra ?? (p?.row ?? row ?? {}).total_gastos_extra ?? null,
      renderCell: (p) => `$ ${fmtMoney(p.value)}`,
      sortComparator: (a, b) => Number(a ?? 0) - Number(b ?? 0),
    },
    {
      field: 'totalHonorarios',
      headerName: 'Honorarios',
      width: 140, minWidth: 130,
      valueGetter: (p, row) => (p?.row ?? row ?? {}).totalHonorarios ?? (p?.row ?? row ?? {}).total_honorarios ?? null,
      renderCell: (p) => `$ ${fmtMoney(p.value)}`,
      sortComparator: (a, b) => Number(a ?? 0) - Number(b ?? 0),
    },
  ];

  const plantillasColumn = {
    field: 'plantillas',
    headerName: 'Plantillas',
    width: 150, minWidth: 140,
    sortable: false,
    filterable: false,
    renderCell: (params) => (
      <button
        className="btn btn-editar"
        style={{ padding: '6px 10px', fontSize: 13 }}
        onClick={(e) => openTplMenu(e, params.row)}
      >
        {incluye(tipoFromRow(params.row), 'poder') ? 'Descargar (Poder)' : 'Descargar'}
      </button>
    )
  };

  const actionsColumn = {
    field: 'acciones',
    headerName: 'Acciones',
    width: 480, minWidth: 400,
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
          {canSeeReciboBtn && r?.foliosCancelados?.cancelado && r?.estatus_recibo !== 'CON_RECIBO' && (
            // Folios cancelados y sin recibo: ya no necesita recibo, se muestra
            // como justificado en lugar del botón "No tiene recibo".
            <span
              style={{
                padding: '6px 10px', fontSize: 13, background: '#e6f4ea', border: '1px solid #b7dfc5',
                borderRadius: 6, lineHeight: 1.2, alignSelf: 'center', cursor: 'help',
              }}
              title={`Justificado por cancelación de folios\nMotivo: ${r.foliosCancelados.justificacion || '—'}`}
            >
              Justificado (folios cancelados)
            </span>
          )}
          {canSeeReciboBtn && !(r?.foliosCancelados?.cancelado && r?.estatus_recibo !== 'CON_RECIBO') && (
            <ReciboIndicator
              row={r}
              openReciboPdf={openReciboPdf}
              canModifyRecibos={canModifyRecibos}
              openMissing={openMissing}
              onViewJustify={(vrow) => { setJustifyViewRow(vrow); setJustifyViewOpen(true); }}
            />
          )}


          {r?.foliosCancelados?.cancelado ? (
            <span
              style={{
                padding: '6px 10px', fontSize: 12, fontWeight: 700, borderRadius: 4,
                background: '#c62828', color: '#fff', alignSelf: 'center', cursor: 'help',
              }}
              title={`Folios cancelados por ${r.foliosCancelados.por || '—'} el ${
                r.foliosCancelados.fecha ? new Date(r.foliosCancelados.fecha).toLocaleString('es-MX') : '—'
              }\nMotivo: ${r.foliosCancelados.justificacion || '—'}`}
            >
              Folios cancelados
            </span>
          ) : (
            canCancelFolios && (
              <button
                className="btn btn-danger"
                style={{ padding: '6px 10px', fontSize: 13 }}
                onClick={() => {
                  if (bloqueadoPorSoloLectura()) return;
                  setCancelFoliosText('');
                  setCancelFoliosRow(r);
                }}
                title="Marcar los folios de esta escritura como cancelados (inutilizables)"
              >
                Cancelar folios
              </button>
            )
          )}

          {r?.foliosNoEntregados?.marcado && (
            <span
              style={{
                padding: '6px 10px', fontSize: 12, fontWeight: 700, borderRadius: 4,
                background: '#fff', color: '#b00000', border: '2px solid #7f0000', alignSelf: 'center', cursor: 'help',
              }}
              title={`Folios no entregados — marcado por ${r.foliosNoEntregados.por || '—'} el ${
                r.foliosNoEntregados.fecha ? new Date(r.foliosNoEntregados.fecha).toLocaleString('es-MX') : '—'
              }${r.foliosNoEntregados.nota ? `\nNota: ${r.foliosNoEntregados.nota}` : ''}`}
            >
              Folios no entregados
            </span>
          )}
          {canMarcarNoEntregados && !r?.foliosCancelados?.cancelado && (
            <button
              className="btn"
              style={{ padding: '6px 10px', fontSize: 13, background: '#fff', border: '2px solid #b00000', color: '#b00000', fontWeight: 700 }}
              onClick={() => {
                if (bloqueadoPorSoloLectura()) return;
                setNoEntText('');
                setNoEntRow(r);
              }}
              title={r?.foliosNoEntregados?.marcado
                ? 'Quitar la marca: ya se entregaron los folios'
                : 'Marcar que los folios de esta escritura no se han entregado'}
            >
              {r?.foliosNoEntregados?.marcado ? 'Ya entregados' : 'No entregados'}
            </button>
          )}

          {canDeliver && (
            <button
              className="btn btn-editar"
              style={{ padding: '6px 10px', fontSize: 13, background: entregado ? '#e8e8e8' : undefined }}
              disabled={entregado}
              onClick={() => openDeliver(r)}
              title={entregado ? 'Ya entregada' : 'Marcar como entregada'}
            >
              {entregado ? 'Entregado' : 'Entregar'}
            </button>
          )}
        </div>
      );
    }
  };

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
        if (e.nativeEvent?.stopImmediatePropagation) e.nativeEvent.stopImmediatePropagation();
      };

      const onKeyDown = async (e) => {
        stopGrid(e);
        if (e.key === 'Enter' && e.shiftKey) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          if (!obsSaving[id]) await saveObs(id, row);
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

  // 🔹 Columna PLD (MVP) — Chip por estado real (pldMap) o botón "Evaluar"
  // si todavía no existe aviso para esa escritura. Nunca dispara /detectar
  // solo por renderizarse; eso solo ocurre al hacer clic (ver abrirPLD).
  const pldColumn = {
    field: 'pld',
    headerName: 'PLD',
    width: 150,
    sortable: false,
    filterable: false,
    renderCell: (params) => {
      const aviso = pldMap[params.row?.numeroControl];
      if (!aviso) {
        return (
          <button
            className="btn"
            style={{ padding: '4px 8px', fontSize: 12 }}
            onClick={() => abrirPLD(params.row)}
            title="Todavía no se ha evaluado esta escritura para PLD"
          >
            Evaluar PLD
          </button>
        );
      }
      if (aviso.estado === 'NO_APLICA') {
        return (
          <span
            style={{ color: '#999', cursor: 'pointer' }}
            onClick={() => abrirPLD(params.row)}
            title="No genera obligación PLD — clic para ver detalle"
          >
            —
          </span>
        );
      }
      const meta = estadoMeta(aviso.estado);
      return (
        <Chip
          size="small"
          label={meta.label}
          color={meta.color}
          onClick={() => abrirPLD(params.row)}
        />
      );
    },
  };

  const abrirPLD = (row) => {
    setPldRow(row);
    setPldOpen(true);
  };

  const showActionsColumn = isAdmin || canDeliver|| canSeeReciboBtn;
  const columns = [
    ...baseColumns,
    ...moneyCols,
    plantillasColumn,
    ...(showActionsColumn ? [actionsColumn] : []),
    ...(canAccessPLD ? [pldColumn] : []),
    ...(isAdmin ? [observacionesColumn] : []),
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


    const filteredPresupRows = React.useMemo(() => {
    const query = norm(presupQ);
    if (!query) return presupRows;

    return presupRows.filter((r) => {
      const cliente = norm(r?.clienteNombre || r?.cliente || '');
      const descripcion = norm(r?.descripcion || '');
      const fecha = norm(r?.fecha || '');
      const responsable = norm(r?.responsable || '');

      return (
        cliente.includes(query) ||
        responsable.includes(query) ||
        descripcion.includes(query) ||
        fecha.includes(query)
      );
    });
  }, [presupRows, presupQ]);


  return (
    <div style={{ padding: 16, position: 'relative', minHeight: bloqueoPorFolios ? '90vh' : undefined }}>
      {bloqueoPorFolios && (
        // Pantalla completa del módulo: no se puede cerrar. Se quita sola cuando
        // quien marcó los folios confirma que ya se devolvieron.
        <div
          role="alertdialog"
          aria-modal="true"
          style={{
            position: 'absolute', inset: 0, zIndex: 1300, background: 'rgba(170,0,0,0.97)',
            color: '#fff', textAlign: 'center',
          }}
        >
          <div style={{ position: 'sticky', top: '8vh', maxWidth: 1200, margin: '0 auto', padding: '0 32px' }}>
            <div style={{ fontSize: 110, lineHeight: 1 }}>⚠</div>
            <h1 style={{ fontSize: 'clamp(44px, 6vw, 84px)', margin: '14px 0 12px', letterSpacing: 2, lineHeight: 1.05 }}>FOLIOS SIN ENTREGAR</h1>
            <p style={{ fontSize: 'clamp(24px, 2.6vw, 36px)', margin: '0 0 22px', lineHeight: 1.3 }}>
              No se han entregado los folios de la(s) escritura(s) <b>#{foliosPorDevolver.join(', #')}</b>.
              Escrituras está bloqueado para ti y tu equipo.
            </p>
            <div style={{ background: 'rgba(0,0,0,0.25)', borderRadius: 10, padding: '16px 22px', margin: '0 auto 22px', textAlign: 'left' }}>
              {escriturasPorDevolver.map((r) => (
                <div key={r._id || r.numeroControl} style={{ fontSize: 'clamp(18px, 2vw, 28px)', padding: '6px 0' }}>
                  <b>Escritura #{r.numeroControl}</b> · Volumen {r.volumen ?? '—'} · Folios {r.folioDesde ?? '—'} a {r.folioHasta ?? '—'}
                  {r.foliosNoEntregados?.nota ? ` · Nota: ${r.foliosNoEntregados.nota}` : ''}
                </div>
              ))}
            </div>
            <p style={{ fontSize: 'clamp(22px, 2.4vw, 34px)', margin: 0, lineHeight: 1.3 }}>
              <b>Debes entregar esos folios{quienConfirmaFolios ? ` a ${quienConfirmaFolios}` : ''}.</b>{' '}
              En cuanto {quienConfirmaFolios || 'el responsable de folios'} confirme que los recibió,
              se te dará permiso de seguir trabajando y esta pantalla se quitará sola.
            </p>
            <div
              style={{
                display: 'inline-block', marginTop: 28, padding: '10px 22px', borderRadius: 999,
                background: 'rgba(255,255,255,0.15)', border: '2px solid rgba(255,255,255,0.6)',
                fontSize: 'clamp(18px, 1.9vw, 26px)', fontWeight: 700,
              }}
            >
              Esto también puede pasar con el departamento de Sistemas, para verificar el bloqueo.
            </div>
          </div>
        </div>
      )}
      <div className="escritura-title-wrap">
        <span className="escritura-title-line" />
        <h2 className="escritura-title">Escrituras</h2>
        <span className="escritura-title-line right" />
      </div>

      {folioInfo && (
        <div
          className={`escritura-folio-banner ${folioInfo.foliosRestantes <= 20 ? 'alerta' : ''}`}
          title={folioInfo.volumenActual ? `Próximo folio libre: ${folioInfo.siguienteFolio}` : ''}
        >
          <span className="escritura-folio-banner-vol">
            Volumen {folioInfo.volumenActual || '—'}
          </span>
          <span className="escritura-folio-banner-txt">
            Faltan <strong className="escritura-folio-numero">{folioInfo.foliosRestantes}</strong> folio{folioInfo.foliosRestantes === 1 ? '' : 's'} para cambiar de volumen
          </span>

          {isAdmin && folioInfo.volumenActual && folioInfo.foliosRestantes <= 15 && (
            <button
              type="button"
              className="pres-btn"
              style={{ marginLeft: 12 }}
              onClick={() => { setBrincarMotivo(''); setBrincarError(''); setBrincarOpen(true); }}
              title="Deja sin usar los folios que faltan y arranca el siguiente volumen"
            >
              Brincar volumen
            </button>
          )}
        </div>
      )}

      {brincarOpen && (
        <div
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 9999, padding: 16,
          }}
        >
          <div style={{
            width: '100%', maxWidth: 480, background: '#fff', borderRadius: 12,
            padding: 20, boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
          }}>
            <h3 style={{ marginTop: 0, marginBottom: 8 }}>Brincar de volumen</h3>
            <p style={{ marginTop: 0, marginBottom: 16, color: '#555' }}>
              Los folios {folioInfo?.siguienteFolio} a 298 del volumen {folioInfo?.volumenActual} quedarán
              sin usar y el siguiente trámite arrancará en el volumen {incVolumenTagPreview(folioInfo?.volumenActual)}, folio 3.
            </p>
            <div className="pres-field">
              <label>Motivo</label>
              <textarea
                rows="3"
                value={brincarMotivo}
                onChange={(e) => setBrincarMotivo(e.target.value)}
                placeholder="Ej. Quedan 2 folios y el trámite necesita 3."
                autoFocus
              />
            </div>
            {brincarError && (
              <div className="pres-alert pres-alert-error" style={{ marginTop: 10 }}>{brincarError}</div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <button type="button" className="pres-btn" onClick={() => setBrincarOpen(false)} disabled={brincarSaving}>
                Cancelar
              </button>
              <button
                type="button"
                className="pres-btn-primary"
                onClick={confirmarBrincarVolumen}
                disabled={brincarSaving || !brincarMotivo.trim()}
              >
                {brincarSaving ? 'Guardando...' : 'Brincar volumen'}
              </button>
            </div>
          </div>
        </div>
      )}

      {soloLectura && (
        <div className="escritura-candado-banner">
          <span className="escritura-candado-icono">🔒</span>
          <span>
            Escrituras está <strong>deshabilitado</strong> por administración — modo solo lectura. Nadie puede
            tomar, editar ni entregar escrituras hasta que un administrador lo vuelva a habilitar.
          </span>
        </div>
      )}

      {isAdmin && (
        <div className="escritura-candado-admin">
          <span>
            Estado del módulo: <strong>{escriturasHabilitado ? 'Habilitado' : 'Deshabilitado'}</strong>
          </span>
          <button
            className={`escritura-candado-btn ${escriturasHabilitado ? 'apagar' : 'encender'}`}
            onClick={toggleCandado}
            disabled={togglingCandado}
          >
            {togglingCandado
              ? 'Actualizando…'
              : escriturasHabilitado ? '🔒 Deshabilitar Escrituras' : '🔓 Habilitar Escrituras'}
          </button>
        </div>
      )}

      {/* Barra de acciones */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        {canTakeEscritura && (
  <button
    className="btn btn-primary"
    onClick={startAdd}
    disabled={adding || editingId || bloqueoPorRecibo || bloqueoPorFolios || soloLectura}
  >
    + Agregar escritura
  </button>
)}

{bloqueoPorFolios && (
  <span style={{ fontSize: 12, color: '#b45309' }}>
    No puedes tomar un nuevo número de escritura: faltan por devolver los folios de la(s)
    escritura(s) #{foliosPorDevolver.join(', #')}. Entrégalos; cuando el responsable de
    folios lo confirme se habilitará de nuevo.
  </span>
)}

{bloqueoPorRecibo && (
  <span style={{ fontSize: 12, color: '#b45309' }}>
    No puedes tomar un nuevo número de escritura: tienes{' '}
    {mySinReciboCount} escritura(s) sin recibo o sin justificante.
    Genera/adjunta el recibo o captura justificante en alguna de ellas
    para poder tomar una nueva.
  </span>
)}


       {/* Importar Excel (solo admin) */}
          {isAdmin && (
            <>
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
            </>
          )}


        {/* Exportar */}
        {canExport && (
          <Button variant="text" onClick={() => setExportOpen(true)}>
            Exportar escrituras
          </Button>
        )}

        <input
          type="text"
          placeholder="Buscar por control, cliente, tipo o abogado"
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
            <div style={{ fontWeight: 700, fontSize: 14.5, color: '#1a2233' }}>Nueva escritura</div>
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

            <input type="hidden" value={newRow.numeroControl ? String(newRow.numeroControl) : ''} readOnly />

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

            {esSociedad(newRow.tipoTramite) && (
              <TextField
                select
                required
                label="Tipo de sociedad"
                size="small"
                value={getTipoSociedad(newRow.tipoTramite)}
                onChange={(e) => {
                  const v = e.target.value;
                  setNewRow((prev) => {
                    const base = stripTipoSociedad(prev.tipoTramite || 'SOCIEDAD');
                    return { ...prev, tipoTramite: v ? `${base} ${v}` : base };
                  });
                }}
                style={{ minWidth: 180 }}
              >
                <MenuItem value="">— Tipo de sociedad —</MenuItem>
                {TIPOS_SOCIEDAD.map((s) => (
                  <MenuItem key={s} value={s}>{s}</MenuItem>
                ))}
              </TextField>
            )}

            <TextField label="Cliente" size="small" value={newRow.cliente || ''} InputProps={{ readOnly: true }} style={{ minWidth: 200 }} />
            <TextField label="Fecha" size="small" value={newRow.fecha || ''} InputProps={{ readOnly: true }} style={{ minWidth: 140 }} />
            <TextField label="Abogado responsable" size="small" value={newRow.abogado || ''} InputProps={{ readOnly: true }} style={{ minWidth: 220 }} />
          </div>

          {/* Volumen y Folios */}
          <div style={{
            display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start',
            marginTop: 18, paddingTop: 16, borderTop: '1px solid #e3e7ee',
          }}>
            <TextField
              label="Volumen (libro)"
              size="small"
              value={newVolumen}
              onChange={(e) => setNewVolumen(e.target.value)}
              disabled={!volumenEditable}
              title={volumenEditable ? 'Escribe el volumen' : 'Seleccionado automáticamente por el sistema'}
              style={{ minWidth: 170 }}
            />
            <TextField
              type="number"
              label="Folio desde"
              size="small"
              value={newFolioDesde}
              onChange={(e) => {
                const v = e.target.value;
                setNewFolioDesde(v);
                if (!newFolioHasta) setNewFolioHasta(v);
              }}
              style={{ minWidth: 140 }}
            />
            <TextField
              type="number"
              label="Folio hasta"
              size="small"
              value={newFolioHasta}
              onChange={(e) => setNewFolioHasta(e.target.value)}
              style={{ minWidth: 140 }}
            />
            <Button
              variant="outlined"
              onClick={async () => {
                if (!newVolumen) return;
                const sugerido = await suggestNextFolioFor(API, newVolumen);

if (sugerido != null) {
  let s = Number(sugerido);

  // ✅ evita 1 y 2
  if (s < FIRST_USABLE_FOLIO) s = FIRST_USABLE_FOLIO;

  // ✅ si ya no cabe ni siquiera el primer folio utilizable, fuerza aviso
  if (s > LAST_USABLE_FOLIO) {
    return setMsg({
      type: 'warn',
      text: `Este volumen ya no tiene folios utilizables (${FIRST_USABLE_FOLIO}-${LAST_USABLE_FOLIO}). Debe usarse el siguiente volumen.`
    });
  }

  setNewFolioDesde(String(s));
  if (!newFolioHasta) setNewFolioHasta(String(s));
}

              }}
              disabled={!newVolumen}
              style={{ height: 40 }}
            >
              Siguiente disponible
            </Button>
          </div>

          {/* Testamento - Horas */}
          {isTestamentoTipo(newRow.tipoTramite) && (
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <TextField
                label="Hora inicio (HH:mm)"
                size="small"
                placeholder="HH:mm"
                value={newHoraInicio}
                onChange={(e) => setNewHoraInicio(e.target.value)}
                inputProps={{ inputMode: 'numeric', pattern: '[0-2][0-9]:[0-5][0-9]' }}
              />
              <TextField
                label="Hora fin (HH:mm)"
                size="small"
                placeholder="HH:mm"
                value={newHoraFin}
                onChange={(e) => setNewHoraFin(e.target.value)}
                inputProps={{ inputMode: 'numeric', pattern: '[0-2][0-9]:[0-5][0-9]' }}
                helperText="Para validar disponibilidad se usa la hora de inicio"
              />
            </div>
          )}

          {/* Montos del recibo (solo para escrituras / compra venta / protocolización / donación) */}
{isTramiteConMontos(newRow.tipoTramite) && (
  <>
    {/* 🔴 NUEVO: botón para abrir el modal de presupuestos */}
    <div
      style={{
        gridColumn: '1 / -1',
        display: 'flex',
        justifyContent: 'flex-end',
        marginTop: 4,
        marginBottom: 4,
      }}
    >
      <Button
  variant={newRow?.presupuestoId ? "contained" : "outlined"}
  color={newRow?.presupuestoId ? "success" : "primary"}
  size="small"
  onClick={() => openPresupuestoPicker('new')}
>
  {newRow?.presupuestoId ? 'Presupuesto seleccionado' : 'Elegir presupuesto…'}
</Button>
    </div>

    <div
      style={{
        gridColumn: '1 / -1',
        display: 'grid',
        gridTemplateColumns: 'repeat(4, minmax(180px, 1fr))',
        gap: 8,
      }}
    >
      <TextField
  label="Total Impuestos (sistema)"
  type="number"
  size="small"
  value={newRow.totalImpuestos ?? ''}
  InputProps={{ readOnly: true }}
/>
<TextField
  label="Valor Avalúo (sistema)"
  type="number"
  size="small"
  value={newRow.valorAvaluo ?? ''}
  InputProps={{ readOnly: true }}
/>
<TextField
  label="Total Gastos Extra (sistema)"
  type="number"
  size="small"
  value={newRow.totalGastosExtra ?? ''}
  InputProps={{ readOnly: true }}
/>
<TextField
  label="Total Honorarios (sistema)"
  type="number"
  size="small"
  value={newRow.totalHonorarios ?? ''}
  InputProps={{ readOnly: true }}
/>
    </div>
  </>
)}

          {/* Poder: documento Word ya redactado, obligatorio subirlo — la IA
              lo revisa pero no bloquea por el puntaje. */}
          {incluye(newRow.tipoTramite, 'poder') && (
            <div
              style={{
                gridColumn: '1 / -1',
                border: '1px solid #e3e7ee',
                borderRadius: 14,
                padding: 16,
                marginTop: 6,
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
                  <span className="pres-spinner" style={{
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
                        {pct == null ? 'No se pudo calificar' : pct >= 90 ? 'Listo para tomar número' : pct >= 70 ? 'Revisar antes de continuar' : 'Necesita correcciones importantes'}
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
            <Button
              variant="contained"
              onClick={onSaveNew}
              disabled={
                !isNewCoreComplete(newRow) ||
                !isNewFoliosValid(newVolumen, newFolioDesde, newFolioHasta) ||
                !isNewTestamentoValid(newRow?.tipoTramite, newHoraInicio, newHoraFin) ||
                !selectedCliente ||
                (esSociedad(newRow?.tipoTramite) && !getTipoSociedad(newRow?.tipoTramite)) ||
                (isTramiteConMontos(newRow?.tipoTramite) && !newRow?.presupuestoId) ||
                (isTramiteConMontos(newRow?.tipoTramite) && !isNewMoneyComplete(newRow)) ||
                // ⚠️ TEMPORAL (14/10/2026, a pedido del notario): se quitó el
                // bloqueo de "requiere archivo de Poder" aquí, en espejo del
                // mismo candado desactivado en el backend (PODER_DOC_OBLIGATORIO).
                // Para reactivarlo: agregar de nuevo
                // (incluye(newRow.tipoTramite, 'poder') && !poderFile) ||
                poderInspeccionando ||
                savingNew
              }
            >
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
            value={drafts[editingId]?.numeroControl ?? ''}
            onChange={e => onChangeDraft(editingId, 'numeroControl', e.target.value)}
            placeholder="# Control"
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

          {esSociedad(drafts[editingId]?.tipoTramite) && (
            <select
              value={getTipoSociedad(drafts[editingId]?.tipoTramite)}
              onChange={(e) => {
                const v = e.target.value;
                setDrafts((prev) => {
                  const cur = prev[editingId] || {};
                  const base = stripTipoSociedad(cur.tipoTramite || 'SOCIEDAD');
                  return { ...prev, [editingId]: { ...cur, tipoTramite: v ? `${base} ${v}` : base } };
                });
              }}
            >
              <option value="">— Tipo de sociedad —</option>
              {TIPOS_SOCIEDAD.map((s) => (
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

          {/* Volumen y Folios */}
          <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="Volumen (libro)"
              value={drafts[editingId]?.volumen ?? ''}
              readOnly
              disabled
              title="No editable (asignado automáticamente)"
              style={{ minWidth: 160, background: '#f3f4f6', cursor: 'not-allowed' }}
            />
            <input
              type="number"
              placeholder="Folio desde"
              value={drafts[editingId]?.folioDesde ?? ''}
              onChange={editingId === lastEscrituraId ? (e) => onChangeDraft(editingId, 'folioDesde', e.target.value) : undefined}
              readOnly={editingId !== lastEscrituraId}
              disabled={editingId !== lastEscrituraId}
              title={editingId === lastEscrituraId ? 'Editable en la última escritura' : 'Solo editable en la última escritura creada'}
              style={{ minWidth: 140, ...(editingId !== lastEscrituraId ? { background: '#f3f4f6', cursor: 'not-allowed' } : {}) }}
            />
            <input
              type="number"
              placeholder="Folio hasta"
              value={drafts[editingId]?.folioHasta ?? ''}
              onChange={editingId === lastEscrituraId ? (e) => onChangeDraft(editingId, 'folioHasta', e.target.value) : undefined}
              readOnly={editingId !== lastEscrituraId}
              disabled={editingId !== lastEscrituraId}
              title={editingId === lastEscrituraId ? 'Editable en la última escritura' : 'Solo editable en la última escritura creada'}
              style={{ minWidth: 140, ...(editingId !== lastEscrituraId ? { background: '#f3f4f6', cursor: 'not-allowed' } : {}) }}
            />
            {editingId === lastEscrituraId && (
              <Button
                variant="outlined"
                onClick={async () => {
                  const vol = drafts[editingId]?.volumen;
                  const sugerido = await suggestNextFolioFor(API, vol);
                  if (sugerido != null) {
                    let s = Number(sugerido);
                    if (s < FIRST_USABLE_FOLIO) s = FIRST_USABLE_FOLIO;
                    if (s > LAST_USABLE_FOLIO) {
                      return setMsg({ type: 'warn', text: `Este volumen ya no tiene folios utilizables (${FIRST_USABLE_FOLIO}-${LAST_USABLE_FOLIO}). Debe usarse el siguiente volumen.` });
                    }
                    onChangeDraft(editingId, 'folioDesde', String(s));
                    if (!drafts[editingId]?.folioHasta) onChangeDraft(editingId, 'folioHasta', String(s));
                  }
                }}
              >
                Siguiente disponible
              </Button>
            )}
          </div>

          {/* Testamento - Horas */}
          {isTestamentoTipo(drafts[editingId]?.tipoTramite) && (
            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <TextField
                label="Hora inicio (HH:mm)"
                size="small"
                placeholder="HH:mm"
                value={drafts[editingId]?.horaLecturaInicio || ''}
                onChange={(e) => onChangeDraft(editingId, 'horaLecturaInicio', e.target.value)}
                inputProps={{ inputMode: 'numeric', pattern: '[0-2][0-9]:[0-5][0-9]' }}
              />
              <TextField
                label="Hora fin (HH:mm)"
                size="small"
                placeholder="HH:mm"
                value={drafts[editingId]?.horaLecturaFin || ''}
                onChange={(e) => onChangeDraft(editingId, 'horaLecturaFin', e.target.value)}
                inputProps={{ inputMode: 'numeric', pattern: '[0-2][0-9]:[0-5][0-9]' }}
                helperText="Para validar disponibilidad se usa la hora de inicio"
              />
            </div>
          )}

          {/* Montos del recibo (opcionales) */}
          {/* Montos del recibo (solo para escrituras / compra venta / protocolización / donación) */}
{isTramiteConMontos(drafts[editingId]?.tipoTramite) && (
  <>
    <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', marginTop: 4, marginBottom: 4 }}>
      <Button
        variant={drafts[editingId]?.presupuestoId ? 'contained' : 'outlined'}
        color={drafts[editingId]?.presupuestoId ? 'success' : 'primary'}
        size="small"
        onClick={() => openPresupuestoPicker(editingId)}
      >
        {drafts[editingId]?.presupuestoId ? 'Presupuesto seleccionado' : 'Elegir presupuesto…'}
      </Button>
    </div>
    <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'repeat(4, minmax(180px, 1fr))', gap: 8 }}>
      <TextField
  label="Total Impuestos (sistema)"
  type="number"
  size="small"
  value={drafts[editingId]?.totalImpuestos ?? ''}
  InputProps={{ readOnly: true }}
/>
<TextField
  label="Valor Avalúo (sistema)"
  type="number"
  size="small"
  value={drafts[editingId]?.valorAvaluo ?? ''}
  InputProps={{ readOnly: true }}
/>
<TextField
  label="Total Gastos Extra (sistema)"
  type="number"
  size="small"
  value={drafts[editingId]?.totalGastosExtra ?? ''}
  InputProps={{ readOnly: true }}
/>
<TextField
  label="Total Honorarios (sistema)"
  type="number"
  size="small"
  value={drafts[editingId]?.totalHonorarios ?? ''}
  InputProps={{ readOnly: true }}
/>
    </div>
  </>
)}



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
      {/* Alto acotado para que la tabla haga su propio scroll interno: así la
          barra horizontal queda siempre a la vista, sin tener que bajar hasta
          el final de la página para encontrarla. */}
      <div style={{ width: '100%', height: 'calc(100vh - 420px)', minHeight: 360 }}>
        <DataGrid
          rows={visibleRows}
          getRowId={(row) =>
            row?._id ?? row?.id ?? row?.numeroControl ?? `${row?.cliente}-${row?.fecha}`
          }
          columns={columns}
          loading={loading}
          getRowHeight={() => 'auto'} // la fila crece con el textarea
          density="standard"
          pageSizeOptions={[10, 25, 50, 100]}
          initialState={{
            pagination: { paginationModel: { pageSize: 25, page: 0 } },
            sorting: { sortModel: [{ field: 'numeroControl', sort: 'desc' }] }
          }}
          disableRowSelectionOnClick
          getRowClassName={(params) =>
            params?.row?.foliosCancelados?.cancelado
              ? 'row-folios-cancelados'
              : params?.row?.foliosNoEntregados?.marcado ? 'row-folios-no-entregados' : ''
          }
          onRowDoubleClick={(params) => {
            setEstatusRow(params?.row || null);
            setEstatusOpen(true);
          }}
          sx={{
            border: '1px solid #eee',
            // Folios cancelados: todo el renglón en rojo
            '& .row-folios-cancelados': { backgroundColor: '#fdecea' },
            '& .row-folios-cancelados:hover': { backgroundColor: '#fbd5d1' },
            '& .row-folios-cancelados .MuiDataGrid-cell': { color: '#b71c1c', fontWeight: 600 },
            // Folios no entregados: renglón en rojo alarmante (sólido, texto blanco)
            '& .row-folios-no-entregados': { backgroundColor: '#e60000' },
            '& .row-folios-no-entregados:hover': { backgroundColor: '#cc0000' },
            '& .row-folios-no-entregados .MuiDataGrid-cell': { color: '#fff', fontWeight: 700 },
            '& .row-folios-no-entregados .MuiDataGrid-cell a, & .row-folios-no-entregados .MuiDataGrid-cell u': { color: '#fff' },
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
                window.location.href = `${API}/escrituras/${tplRow._id}/poder-documento`;
                closeTplMenu();
              }}
              style={{ fontWeight: 700 }}
            >
              📄 Documento subido (el que se validó al tomar el número)
            </MenuItem>
          )}
          {tplOptions.length > 0
            ? tplOptions.map(p => (
                <MenuItem key={p.id} onClick={() => descargarPlantilla(p.id)}>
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

      {/* Modal Exportar */}
      <Dialog open={exportOpen} onClose={() => setExportOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Exportar escrituras</DialogTitle>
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
        <DialogTitle>Entregar escritura</DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'grid', gap: 12 }}>
            <TextField label="Cliente" size="small" value={deliverRow?.cliente || '—'} InputProps={{ readOnly: true }} />
            <TextField label="Número de control" size="small" value={deliverRow?.numeroControl ?? '—'} InputProps={{ readOnly: true }} />
            <TextField label="Teléfono" size="small" value={deliverPhone} onChange={(e) => setDeliverPhone(e.target.value)} helperText="Para contactar al cliente al momento de entrega" />
            <TextField label="Notas" size="small" multiline minRows={2} value={deliverNotes} onChange={(e) => setDeliverNotes(e.target.value)} />
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDeliver}>Cancelar</Button>
          <Button variant="contained" onClick={confirmDeliver} disabled={deliverLoading || soloLectura}>
            {deliverLoading ? 'Entregando…' : 'Entregar'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Modal: opciones cuando NO hay recibo */}
      <Dialog open={missingOpen} onClose={closeMissing} fullWidth maxWidth="sm">
        <DialogTitle>Esta escritura no tiene recibo</DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'grid', gap: 12 }}>
            <div><b># Control:</b> {missingRow?.numeroControl ?? '—'}</div>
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
            <div><b># Control:</b> {missingRow?.numeroControl ?? '—'} · <b>Cliente:</b> {missingRow?.cliente ?? '—'}</div>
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
                    field: 'controles', headerName: '# Controles vinculados', width: 190,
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
            Vincular a este control
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={justifyOpen} onClose={() => setJustifyOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Justificante: no se ha generado recibo</DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'grid', gap: 12 }}>
            <div><b># Control:</b> {missingRow?.numeroControl ?? '—'}</div>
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
                await axios.post(`${API}/escrituras/${missingRow._id}/justificante`, { motivo: justifyText });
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

      <Dialog
        open={Boolean(cancelFoliosRow)}
        onClose={() => !cancelFoliosSaving && setCancelFoliosRow(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Cancelar folios</DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'grid', gap: 12 }}>
            <div><b># Control:</b> {cancelFoliosRow?.numeroControl ?? '—'}</div>
            <div>
              <b>Volumen / Folios:</b> {cancelFoliosRow?.volumen ?? '—'} · {cancelFoliosRow?.folioDesde ?? '—'} a{' '}
              {cancelFoliosRow?.folioHasta ?? '—'}
            </div>
            <div style={{ fontSize: 13, color: '#666' }}>
              Esto solo marca el renglón en rojo como cancelado; no libera folios ni cambia el volumen.
              No se puede deshacer.
            </div>
            <TextField
              label="Justificación (obligatoria)" size="small" multiline minRows={3} required
              value={cancelFoliosText} onChange={(e) => setCancelFoliosText(e.target.value)}
              placeholder="Ejemplo: Los folios se dañaron / se rompió la hoja / se tomó el número por error."
            />
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCancelFoliosRow(null)} disabled={cancelFoliosSaving}>Volver</Button>
          <Button
            variant="contained"
            color="error"
            disabled={cancelFoliosText.trim().length < 5 || cancelFoliosSaving || soloLectura}
            onClick={async () => {
              if (bloqueadoPorSoloLectura()) return;
              try {
                setCancelFoliosSaving(true);
                await axios.post(`${API}/escrituras/${cancelFoliosRow._id}/cancelar-folios`, {
                  justificacion: cancelFoliosText.trim(),
                });
                setMsg({ type: 'ok', text: `Folios de la escritura #${cancelFoliosRow.numeroControl} cancelados.` });
                setCancelFoliosRow(null);
                setCancelFoliosText('');
                await fetchData();
              } catch (e) {
                setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudieron cancelar los folios' });
              } finally {
                setCancelFoliosSaving(false);
              }
            }}
          >
            {cancelFoliosSaving ? 'Cancelando…' : 'Cancelar folios'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(noEntRow)}
        onClose={() => !noEntSaving && setNoEntRow(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {noEntRow?.foliosNoEntregados?.marcado ? 'Folios ya entregados' : 'Folios no entregados'}
        </DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'grid', gap: 12 }}>
            <div><b># Control:</b> {noEntRow?.numeroControl ?? '—'}</div>
            <div>
              <b>Volumen / Folios:</b> {noEntRow?.volumen ?? '—'} · {noEntRow?.folioDesde ?? '—'} a{' '}
              {noEntRow?.folioHasta ?? '—'}
            </div>
            {noEntRow?.foliosNoEntregados?.marcado ? (
              <div style={{ fontSize: 13, color: '#666' }}>
                Marcada por {noEntRow.foliosNoEntregados.por || '—'}
                {noEntRow.foliosNoEntregados.nota ? ` · Nota: ${noEntRow.foliosNoEntregados.nota}` : ''}.
                Al confirmar se quita la marca porque ya se entregaron los folios.
              </div>
            ) : (
              <>
                <div style={{ fontSize: 13, color: '#666' }}>
                  Solo deja el renglón identificado como pendiente de entrega; no bloquea nada ni cambia el volumen.
                </div>
                <TextField
                  label="Nota (opcional)" size="small" multiline minRows={2}
                  value={noEntText} onChange={(e) => setNoEntText(e.target.value)}
                  inputProps={{ maxLength: 500 }}
                />
              </>
            )}
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNoEntRow(null)} disabled={noEntSaving}>Volver</Button>
          <Button
            variant="contained"
            color={noEntRow?.foliosNoEntregados?.marcado ? 'success' : 'warning'}
            disabled={noEntSaving || soloLectura}
            onClick={async () => {
              if (bloqueadoPorSoloLectura()) return;
              const yaMarcada = Boolean(noEntRow?.foliosNoEntregados?.marcado);
              try {
                setNoEntSaving(true);
                if (yaMarcada) {
                  await axios.delete(`${API}/escrituras/${noEntRow._id}/folios-no-entregados`);
                  setMsg({ type: 'ok', text: `Se quitó la marca de folios no entregados de la escritura #${noEntRow.numeroControl}.` });
                } else {
                  const { data: resp } = await axios.post(`${API}/escrituras/${noEntRow._id}/folios-no-entregados`, { nota: noEntText.trim() });
                  setMsg({
                    type: 'ok',
                    text: `Escritura #${noEntRow.numeroControl} marcada con folios no entregados. ` +
                      (resp?.notificados
                        ? `Se avisó a ${resp.notificados} persona(s) del equipo del abogado responsable.`
                        : 'No se encontró al abogado responsable para avisarle.'),
                  });
                }
                setNoEntRow(null);
                setNoEntText('');
                await fetchData();
              } catch (e) {
                setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo actualizar la marca' });
              } finally {
                setNoEntSaving(false);
              }
            }}
          >
            {noEntSaving ? 'Guardando…' : noEntRow?.foliosNoEntregados?.marcado ? 'Quitar marca' : 'Marcar no entregados'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={justifyViewOpen} onClose={() => setJustifyViewOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Justificante del control</DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'grid', gap: 12 }}>
            <div><b># Control:</b> {justifyViewRow?.numeroControl ?? '—'}</div>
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

      <Dialog
  open={estatusOpen}
  onClose={() => setEstatusOpen(false)}
  fullWidth
  maxWidth="lg"
>
  <DialogTitle>
    Estatus de escritura {estatusRow?.numeroControl ? `#${estatusRow.numeroControl}` : ''}
  </DialogTitle>

  <DialogContent dividers>
  {estatusRow?._id ? (
    <EscrituraEstatus
      escrituraId={estatusRow._id}
      row={estatusRow}
      onClose={() => setEstatusOpen(false)}
    />
  ) : (
    <div style={{ padding: 8 }}>No hay ID de escritura.</div>
  )}
</DialogContent>
<DialogActions>
  <Button onClick={() => setEstatusOpen(false)}>Cerrar</Button>
</DialogActions>
</Dialog>

      {/* Expediente PLD (MVP) */}
      <Dialog
        open={pldOpen}
        onClose={() => setPldOpen(false)}
        fullWidth
        maxWidth="xl"
      >
        <DialogTitle>Expediente PLD</DialogTitle>
        <DialogContent dividers>
          {pldRow?._id ? (
            <ExpedientePLD
              escrituraId={pldRow._id}
              row={pldRow}
              onClose={() => setPldOpen(false)}
            />
          ) : (
            <div style={{ padding: 8 }}>No hay ID de escritura.</div>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPldOpen(false)}>Cerrar</Button>
        </DialogActions>
      </Dialog>

      {/* Modal: seleccionar presupuesto para llenar montos */}
      <Dialog open={presupOpen} onClose={closePresupuestoPicker} fullWidth maxWidth="md">
        <DialogTitle>Seleccionar presupuesto</DialogTitle>
        <DialogContent dividers>

          <TextField
            fullWidth
            size="small"
            placeholder="Buscar por nombre del cliente, descripción o fecha…"
            value={presupQ}
            onChange={(e) => setPresupQ(e.target.value)}
          />


          {presupLoading ? (
            <div style={{ padding: 16 }}>Cargando presupuestos…</div>
          ) : filteredPresupRows.length === 0 ? (
            <div style={{ padding: 16 }}>No se encontraron presupuestos.</div>
          ) : (
            <div style={{ width: '100%' }}>
              <DataGrid
                rows={filteredPresupRows}
                getRowId={(r) => r.id}
                autoHeight
                loading={presupLoading}
                pageSizeOptions={[5, 10, 25]}
                initialState={{
                  pagination: { paginationModel: { pageSize: 10, page: 0 } },
                  sorting: { sortModel: [{ field: 'fecha', sort: 'desc' }] },
                }}
                columns={[
  {
    field: 'fecha',
    headerName: 'Fecha',
    width: 130,
    
  },
  {
    field: 'clienteNombre',
    headerName: 'Cliente',
    width: 200,

  },
  {
    field: 'responsable',
    headerName: 'Creado por',
    width: 180,
  },
  {
    field: 'descripcion',
    headerName: 'Descripción',
    flex: 1,
    minWidth: 220,
   
  },
  {
    field: 'totalImpuestos',
    headerName: 'Impuestos',
    width: 120,
    
    renderCell: (p) => `$ ${fmtMoney(p.value)}`,
  },
  {
    field: 'valorAvaluo',
    headerName: 'Avalúo',
    width: 120,
   
    renderCell: (p) => `$ ${fmtMoney(p.value)}`,
  },
  {
    field: 'totalGastosExtra',
    headerName: 'Gastos extra',
    width: 130,
   
    renderCell: (p) => `$ ${fmtMoney(p.value)}`,
  },
  {
    field: 'totalHonorarios',
    headerName: 'Honorarios',
    width: 130,
    
    renderCell: (p) => `$ ${fmtMoney(p.value)}`,
  },
  {
    field: 'pick',
    headerName: 'Usar',
    width: 120,
    sortable: false,
    filterable: false,
    renderCell: (params) => (
      <Button
        variant="contained"
        size="small"
        onClick={() => applyPresupuestoToTarget(params.row)}
      >
        Usar
      </Button>
    ),
  },
]}


                disableRowSelectionOnClick
                onRowDoubleClick={(params) => applyPresupuestoToTarget(params.row)}
              />
            </div>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closePresupuestoPicker}>Cerrar</Button>
        </DialogActions>
      </Dialog>


    </div>
  );
}
