// src/components/EscrituraEstatus.jsx
import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  Button,
  TextField,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  Checkbox,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';

import { useAuth } from '../auth/AuthContext';
import PagoOperacion from './PagoOperacion';
// Punto de entrada al Expediente PLD desde el ciclo de vida de la Escritura
// (nueva arquitectura: el PLD deja de ser un módulo aparte). Componente
// reutilizado tal cual, sin cambios — solo cambia desde dónde se invoca.
import ExpedientePLD from './pld/ExpedientePLD';
import ExpedienteDigital from './ExpedienteDigital';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010';

const DOCS_LEFT = [
  ['escriturasAntecedente', 'Escrituras (antecedente)'],
  ['identificacion', 'Identificación'],
  ['curp', 'CURP'],
  ['actaNacimiento', 'Acta de nacimiento'],
  ['actaMatrimonio', 'Acta de matrimonio'],
  ['constSitFiscal', 'Const. Sit. Fiscal'],
  ['planoYAvaluo', 'Plano y avalúo'],
  ['zonificacion', 'Zonificación'],
];

const DOCS_RIGHT = [
  ['predial', 'Predial'],
  ['agua', 'Agua'],
  ['luz', 'Luz'],
  ['poder', 'Poder'],
  ['constanciasJudiciales', 'Constancias judiciales'],
  ['subdivision', 'Subdivisión'],
  ['oficial', 'Oficial'],
  ['otros', 'Otros'],
];

// Cada casilla de "Documentación" corresponde a una categoría del expediente digital.
// Si en el expediente (del trámite o general del cliente) hay un documento vigente de esa
// categoría, la casilla se marca sola.
const CATEGORIA_EXPEDIENTE = {
  escriturasAntecedente: 'Escrituras (antecedente)',
  identificacion: 'Identificación',
  curp: 'CURP',
  actaNacimiento: 'Acta de nacimiento',
  actaMatrimonio: 'Acta de matrimonio',
  constSitFiscal: 'Const. Sit. Fiscal',
  planoYAvaluo: 'Plano y avalúo',
  zonificacion: 'Zonificación',
  predial: 'Predial',
  agua: 'Agua',
  luz: 'Luz',
  poder: 'Poder',
  constanciasJudiciales: 'Constancias judiciales',
  subdivision: 'Subdivisión',
  oficial: 'Oficial',
  otros: 'Otros',
};

const fmtDate = (d) => {
  if (!d) return '';
  try {
    return String(d).slice(0, 10);
  } catch {
    return '';
  }
};

const fmtDateTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('es-MX', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const currency = (n) => {
  const num = Number(n);
  if (Number.isNaN(num)) return '';
  return num.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
};

// ======================
// ✅ Listas (comentarios / doc faltante) guardadas como JSON string
// - Si el campo es JSON: [{id,text,createdAt,by}, ...]
// - Si es texto viejo: se parte por líneas
// ======================
const parseListField = (raw) => {
  if (!raw) return [];
  const s = String(raw).trim();
  if (!s) return [];

  try {
    const arr = JSON.parse(s);
    if (Array.isArray(arr)) {
      return arr
        .filter(Boolean)
        .map((c) => ({
          id: c?.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
          text: String(c?.text || c || '').trim(),
          createdAt: c?.createdAt || null,
          by: c?.by || '',
        }))
        .filter((c) => c.text);
    }
  } catch {
    // formato viejo
  }

  return s
    .split('\n')
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => ({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      text: t,
      createdAt: null,
      by: '',
    }));
};

const serializeListField = (arr) => JSON.stringify(Array.isArray(arr) ? arr : []);

