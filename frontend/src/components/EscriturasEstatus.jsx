// src/components/EscrituraEstatus.jsx
import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  Button,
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
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';

import { useAuth } from '../auth/AuthContext';
import PagoOperacion from './PagoOperacion';
// Punto de entrada al Expediente PLD desde el ciclo de vida de la Escritura
// (nueva arquitectura: el PLD deja de ser un módulo aparte). Componente
// reutilizado tal cual, sin cambios — solo cambia desde dónde se invoca.
import ExpedientePLD from './pld/ExpedientePLD';
import ExpedienteDigital from './ExpedienteDigital';
import Selector from './ui/Selector';
import Calendario from './ui/Calendario';
import Boton from './ui/Boton';
import Tarjeta from './ui/Tarjeta';
import Cifra from './ui/Cifra';
import Segmentos from './ui/Segmentos';
import CampoTexto from './ui/CampoTexto';
import BarraNivel from './ui/BarraNivel';
import Ventana, { Datos } from './ui/Ventana';
import Buscador from './ui/Buscador';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import { avisar } from './ui/dialogos';
import CheckIcon from '@mui/icons-material/Check';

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
  // pestaña de la ventana: todas quedan montadas para no perder lo capturado
  const [pestana, setPestana] = useState('docs');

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
      avisar('No se pudo guardar. Intenta de nuevo.');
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
      <div style={{ padding: 16 }}>
        <ExpedientePLD row={row} sinPresentacion onClose={() => setPldOpen(false)} />
      </div>
    );
  }

  return (
    <div className="esc-est">
      <div className="esc-est-cab">
        <div className="esc-est-titulo">
          <div>
            <h2>Escritura #{row.numeroControl ?? '—'}</h2>
            <p>{row.cliente || '—'}</p>
          </div>
          <div className="esc-est-botones">
            <Boton tipo="borde" grande onClick={() => setPldOpen(true)}>Cumplimiento PLD</Boton>
            <Boton tipo="borde" grande onClick={onClose}>Cerrar</Boton>
            <Boton tipo="primario" grande onClick={save} ocupado={saving}>Guardar</Boton>
          </div>
        </div>
        <Segmentos
          label="Secciones del estatus"
          value={pestana}
          onChange={setPestana}
          opciones={[
            { valor: 'docs', texto: 'Documentación', conteo: totals.pending },
            ...(row.numeroControl != null && veExpedienteDigital ? [{ valor: 'expediente', texto: 'Expediente digital' }] : []),
            { valor: 'recibos', texto: 'Recibos' },
            { valor: 'pago', texto: 'Pago y canal' },
            { valor: 'notas', texto: 'Notas', conteo: (comentariosList || []).length },
          ]}
        />
      </div>

      <div hidden={pestana !== 'docs'}>
        <Tarjeta>
          <Datos filas={[
            ['Fecha', row.fecha ? fmtDate(row.fecha) : '—'],
            ['Abogado', row.abogado || '—'],
            ['Cliente', row.cliente || '—'],
            ['Teléfono', clienteTelefono || '—'],
          ]} />
        </Tarjeta>

        <Tarjeta titulo="Documentación" accion={<span className="esc-nada">{totals.done} de {totals.total} · {totals.pending} pendientes</span>}>
          <BarraNivel valor={(totals.done / (totals.total || 1)) * 3} nivel="bajo" />
          <span className="esc-nada">Se marca sola con lo que hay en el expediente digital. Lo que no esté escaneado se puede marcar a mano.</span>
          <div className="esc-docs">
            {[...DOCS_LEFT, ...DOCS_RIGHT].map(([k, label]) => {
              const n = enExpediente(k);
              const marcado = n > 0 || !!documentos[k];
              return (
                <button
                  key={k}
                  type="button"
                  className={`esc-doc ${marcado ? 'listo' : ''}`}
                  aria-pressed={marcado}
                  disabled={n > 0}
                  title={n > 0 ? 'Hay un documento vigente en el expediente digital' : ''}
                  onClick={() => toggleDoc(k)}
                >
                  <i>{marcado ? <CheckIcon fontSize="inherit" /> : ''}</i>
                  <span>{label}{n > 0 && <small>En expediente{n > 1 ? ` (${n})` : ''}</small>}</span>
                </button>
              );
            })}
          </div>
        </Tarjeta>

        <Tarjeta titulo="Documentación faltante">
          <div className="esc-agregar">
            <CampoTexto label="Documento que falta" value={faltanteInput} onChange={setFaltanteInput} renglones={2} placeholder="Ej. INE comprador, predial actualizado, agua" sx={{ flex: 1 }} />
            <Boton tipo="primario" grande onClick={addFaltante} disabled={!String(faltanteInput || '').trim()}>Agregar</Boton>
          </div>
          {(faltanteList || []).length === 0 ? (
            <span className="esc-nada">No hay documentación faltante registrada.</span>
          ) : (
            <ul className="esc-lista">
              {faltanteList.map((c) => (
                <li key={c.id}>
                  <div>
                    <strong>{c.text}</strong>
                    <small>{fmtDateTime(c.createdAt) || '—'}{c.by ? ` · ${c.by}` : ''}</small>
                  </div>
                  <IconButton size="small" onClick={() => deleteFaltante(c.id)} title="Eliminar"><CloseIcon fontSize="small" /></IconButton>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      </div>

      {row.numeroControl != null && veExpedienteDigital && (
        <div hidden={pestana !== 'expediente'}>
          <ExpedienteDigital control={row.numeroControl} onCobertura={setCobertura} />
        </div>
      )}

      <div hidden={pestana !== 'recibos'}>
        <div className="ui-cifras">
          <Cifra tono="azul" nombre="Total escritura" valor={currency(resumenPagos.totalEscritura)}
            detalle={`Honorarios ${currency(resumenPagos.honorarios)} · Impuestos ${currency(resumenPagos.impuestos)} · Extras ${currency(resumenPagos.extras)}`} />
          <Cifra tono="bajo" nombre="Abonos / Pagado" valor={currency(resumenPagos.pagado)} detalle="Suma de recibos no cancelados" />
          <Cifra tono="alto" nombre="Saldo / Debe" valor={currency(resumenPagos.saldo)} detalle="Total − Pagado" />
        </div>
        <Tarjeta titulo={`Historial de recibos (control ${row?.numeroControl ?? '—'})`}>
          <div className="esc-botonera">
            {row?.presupuestoId && (
              <Boton onClick={() => window.open(`${API}/presupuestos/${row.presupuestoId}/pdf`, '_blank')}>Ver presupuesto</Boton>
            )}
            {isAdmin && <Boton tipo="borde" onClick={openCambiarPresupuesto}>Cambiar presupuesto</Boton>}
            {canAttachRecibos ? <Boton tipo="borde" onClick={openAttachModal}>Adjuntar recibos</Boton> : null}
            <Boton tipo="borde" onClick={() => loadRecibos(row?.numeroControl)} ocupado={loadingRecibos}>Refrescar</Boton>
          </div>
          {(!recibos || recibos.length === 0) ? (
            <span className="esc-nada">No hay recibos para esta escritura.</span>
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
                          <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--t32)' }}>(Vinculado)</span>
                        ) : null}
                      </TableCell>
                      <TableCell>{fecha || '—'}</TableCell>
                      <TableCell>{concepto}</TableCell>
                      <TableCell align="right">{total || '—'}</TableCell>
                      <TableCell>
                        <Chip size="small" label={estatus} variant={isCancel ? 'outlined' : 'filled'} />
                      </TableCell>

                      <TableCell align="right" onClick={(e) => e.stopPropagation()}>
                        <Boton onClick={() => verPdf(r)}>Ver PDF</Boton>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Tarjeta>
      </div>

      <div hidden={pestana !== 'pago'}>
        <Tarjeta titulo="Pago de la operación y canal">
          <span className="esc-nada">Cómo se pagó el acto (por ejemplo, el precio de la compraventa). Los pagos a la notaría se capturan en cada recibo.</span>
          <PagoOperacion escrituraId={row._id} />
          <Selector
            label="Canal de atención"
            value={row.canalAtencion || ''}
            opciones={[
              { valor: '', texto: 'Sin capturar' },
              { valor: 'PRESENCIAL', texto: 'Presencial' },
              { valor: 'REPRESENTANTE', texto: 'Por medio de representante o apoderado' },
              { valor: 'A_DISTANCIA', texto: 'A distancia' },
            ]}
            onChange={(v) => setRow((p) => ({ ...p, canalAtencion: v }))}
            sx={{ width: 360, maxWidth: '100%' }}
          />
        </Tarjeta>
      </div>

      <div hidden={pestana !== 'notas'}>
        <Tarjeta titulo="Notas">
          <Calendario
            nombre="Fecha envío NTD"
            label="Fecha envío NTD"
            escribir
            value={row.fechaEnvioNTD || ''}
            onChange={(v) => setRow((p) => ({ ...p, fechaEnvioNTD: v }))}
            sx={{ width: 260 }}
          />
          <div className="esc-agregar">
            <CampoTexto label="Comentario" value={comentarioInput} onChange={setComentarioInput} renglones={2} placeholder="Escribe un comentario y presiona Agregar" sx={{ flex: 1 }} />
            <Boton tipo="primario" grande onClick={addComentario} disabled={!String(comentarioInput || '').trim()}>Agregar</Boton>
          </div>
          {(comentariosList || []).length === 0 ? (
            <span className="esc-nada">Aún no hay comentarios.</span>
          ) : (
            <ul className="esc-lista">
              {comentariosList.map((c) => (
                <li key={c.id}>
                  <div>
                    <strong>{c.text}</strong>
                    <small>{fmtDateTime(c.createdAt) || '—'}{c.by ? ` · ${c.by}` : ''}</small>
                  </div>
                  <IconButton size="small" onClick={() => deleteComentario(c.id)} title="Eliminar"><CloseIcon fontSize="small" /></IconButton>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      </div>

      {/* Modal: Adjuntar recibos */}
      <Ventana
        abierta={openAttach}
        onCerrar={closeAttachModal}
        ancho="md"
        Icono={ReceiptLongOutlinedIcon}
        titulo="Adjuntar recibos"
        subtitulo={`Trámite con control ${row?.numeroControl ?? '—'}`}
        acciones={(
          <>
            <span className="esc-adj-cuenta">
              {selectedIds.length
                ? <><b>{selectedIds.length}</b> seleccionado{selectedIds.length === 1 ? '' : 's'} · {currency(listItems.filter((r) => selectedIds.includes(String(r?._id))).reduce((s, r) => s + totalOf(r), 0))}</>
                : 'Ningún recibo seleccionado'}
            </span>
            <Boton tipo="primario" grande onClick={attachSelected} disabled={!canAttachRecibos || !selectedIds.length} ocupado={attaching}>
              Adjuntar{selectedIds.length ? ` (${selectedIds.length})` : ''}
            </Boton>
          </>
        )}
      >
        {!canAttachRecibos ? (
          <span className="esc-nada">No tienes permisos para adjuntar recibos.</span>
        ) : (
          <div className="esc-adj">
            <Buscador value={attachQuery} onChange={setAttachQuery} placeholder="Ej. E22A, 14, Juan o 2026-12-23" />
            <div className="esc-adj-barra">
              <span className="esc-nada">{listLoading ? 'Buscando…' : `${listItems.length} recibo${listItems.length === 1 ? '' : 's'} a la vista`}</span>
              <div className="esc-botonera">
                <Boton tipo="borde" onClick={selectAllVisible} disabled={!listItems.length}>Seleccionar visibles</Boton>
                <Boton tipo="borde" onClick={clearSelection} disabled={!selectedIds.length}>Limpiar</Boton>
              </div>
            </div>
            {listError ? <div className="esc-aviso" role="alert">{listError}</div> : null}

            <div className="esc-adj-lista">
              {!listItems.length ? (
                <span className="esc-nada">{listLoading ? 'Cargando lista…' : 'No hay recibos para mostrar.'}</span>
              ) : listItems.map((r, idx) => {
                const ligado = linkedIdSet.has(String(r?._id)) || Number(r?.control) === Number(row?.numeroControl);
                const marcado = selectedIds.includes(String(r?._id));
                const fecha = fmtDate(r?.fecha);
                return (
                  <button
                    key={String(r?._id || `lr-${idx}`)}
                    type="button"
                    role="checkbox"
                    aria-checked={marcado}
                    className={`esc-rec ${marcado ? 'marcado' : ''}`}
                    disabled={ligado || !r?._id}
                    onClick={() => toggleSelect(r._id)}
                  >
                    <i>{marcado || ligado ? <CheckIcon fontSize="inherit" /> : ''}</i>
                    <span className="esc-rec-folio"><strong>{folioOf(r)}</strong><small>{fecha ? fecha.split('-').reverse().join('/') : '—'}</small></span>
                    <span className="esc-rec-texto" title={conceptoOf(r)}><strong>{clienteOf(r) || '—'}</strong><small>{conceptoOf(r)}</small></span>
                    <span className="esc-rec-total"><strong>{currency(totalOf(r))}</strong>{ligado && <small>Ya ligado</small>}</span>
                  </button>
                );
              })}
              {listItems.length > 0 && (listHasMore
                ? <div className="esc-adj-mas"><Boton tipo="borde" onClick={() => fetchRecibosList({ reset: false })} ocupado={listLoading}>Cargar más</Boton></div>
                : <span className="esc-nada esc-adj-mas">No hay más recibos.</span>)}
            </div>
          </div>
        )}
      </Ventana>

      {/* Cambiar presupuesto (solo ADMIN) */}
      <Ventana
        abierta={cpOpen} onCerrar={closeCambiarPresupuesto} ancho={cpStep === 'password' ? 'xs' : 'sm'}
        titulo="Cambiar presupuesto"
        subtitulo={cpStep === 'password'
          ? `Confirma la contraseña para cambiar el presupuesto de la escritura #${row?.numeroControl}.`
          : `Presupuesto actual: ${row?.presupuestoId ? `#${String(row.presupuestoId).slice(-6).toUpperCase()}` : 'ninguno'}`}
        acciones={cpStep === 'password'
          ? <Boton tipo="primario" onClick={confirmarPasswordCp} disabled={!cpPassword}>Confirmar</Boton>
          : <Boton tipo="primario" onClick={confirmarCambioPresupuesto} disabled={!cpSelectedId || !cpMotivo.trim()} ocupado={cpSaving}>{cpSaving ? 'Guardando…' : 'Cambiar presupuesto'}</Boton>}
      >
        {cpStep === 'password' ? (
          <CampoTexto
            type="password" label="Contraseña" autoFocus value={cpPassword} onChange={setCpPassword}
            onKeyDown={(e) => { if (e.key === 'Enter') confirmarPasswordCp(); }}
            error={!!cpPasswordError} helperText={cpPasswordError || ' '}
          />
        ) : (
          <div className="esc-adj">
            <Buscador value={cpQuery} onChange={setCpQuery} placeholder="Buscar por cliente, tipo de trámite o ID" />
            {cpListError && <div className="esc-aviso" role="alert">{cpListError}</div>}
            <div className="esc-adj-lista esc-cp-lista">
              {cpLoadingList ? <span className="esc-nada">Cargando presupuestos…</span>
                : !cpPresupuestosFiltrados.length ? <span className="esc-nada">Sin resultados.</span>
                : cpPresupuestosFiltrados.map((p) => (
                  <button
                    key={p._id} type="button" role="radio" aria-checked={cpSelectedId === p._id}
                    className={`esc-rec ${cpSelectedId === p._id ? 'marcado' : ''}`}
                    onClick={() => setCpSelectedId(p._id)}
                  >
                    <i>{cpSelectedId === p._id ? <CheckIcon fontSize="inherit" /> : ''}</i>
                    <span className="esc-rec-folio"><strong>#{String(p._id).slice(-6).toUpperCase()}</strong></span>
                    <span className="esc-rec-texto"><strong>{p.clienteNombre || 'Sin cliente'}</strong><small>{p.tipoTramite || '—'}</small></span>
                    <span className="esc-rec-total"><strong>{currency(p.totalPresupuesto)}</strong></span>
                  </button>
                ))}
            </div>
            <CampoTexto label="Motivo del cambio" renglones={2} value={cpMotivo} onChange={setCpMotivo} placeholder="Ej. Se ligó el presupuesto equivocado al crear la escritura." />
            {cpError && <div className="esc-aviso" role="alert">{cpError}</div>}
          </div>
        )}
      </Ventana>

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