export default function EscrituraEstatus({ escrituraId, onClose }) {
  const { user } = useAuth();

  // ✅ Solo ADMIN y RECEPCION pueden ver/usar "Adjuntar recibos"
  const canAttachRecibos = useMemo(() => {
    const roles = []
      .concat(user?.roles || [])
      .concat(user?.rol || [])
      .concat(user?.role || [])
      .filter(Boolean)
      .map((r) => String(r).toUpperCase());
    return roles.includes('ADMIN') || roles.includes('RECEPCION');
  }, [user]);

  // ✅ "Cambiar presupuesto" — solo ADMIN
  const isAdmin = useMemo(() => {
    const roles = []
      .concat(user?.roles || [])
      .concat(user?.rol || [])
      .concat(user?.role || [])
      .filter(Boolean)
      .map((r) => String(r).toUpperCase());
    return roles.includes('ADMIN');
  }, [user]);

  const [row, setRow] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  // Toggle Información notarial <-> Expediente PLD, dentro del mismo Dialog
  // (mismo escrituraId/row real, sin escrituras de prueba ni ruta nueva).
  const [pldOpen, setPldOpen] = useState(false);

  // cliente
  const [clienteNombre, setClienteNombre] = useState('');
  const [clienteTelefono, setClienteTelefono] = useState('');

  // recibos
  const [recibos, setRecibos] = useState([]);
  const [loadingRecibos, setLoadingRecibos] = useState(false);

  // pdf viewer
  const [openPdf, setOpenPdf] = useState(false);
  const [pdfRecibo, setPdfRecibo] = useState(null);

  // adjuntar recibos
  const [openAttach, setOpenAttach] = useState(false);
  const [attachQuery, setAttachQuery] = useState('');
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [listItems, setListItems] = useState([]);
  const [listPage, setListPage] = useState(1);
  const [listHasMore, setListHasMore] = useState(true);
  const [selectedIds, setSelectedIds] = useState([]);
  const [attaching, setAttaching] = useState(false);

  // ✅ Comentarios
  const [comentariosList, setComentariosList] = useState([]);
  const [comentarioInput, setComentarioInput] = useState('');

  // ✅ Documentación faltante
  const [faltanteList, setFaltanteList] = useState([]);
  const [faltanteInput, setFaltanteInput] = useState('');

  // ✅ Cambiar presupuesto (solo ADMIN, misma contraseña maestra que en
  // Presupuestos) — dos pasos: confirmar contraseña, luego elegir presupuesto.
  const [cpOpen, setCpOpen] = useState(false);
  const [cpStep, setCpStep] = useState('password'); // 'password' | 'elegir'
  const [cpPassword, setCpPassword] = useState('');
  const [cpPasswordError, setCpPasswordError] = useState('');
  const [cpLoadingList, setCpLoadingList] = useState(false);
  const [cpListError, setCpListError] = useState('');
  const [cpPresupuestos, setCpPresupuestos] = useState([]);
  const [cpQuery, setCpQuery] = useState('');
  const [cpSelectedId, setCpSelectedId] = useState('');
  const [cpMotivo, setCpMotivo] = useState('');
  const [cpSaving, setCpSaving] = useState(false);
  const [cpError, setCpError] = useState('');

  const CP_MASTER = 'Not17cdj'; // misma contraseña que "Cargar" en Presupuestos

  const openCambiarPresupuesto = () => {
    setCpStep('password');
    setCpPassword('');
    setCpPasswordError('');
    setCpSelectedId('');
    setCpMotivo('');
    setCpError('');
    setCpOpen(true);
  };

  const closeCambiarPresupuesto = () => {
    if (cpSaving) return;
    setCpOpen(false);
  };

  const confirmarPasswordCp = async () => {
    if (cpPassword !== CP_MASTER) {
      setCpPasswordError('Contraseña incorrecta');
      return;
    }
    setCpPasswordError('');
    setCpStep('elegir');
    setCpLoadingList(true);
    setCpListError('');
    try {
      const { data } = await axios.get(`${API}/escrituras/presupuestos`);
      setCpPresupuestos(Array.isArray(data) ? data : []);
    } catch (e) {
      setCpListError(e?.response?.data?.mensaje || 'No se pudo cargar la lista de presupuestos');
      setCpPresupuestos([]);
    } finally {
      setCpLoadingList(false);
    }
  };

  const cpPresupuestosFiltrados = useMemo(() => {
    const q = cpQuery.trim().toLowerCase();
    if (!q) return cpPresupuestos;
    return cpPresupuestos.filter((p) =>
      String(p.clienteNombre || '').toLowerCase().includes(q) ||
      String(p._id || '').toLowerCase().includes(q) ||
      String(p.tipoTramite || '').toLowerCase().includes(q)
    );
  }, [cpPresupuestos, cpQuery]);

  const confirmarCambioPresupuesto = async () => {
    if (!cpSelectedId) {
      setCpError('Selecciona un presupuesto.');
      return;
    }
    if (!cpMotivo.trim()) {
      setCpError('Indica el motivo del cambio.');
      return;
    }
    try {
      setCpSaving(true);
      setCpError('');
      const { data } = await axios.patch(`${API}/escrituras/${row._id}/presupuesto`, {
        presupuestoId: cpSelectedId,
        motivo: cpMotivo.trim(),
      });
      if (data?.data) setRow(data.data);
      setCpOpen(false);
    } catch (e) {
      setCpError(e?.response?.data?.mensaje || 'No se pudo cambiar el presupuesto');
    } finally {
      setCpSaving(false);
    }
  };

  const documentos = row?.documentos || {};

  const money = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  const isCancelado = (r) => /cancel/i.test(String(r?.estatus || r?.status || ''));

  const resumenPagos = useMemo(() => {
    const honorarios = money(row?.totalHonorarios);
    const impuestos = money(row?.totalImpuestos);
    const extras = money(row?.totalGastosExtra);

    const totalEscritura = honorarios + impuestos + extras;

    const pagado = (recibos || []).reduce((acc, r) => {
      if (isCancelado(r)) return acc;
      const monto = money(r?.total ?? r?.monto ?? r?.importeTotal ?? r?.totalPagado);
      return acc + monto;
    }, 0);

    const saldo = totalEscritura - pagado;

    return { honorarios, impuestos, extras, totalEscritura, pagado, saldo };
  }, [row, recibos]);

  // Cuántos documentos vigentes hay en el expediente digital por categoría.
  const [cobertura, setCobertura] = useState({});
  const enExpediente = (k) => Number(cobertura?.[CATEGORIA_EXPEDIENTE[k]] || 0);

  const totals = useMemo(() => {
    const keys = [...DOCS_LEFT, ...DOCS_RIGHT].map(([k]) => k);
    const done = keys.filter((k) => Boolean(documentos?.[k]) || Number(cobertura?.[CATEGORIA_EXPEDIENTE[k]] || 0) > 0).length;
    return { total: keys.length, done, pending: keys.length - done };
  }, [documentos, cobertura]);

  // Los roles que no ven el bloque "Expediente digital" también necesitan la cobertura
  // para que la lista se marque sola; si no tienen acceso, se queda solo con lo manual.
  const veExpedienteDigital = ['ADMIN', 'ABOGADO', 'ASISTENTE'].includes(String(user?.role || '').toUpperCase());
  useEffect(() => {
    if (veExpedienteDigital || row?.numeroControl == null) return;
    let vivo = true;
    axios.get(`${API}/expediente-digital/${row.numeroControl}`, { params: { tipo: 'Escritura' } })
      .then(({ data }) => { if (vivo) setCobertura(data?.cobertura || {}); })
      .catch(() => { if (vivo) setCobertura({}); });
    return () => { vivo = false; };
  }, [veExpedienteDigital, row?.numeroControl]);

  const loadCliente = async () => {
    setClienteNombre('');
    setClienteTelefono('');
    if (!escrituraId) return;

    try {
      const { data } = await axios.get(`${API}/escrituras/${escrituraId}/entrega-info`);
      setClienteNombre(data?.clienteNombre || '');
      setClienteTelefono(data?.telefono || '');
    } catch {
      setClienteNombre('');
      setClienteTelefono('');
    }
  };

  // ✅ Historial: directos (control) + vinculados (ReciboLink)
  const loadRecibos = async (numeroControl) => {
    setRecibos([]);
    if (!numeroControl) return;

    setLoadingRecibos(true);
    try {
      const [directRes, linkedRes] = await Promise.all([
        axios.get(`${API}/recibos/escrituras/${encodeURIComponent(numeroControl)}/history`),
        axios.get(`${API}/recibos/links/by-control/${encodeURIComponent(numeroControl)}`),
      ]);

      const directItems = directRes?.data?.data?.items || [];
      const linkedItems = linkedRes?.data?.data || [];

      const linkedRows = (Array.isArray(linkedItems) ? linkedItems : []).map((r) => ({
        _id: r._id,
        numeroRecibo: String(r._id || '').slice(-4).toUpperCase(),
        fecha: r.fecha || r.createdAt,
        recibiDe: r.recibiDe,
        abogado: r.abogado,
        concepto: r.concepto,
        totalTramite: Number(r.totalTramite || 0),
        totalPagado: Number(r.totalPagado || 0),
        total: Number((r.total ?? r.totalPagado) || 0),
        estatus: r.estatus || 'Activo',
        pdfUrl: `/recibos/${r._id}/pdf`,
        _linked: true,
      }));

      const map = new Map();
      (Array.isArray(directItems) ? directItems : []).forEach((r) => map.set(String(r._id), r));
      linkedRows.forEach((r) => {
        const k = String(r._id);
        if (!map.has(k)) map.set(k, r);
      });

      const merged = Array.from(map.values()).sort((a, b) => {
        const da = new Date(a?.fecha || a?.createdAt || 0).getTime();
        const db = new Date(b?.fecha || b?.createdAt || 0).getTime();
        return da - db;
      });

      setRecibos(merged);
    } catch {
      setRecibos([]);
    } finally {
      setLoadingRecibos(false);
    }
  };

  const load = async () => {
    if (!escrituraId) return;
    setLoading(true);

    try {
      const { data } = await axios.get(`${API}/escrituras/${escrituraId}`);

      const safe = {
        ...data,
        documentos: data?.documentos || {},
        comentariosEstatus: data?.comentariosEstatus || '',
        documentacionFaltante: data?.documentacionFaltante || '',
        fechaEnvioNTD: data?.fechaEnvioNTD ? String(data.fechaEnvioNTD).slice(0, 10) : '',
      };

      setRow(safe);

      setComentariosList(parseListField(safe.comentariosEstatus));
      setComentarioInput('');

      setFaltanteList(parseListField(safe.documentacionFaltante));
      setFaltanteInput('');

      await loadCliente();
      await loadRecibos(safe?.numeroControl);
    } catch {
      setRow(null);
      setClienteNombre('');
      setClienteTelefono('');
      setRecibos([]);
      setComentariosList([]);
      setComentarioInput('');
      setFaltanteList([]);
      setFaltanteInput('');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, [escrituraId]);

  const toggleDoc = (key) => {
    setRow((prev) => ({
      ...(prev || {}),
      documentos: { ...(prev?.documentos || {}), [key]: !prev?.documentos?.[key] },
    }));
  };

  const who = user?.nombre || user?.name || user?.username || '';

  // ✅ Comentarios handlers
  const addComentario = () => {
    const t = String(comentarioInput || '').trim();
    if (!t) return;

    const item = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      text: t,
      createdAt: new Date().toISOString(),
      by: who,
    };

    setComentariosList((prev) => [item, ...(prev || [])]);
    setComentarioInput('');
  };

  const deleteComentario = (id) => {
    setComentariosList((prev) => (prev || []).filter((c) => String(c.id) !== String(id)));
  };

  // ✅ Faltante handlers
  const addFaltante = () => {
    const t = String(faltanteInput || '').trim();
    if (!t) return;

    const item = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      text: t,
      createdAt: new Date().toISOString(),
      by: who,
    };

    setFaltanteList((prev) => [item, ...(prev || [])]);
    setFaltanteInput('');
  };

  const deleteFaltante = (id) => {
    setFaltanteList((prev) => (prev || []).filter((c) => String(c.id) !== String(id)));
  };

  const save = async () => {
    if (!row?._id) return;
    setSaving(true);
    try {
      await axios.put(`${API}/escrituras/${row._id}`, {
        documentos: row.documentos,
        comentariosEstatus: serializeListField(comentariosList),
        documentacionFaltante: serializeListField(faltanteList),
        fechaEnvioNTD: row.fechaEnvioNTD || null,
        canalAtencion: row.canalAtencion || '',
      });
      await load();
    } catch (error) {
      console.error('Error al guardar estatus de escritura:', error);
      alert('❌ No se pudo guardar. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  // ✅ PDF
  const getPdfUrl = (recibo) => `${API}/recibos/${recibo._id}/pdf`;

  const verPdf = (recibo) => {
    setPdfRecibo(recibo);
    setOpenPdf(true);
  };

  const abrirEnNueva = () => {
    if (!pdfRecibo) return;
    window.open(getPdfUrl(pdfRecibo), '_blank', 'noopener,noreferrer');
  };

  // =============================
  // Adjuntar recibos
  // =============================
  const LIST_RECIBOS_ENDPOINT = ({ q, page, limit }) => {
    const params = new URLSearchParams();
    params.set('page', String(page || 1));
    params.set('limit', String(limit || 25));
    if (q && String(q).trim()) params.set('q', String(q).trim());
    return `${API}/recibos?${params.toString()}`;
  };

  const LINK_ENDPOINT = `${API}/recibos/link`; // POST { reciboId, control }

  const linkedIdSet = useMemo(() => {
    const set = new Set();
    (recibos || []).forEach((r) => {
      if (r?._id) set.add(String(r._id));
    });
    return set;
  }, [recibos]);

  const resetAttachModal = () => {
    setAttachQuery('');
    setListItems([]);
    setListPage(1);
    setListHasMore(true);
    setSelectedIds([]);
    setListError('');
    setListLoading(false);
    setAttaching(false);
  };

  const fetchRecibosList = async ({ reset = false } = {}) => {
    if (!canAttachRecibos) return;

    const nextPage = reset ? 1 : listPage;
    const limit = 25;
    if (!reset && !listHasMore) return;

    setListLoading(true);
    setListError('');
    try {
      const { data } = await axios.get(LIST_RECIBOS_ENDPOINT({ q: attachQuery, page: nextPage, limit }));

      const items = Array.isArray(data?.items) ? data.items : [];
      const total = Number(data?.total || 0);

      const normalized = items.map((r) => ({
        ...r,
        _id: r?._id,
        folio: r?.numeroRecibo || String(r?._id || '').slice(-4).toUpperCase(),
        cliente: r?.recibiDe || '',
        total: Number(r?.total ?? r?.totalPagado ?? 0),
      }));

      const merged = reset ? normalized : [...listItems, ...normalized];
      setListItems(merged);

      const loadedCount = merged.length;
      setListHasMore(total ? loadedCount < total : items.length === limit);
      setListPage(nextPage + 1);
    } catch (e) {
      setListError(e?.response?.data?.msg || 'No se pudo cargar la lista de recibos.');
      if (reset) {
        setListItems([]);
        setListHasMore(false);
      }
    } finally {
      setListLoading(false);
    }
  };

  const openAttachModal = async () => {
    if (!canAttachRecibos) return;
    setOpenAttach(true);
    resetAttachModal();
    setTimeout(() => fetchRecibosList({ reset: true }), 0);
  };

  const closeAttachModal = () => {
    setOpenAttach(false);
    resetAttachModal();
  };

  useEffect(() => {
    if (!openAttach) return;
    if (!canAttachRecibos) return;

    const t = setTimeout(() => {
      setListPage(1);
      setListHasMore(true);
      setSelectedIds([]);
      fetchRecibosList({ reset: true });
    }, 350);

    return () => clearTimeout(t);
    // eslint-disable-next-line
  }, [attachQuery, openAttach, canAttachRecibos]);

  const toggleSelect = (id) => {
    const sid = String(id);
    setSelectedIds((prev) => {
      const has = prev.includes(sid);
      if (has) return prev.filter((x) => x !== sid);
      return [...prev, sid];
    });
  };

  const clearSelection = () => setSelectedIds([]);

  const selectAllVisible = () => {
    const control = Number(row?.numeroControl);
    const eligible = (listItems || [])
      .filter((r) => r?._id)
      .filter((r) => {
        const isSameControlDirect = Number(r?.control) === control;
        const isAlreadyInHistory = linkedIdSet.has(String(r._id));
        return !isSameControlDirect && !isAlreadyInHistory;
      })
      .map((r) => String(r._id));

    setSelectedIds((prev) => {
      const set = new Set(prev);
      eligible.forEach((id) => set.add(id));
      return Array.from(set);
    });
  };

  const attachSelected = async () => {
    const control = Number(row?.numeroControl);
    const ids = (selectedIds || []).filter(Boolean);

    if (!canAttachRecibos) return;
    if (!Number.isFinite(control)) return setListError('No hay número de control válido.');
    if (!ids.length) return setListError('Selecciona al menos un recibo.');

    setAttaching(true);
    setListError('');
    try {
      for (const reciboId of ids) {
        await axios.post(LINK_ENDPOINT, { reciboId, control });
      }
      closeAttachModal();
      await loadRecibos(control);
    } catch (e) {
      const msg = e?.response?.data?.msg || 'No se pudieron adjuntar los recibos.';
      setListError(msg);
    } finally {
      setAttaching(false);
    }
  };

  const folioOf = (r) => r?.folio || r?.numeroRecibo || String(r?._id || '').slice(-4).toUpperCase();
  const clienteOf = (r) => r?.cliente || r?.recibiDe || '';
  const conceptoOf = (r) => r?.concepto || r?.descripcion || r?.tipo || r?.motivo || '—';
  const totalOf = (r) => Number(r?.total ?? r?.totalPagado ?? r?.monto ?? r?.importeTotal ?? 0);

  if (!escrituraId) return <div style={{ padding: 16 }}>No hay ID de escritura.</div>;
  // al recargar la misma escritura no se desmonta, para no perder lo no guardado
  if (loading && String(row?._id) !== String(escrituraId)) return <div style={{ padding: 16 }}>Cargando…</div>;
  if (!row) return <div style={{ padding: 16 }}>No se pudo cargar la escritura.</div>;

  // Expediente PLD de ESTA escritura real (row.numeroControl ya cargado
  // arriba) — mismo componente ExpedientePLD sin ningún cambio, "Volver"
  // regresa aquí (setPldOpen(false)) en vez de cerrar el Dialog completo.
  if (pldOpen) {
    return (
      <div style={{ padding: 16, maxWidth: 1300, margin: '0 auto' }}>
        <ExpedientePLD row={row} onClose={() => setPldOpen(false)} />
      </div>
    );
  }

  return (
    <div style={{ padding: 16, maxWidth: 1100, margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>Estatus — Escritura #{row.numeroControl ?? '—'}</h2>

        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="outlined" color="secondary" onClick={() => setPldOpen(true)}>
            Cumplimiento PLD
          </Button>
          <Button variant="outlined" onClick={onClose}>Cerrar</Button>
          <Button variant="contained" onClick={save} disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar'}
          </Button>
        </div>
      </div>

      {/* Datos generales */}
      <div style={{ marginTop: 12, padding: 12, border: '1px solid #eee', borderRadius: 10 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
          <div><b>Fecha:</b> {row.fecha ? fmtDate(row.fecha) : '—'}</div>
          <div><b>Abogado:</b> {row.abogado || '—'}</div>
          <div>
            <b>Cliente:</b> {row.cliente || '—'}
            <div style={{ fontSize: 12, color: '#555', marginTop: 2 }}>
              <b>Teléfono:</b> {clienteTelefono || '—'}
            </div>
          </div>
        </div>

        <div style={{ marginTop: 10 }}>
          <b>Documentación:</b> {totals.done}/{totals.total} · Pendientes: {totals.pending}
        </div>
      </div>

      {/* Documentación */}
      <div style={{ marginTop: 12, padding: 12, border: '1px solid #eee', borderRadius: 10 }}>
        <h3 style={{ marginTop: 0 }}>Documentación</h3>
        <div style={{ fontSize: 12, color: '#666', marginBottom: 6 }}>
          Se marca sola con lo que hay en el expediente digital. Lo que no esté escaneado se puede marcar a mano.
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {[DOCS_LEFT, DOCS_RIGHT].map((columna, i) => (
            <div key={i}>
              {columna.map(([k, label]) => {
                const n = enExpediente(k);
                return (
                  <label key={k} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 0' }}>
                    <input
                      type="checkbox"
                      checked={n > 0 || !!documentos[k]}
                      disabled={n > 0}
                      onChange={() => toggleDoc(k)}
                    />
                    <span>{label}</span>
                    {n > 0 && (
                      <span style={{ fontSize: 12, color: '#2e7d32' }} title="Hay un documento vigente en el expediente digital">
                        ✔ En expediente{n > 1 ? ` (${n})` : ''}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          ))}
        </div>

        {/* Documentación faltante */}
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <TextField
              label="Documentación faltante (agrega uno por uno)"
              multiline
              minRows={2}
              fullWidth
              value={faltanteInput}
              onChange={(e) => setFaltanteInput(e.target.value)}
              placeholder="Ej: INE comprador, predial actualizado, agua, etc."
            />
            <Button
              variant="contained"
              onClick={addFaltante}
              disabled={!String(faltanteInput || '').trim()}
              style={{ height: 40, marginTop: 6 }}
            >
              Agregar
            </Button>
          </div>

          <div style={{ marginTop: 10 }}>
            {(faltanteList || []).length === 0 ? (
              <span style={{ fontSize: 12, color: '#666' }}>No hay documentación faltante registrada.</span>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {faltanteList.map((c) => (
                  <li key={c.id} style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 600 }}>{c.text}</div>
                        <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>
                          {fmtDateTime(c.createdAt) || '—'}
                          {c.by ? ` · ${c.by}` : ''}
                        </div>
                      </div>
                      <IconButton size="small" onClick={() => deleteFaltante(c.id)} title="Eliminar">
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Expediente digital (escaneos + historial) */}
      {row.numeroControl != null && veExpedienteDigital && (
        <ExpedienteDigital control={row.numeroControl} onCobertura={setCobertura} />
      )}

      {/* Historial de recibos */}
      <div style={{ marginTop: 12, padding: 12, border: '1px solid #eee', borderRadius: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <h3 style={{ margin: 0 }}>
            Historial de recibos (Control {row?.numeroControl ?? '—'})
          </h3>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {loadingRecibos ? <span style={{ fontSize: 12, color: '#666' }}>Cargando…</span> : null}

            {row?.presupuestoId && (
              <Button
                variant="outlined"
                size="small"
                color="secondary"
                onClick={() => window.open(`${API}/presupuestos/${row.presupuestoId}/pdf`, '_blank')}
              >
                Ver presupuesto
              </Button>
            )}

            {isAdmin && (
              <Button
                variant="outlined"
                size="small"
                color="warning"
                onClick={openCambiarPresupuesto}
              >
                Cambiar presupuesto
              </Button>
            )}

            {canAttachRecibos ? (
              <Button variant="outlined" size="small" onClick={openAttachModal}>
                Adjuntar recibos
              </Button>
            ) : null}

            <Button variant="outlined" size="small" onClick={() => loadRecibos(row?.numeroControl)}>
              Refrescar
            </Button>
          </div>
        </div>

        {/* Resumen */}
        <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          <div style={{ padding: 10, border: '1px solid #eee', borderRadius: 10 }}>
            <div style={{ fontSize: 12, color: '#666' }}>Total escritura</div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>{currency(resumenPagos.totalEscritura)}</div>
            <div style={{ marginTop: 6, fontSize: 12, color: '#666' }}>
              Honorarios: {currency(resumenPagos.honorarios)}<br />
              Impuestos: {currency(resumenPagos.impuestos)}<br />
              Extras: {currency(resumenPagos.extras)}
            </div>
          </div>

          <div style={{ padding: 10, border: '1px solid #eee', borderRadius: 10 }}>
            <div style={{ fontSize: 12, color: '#666' }}>Abonos / Pagado</div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>{currency(resumenPagos.pagado)}</div>
            <div style={{ marginTop: 6, fontSize: 12, color: '#666' }}>(Suma de recibos no cancelados)</div>
          </div>

          <div style={{ padding: 10, border: '1px solid #eee', borderRadius: 10 }}>
            <div style={{ fontSize: 12, color: '#666' }}>Saldo / Debe</div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>{currency(resumenPagos.saldo)}</div>
            <div style={{ marginTop: 6, fontSize: 12, color: '#666' }}>Total − Pagado</div>
          </div>
        </div>

        <div style={{ marginTop: 10 }}>
          {(!recibos || recibos.length === 0) ? (
            <div style={{ color: '#666', fontSize: 14 }}>No hay recibos para esta escritura.</div>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell><b>Recibo</b></TableCell>
                  <TableCell><b>Fecha</b></TableCell>
                  <TableCell><b>Concepto</b></TableCell>
                  <TableCell align="right"><b>Total</b></TableCell>
                  <TableCell><b>Estatus</b></TableCell>
                  <TableCell align="right"><b>PDF</b></TableCell>
                </TableRow>
              </TableHead>

              <TableBody>
                {recibos.map((r, idx) => {
                  const folio = r?.folio || r?.numeroRecibo || `#${idx + 1}`;
                  const fecha = fmtDate(r?.fecha || r?.createdAt);
                  const concepto = r?.concepto || r?.descripcion || r?.tipo || r?.motivo || '—';
                  const total = currency(r?.total || r?.monto || r?.importeTotal || r?.totalPagado);
                  const estatus = (r?.estatus || r?.status || '').toString() || '—';
                  const isCancel = /cancel/i.test(estatus);

                  return (
                    <TableRow
                      key={r?._id || `${folio}-${idx}`}
                      hover
                      style={{ cursor: 'pointer' }}
                      onClick={() => verPdf(r)}
                    >
                      <TableCell>
                        {folio}
                        {r?._linked ? (
                          <span style={{ marginLeft: 8, fontSize: 12, color: '#666' }}>(Vinculado)</span>
                        ) : null}
                      </TableCell>
                      <TableCell>{fecha || '—'}</TableCell>
                      <TableCell>{concepto}</TableCell>
                      <TableCell align="right">{total || '—'}</TableCell>
                      <TableCell>
                        <Chip size="small" label={estatus} variant={isCancel ? 'outlined' : 'filled'} />
                      </TableCell>

                      <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                        <Button size="small" variant="outlined" onClick={() => verPdf(r)}>
                          Ver PDF
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </div>

      {/* Prevención de lavado: operación */}
      <div style={{ marginTop: 12, padding: 12, border: '1px solid #eee', borderRadius: 10 }}>
        <h3 style={{ marginTop: 0 }}>Pago de la operación y canal</h3>
        <p style={{ marginTop: 0, fontSize: 13, color: '#555' }}>Cómo se pagó el acto (por ejemplo, el precio de la compraventa). Los pagos a la notaría se capturan en cada recibo.</p>
        <PagoOperacion escrituraId={row._id} />
        <label style={{ fontSize: 14 }}>
          Canal de atención{' '}
          <select value={row.canalAtencion || ''} onChange={(e) => setRow((p) => ({ ...p, canalAtencion: e.target.value }))}>
            <option value="">Sin capturar</option>
            <option value="PRESENCIAL">Presencial</option>
            <option value="REPRESENTANTE">Por medio de representante o apoderado</option>
            <option value="A_DISTANCIA">A distancia</option>
          </select>
        </label>
      </div>

      {/* Notas */}
      <div style={{ marginTop: 12, padding: 12, border: '1px solid #eee', borderRadius: 10 }}>
        <h3 style={{ marginTop: 0 }}>Notas</h3>

        <div style={{ marginTop: 6, display: 'grid', gridTemplateColumns: '260px 1fr', gap: 10, alignItems: 'center' }}>
          <TextField
            label="Fecha envío NTD"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            value={row.fechaEnvioNTD || ''}
            onChange={(e) => setRow((p) => ({ ...p, fechaEnvioNTD: e.target.value }))}
          />
          <div />
        </div>

        {/* Comentarios */}
        <div style={{ marginTop: 10 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <TextField
              label="Comentario (agrega uno por uno)"
              multiline
              minRows={2}
              fullWidth
              value={comentarioInput}
              onChange={(e) => setComentarioInput(e.target.value)}
              placeholder="Escribe un comentario y presiona Agregar…"
            />
            <Button
              variant="contained"
              onClick={addComentario}
              disabled={!String(comentarioInput || '').trim()}
              style={{ height: 40, marginTop: 6 }}
            >
              Agregar
            </Button>
          </div>

          <div style={{ marginTop: 10 }}>
            {(comentariosList || []).length === 0 ? (
              <span style={{ fontSize: 12, color: '#666' }}>Aún no hay comentarios.</span>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {comentariosList.map((c) => (
                  <li key={c.id} style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14, fontWeight: 600 }}>{c.text}</div>
                        <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>
                          {fmtDateTime(c.createdAt) || '—'}
                          {c.by ? ` · ${c.by}` : ''}
                        </div>
                      </div>

                      <IconButton size="small" onClick={() => deleteComentario(c.id)} title="Eliminar">
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Acciones */}
      <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button variant="outlined" onClick={onClose}>Cerrar</Button>
        <Button variant="contained" onClick={save} disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar'}
        </Button>
      </div>

      {/* Modal: Adjuntar recibos */}
      <Dialog open={openAttach} onClose={closeAttachModal} maxWidth="md" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <span>Adjuntar recibos al trámite (Control {row?.numeroControl ?? '—'})</span>
          <IconButton onClick={closeAttachModal}><CloseIcon /></IconButton>
        </DialogTitle>

        <DialogContent dividers>
          {!canAttachRecibos ? (
            <div style={{ color: '#b00020' }}>No tienes permisos para adjuntar recibos.</div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <TextField
                  label="Buscar (folio, cliente, concepto, abogado, control, fecha)"
                  placeholder="Ej: E22A o 14 o Juan o 2025-12-23"
                  size="small"
                  fullWidth
                  value={attachQuery}
                  onChange={(e) => setAttachQuery(e.target.value)}
                />
                <Button
                  variant="outlined"
                  onClick={() => {
                    setListPage(1);
                    setListHasMore(true);
                    setSelectedIds([]);
                    fetchRecibosList({ reset: true });
                  }}
                  disabled={listLoading}
                >
                  {listLoading ? 'Cargando…' : 'Buscar'}
                </Button>
              </div>

              <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div style={{ fontSize: 12, color: '#666' }}>
                  Seleccionados: <b>{selectedIds.length}</b>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <Button size="small" variant="outlined" onClick={selectAllVisible} disabled={!listItems.length}>
                    Seleccionar visibles
                  </Button>
                  <Button size="small" variant="outlined" onClick={clearSelection} disabled={!selectedIds.length}>
                    Limpiar
                  </Button>
                </div>
              </div>

              {listError ? (
                <div style={{ marginTop: 10, color: '#b00020', fontSize: 13 }}>{listError}</div>
              ) : null}

              <div style={{ marginTop: 10 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell width={48}></TableCell>
                      <TableCell><b>Folio</b></TableCell>
                      <TableCell><b>Cliente</b></TableCell>
                      <TableCell><b>Fecha</b></TableCell>
                      <TableCell><b>Concepto</b></TableCell>
                      <TableCell align="right"><b>Total</b></TableCell>
                      <TableCell><b>Ligado</b></TableCell>
                    </TableRow>
                  </TableHead>

                  <TableBody>
                    {(!listItems || listItems.length === 0) && listLoading ? (
                      <TableRow>
                        <TableCell colSpan={7} style={{ color: '#666' }}>Cargando lista…</TableCell>
                      </TableRow>
                    ) : (!listItems || listItems.length === 0) ? (
                      <TableRow>
                        <TableCell colSpan={7} style={{ color: '#666' }}>No hay recibos para mostrar.</TableCell>
                      </TableRow>
                    ) : (
                      listItems.map((r, idx) => {
                        const id = String(r?._id || `lr-${idx}`);
                        const control = Number(row?.numeroControl);

                        const isSameControlDirect = Number(r?.control) === control;
                        const alreadyLinked = linkedIdSet.has(String(r?._id)) || isSameControlDirect;

                        const checked = selectedIds.includes(String(r?._id));
                        const folio = folioOf(r);

                        return (
                          <TableRow
                            key={id}
                            hover
                            style={{
                              opacity: alreadyLinked ? 0.55 : 1,
                              cursor: alreadyLinked ? 'not-allowed' : 'pointer'
                            }}
                            onClick={() => {
                              if (alreadyLinked || !r?._id) return;
                              toggleSelect(r._id);
                            }}
                          >
                            <TableCell>
                              <Checkbox
                                checked={checked}
                                disabled={alreadyLinked || !r?._id}
                                onChange={() => {
                                  if (alreadyLinked || !r?._id) return;
                                  toggleSelect(r._id);
                                }}
                              />
                            </TableCell>

                            <TableCell>{folio}</TableCell>
                            <TableCell>{clienteOf(r) || '—'}</TableCell>
                            <TableCell>{fmtDate(r?.fecha) || '—'}</TableCell>
                            <TableCell>{conceptoOf(r)}</TableCell>
                            <TableCell align="right">{currency(totalOf(r))}</TableCell>

                            <TableCell>
                              {alreadyLinked ? (
                                <Chip size="small" label="Ya ligado" variant="outlined" />
                              ) : (
                                <Chip size="small" label="Disponible" />
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>

                <div style={{ marginTop: 10, display: 'flex', justifyContent: 'center' }}>
                  {listHasMore ? (
                    <Button variant="outlined" onClick={() => fetchRecibosList({ reset: false })} disabled={listLoading}>
                      {listLoading ? 'Cargando…' : 'Cargar más'}
                    </Button>
                  ) : (
                    <span style={{ fontSize: 12, color: '#666' }}>No hay más recibos.</span>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>

        <DialogActions>
          <Button onClick={closeAttachModal} disabled={attaching}>Cancelar</Button>
          <Button
            variant="contained"
            onClick={attachSelected}
            disabled={!canAttachRecibos || attaching || !selectedIds.length}
          >
            {attaching ? 'Adjuntando…' : `Adjuntar (${selectedIds.length})`}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Modal: Cambiar presupuesto (solo ADMIN) */}
      <Dialog open={cpOpen} onClose={closeCambiarPresupuesto} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <span>Cambiar presupuesto</span>
          <IconButton onClick={closeCambiarPresupuesto}><CloseIcon /></IconButton>
        </DialogTitle>

        <DialogContent dividers>
          {cpStep === 'password' ? (
            <div>
              <p style={{ marginTop: 0 }}>
                Confirma la contraseña para cambiar el presupuesto de la escritura #{row?.numeroControl}.
              </p>
              <TextField
                type="password"
                label="Contraseña"
                fullWidth
                autoFocus
                value={cpPassword}
                onChange={(e) => setCpPassword(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') confirmarPasswordCp(); }}
                error={!!cpPasswordError}
                helperText={cpPasswordError || ' '}
              />
            </div>
          ) : (
            <div>
              <p style={{ marginTop: 0 }}>
                Presupuesto actual: <b>{row?.presupuestoId ? `#${String(row.presupuestoId).slice(-6).toUpperCase()}` : 'ninguno'}</b>
              </p>

              <TextField
                label="Buscar por cliente, tipo de trámite o ID"
                fullWidth
                size="small"
                value={cpQuery}
                onChange={(e) => setCpQuery(e.target.value)}
                sx={{ mb: 2 }}
              />

              {cpLoadingList ? (
                <span style={{ fontSize: 13, color: '#666' }}>Cargando presupuestos…</span>
              ) : cpListError ? (
                <span style={{ fontSize: 13, color: '#c62828' }}>{cpListError}</span>
              ) : (
                <div style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid #eee', borderRadius: 8 }}>
                  {cpPresupuestosFiltrados.length === 0 ? (
                    <div style={{ padding: 12, fontSize: 13, color: '#666' }}>Sin resultados.</div>
                  ) : (
                    cpPresupuestosFiltrados.map((p) => (
                      <div
                        key={p._id}
                        onClick={() => setCpSelectedId(p._id)}
                        style={{
                          padding: '8px 12px',
                          cursor: 'pointer',
                          borderBottom: '1px solid #f0f0f0',
                          background: cpSelectedId === p._id ? '#e3f2fd' : 'transparent',
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: 13 }}>
                          #{String(p._id).slice(-6).toUpperCase()} — {p.clienteNombre || 'Sin cliente'}
                        </div>
                        <div style={{ fontSize: 12, color: '#666' }}>
                          {p.tipoTramite || '—'} · {currency(p.totalPresupuesto)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              <TextField
                label="Motivo del cambio"
                fullWidth
                multiline
                rows={2}
                sx={{ mt: 2 }}
                value={cpMotivo}
                onChange={(e) => setCpMotivo(e.target.value)}
                placeholder="Ej. Se ligó el presupuesto equivocado al crear la escritura."
              />

              {cpError && (
                <div style={{ marginTop: 10, fontSize: 13, color: '#c62828' }}>{cpError}</div>
              )}
            </div>
          )}
        </DialogContent>

        <DialogActions>
          <Button onClick={closeCambiarPresupuesto} disabled={cpSaving}>Cancelar</Button>
          {cpStep === 'password' ? (
            <Button variant="contained" onClick={confirmarPasswordCp} disabled={!cpPassword}>
              Confirmar
            </Button>
          ) : (
            <Button
              variant="contained"
              onClick={confirmarCambioPresupuesto}
              disabled={cpSaving || !cpSelectedId || !cpMotivo.trim()}
            >
              {cpSaving ? 'Guardando…' : 'Cambiar presupuesto'}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Modal: Ver PDF */}
      <Dialog open={openPdf} onClose={() => setOpenPdf(false)} maxWidth="lg" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
          <span>PDF — Recibo {pdfRecibo?.folio || pdfRecibo?.numeroRecibo || ''}</span>
          <IconButton onClick={() => setOpenPdf(false)}><CloseIcon /></IconButton>
        </DialogTitle>

        <DialogContent dividers sx={{ padding: 0 }}>
          {pdfRecibo ? (
            <iframe
              title="pdf-recibo"
              src={getPdfUrl(pdfRecibo)}
              style={{ width: '100%', height: '75vh', border: 0 }}
            />
          ) : (
            <div style={{ padding: 16 }}>Selecciona un recibo…</div>
          )}
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setOpenPdf(false)}>Cerrar</Button>
          <Button variant="outlined" onClick={abrirEnNueva} disabled={!pdfRecibo}>
            Abrir en nueva pestaña
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}

