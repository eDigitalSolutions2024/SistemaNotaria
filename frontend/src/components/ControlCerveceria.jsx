// src/components/ControlCerveceria.jsx
// Control de trámites de "Gestiones especiales" — Cervecería y Controladora
// son DOS CLIENTES distintos (cada uno tenía su propia hoja en el Excel
// manual), así que este mismo componente se monta dos veces en MainPage.jsx
// con un prop "empresa" distinto ('Cervecería' / 'Controladora') — nunca
// mezclan datos, cada pantalla solo ve y exporta los suyos.
//
// Formulario simple + archivo adjunto por trámite + 3 banderas de estatus
// (Facturado / Entregado / Firmado) con fecha.
//
// Al dar de alta se puede capturar "Entrego" + fecha UNA sola vez y agregar
// varias filas de documentos (cada una con su propio archivo) en el mismo
// lote — como las entregas del Excel original, que agrupaban varios tipos
// de documento bajo un mismo nombre/fecha.
import React, { useEffect, useState, useCallback, useRef } from 'react';
import WorkOutlineIcon from '@mui/icons-material/WorkOutline';
import { Flotante } from './ui/flotantes';
import axios from 'axios';
import { Box, Checkbox, IconButton, Tooltip } from '@mui/material';
import Boton from './ui/Boton';
import Buscador from './ui/Buscador';
import Calendario from './ui/Calendario';
import CampoTexto from './ui/CampoTexto';
import Encabezado from './ui/Encabezado';
import Nota from './ui/Nota';
import Paginacion from './ui/Paginacion';
import Ventana from './ui/Ventana';
import usePreferencia from './ui/usePreferencia';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import DownloadIcon from '@mui/icons-material/Download';
import VisibilityIcon from '@mui/icons-material/Visibility';
import EditIcon from '@mui/icons-material/Edit';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import { useAuth } from '../auth/AuthContext';
import { confirmar } from './ui/dialogos';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';

const EMPTY_EDIT_FORM = {
  cliente: '', tipoDocumento: '', hojas: '', cantidad: '', fecha: '', costo: '',
};
const EMPTY_ITEM = { tipoDocumento: '', hojas: '', cantidad: '', costo: '', file: null };

// "Facturado" ya no es una bandera suelta aquí — se obtiene de si el
// trámite pertenece a una factura (row.facturaId), por eso no va en esta
// lista; se renderiza aparte en la tabla.
const ESTATUS_CAMPOS = [
  { key: 'entregado', label: 'Entregado' },
  { key: 'firmado',   label: 'Firmado' },
];

function fmtFecha(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('es-MX');
}
function fmtCosto(n) {
  if (n === null || n === undefined || n === '') return '—';
  return `$${Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2 })}`;
}
// Fecha local de hoy en formato YYYY-MM-DD (lo que espera <input type="date">).
// Usa componentes locales, no toISOString(), para no correrse de día según
// el huso horario (mismo motivo que el arreglo de fechas del backend).
function hoyYMD() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export default function ControlCerveceria({ empresa }) {
  const { user } = useAuth();
  const role = user?.role || '';
  const esAdmin = role === 'ADMIN' || role === 'admin';
  const puedeFacturar = ['ADMIN', 'RECEPCION'].includes(String(role).toUpperCase());

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);

  const [filtroCliente, setFiltroCliente] = useState('');

  // ── Alta en lote (varios documentos, mismo "Entrego" + fecha) ──
  const [adding, setAdding] = useState(false);
  const [entregoNuevo, setEntregoNuevo] = useState('');
  const [fechaNuevo, setFechaNuevo] = useState(hoyYMD());
  const [itemsNuevos, setItemsNuevos] = useState([{ ...EMPTY_ITEM }]);
  // Documento general: un solo archivo que cubre toda la entrega (ej. el
  // expediente completo escaneado). Es opcional y solo se usa como
  // respaldo para las filas que no traigan su propio documento específico.
  const [documentoGeneral, setDocumentoGeneral] = useState(null);

  // ── Edición (un solo trámite) ──
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_EDIT_FORM);
  const [file, setFile] = useState(null);

  const [saving, setSaving] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API}/cerveceria`, {
        params: { empresa, ...(filtroCliente ? { cliente: filtroCliente } : {}) },
      });
      setRows(Array.isArray(data) ? data : []);
    } catch (e) {
      setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo cargar la lista.' });
    } finally {
      setLoading(false);
    }
  }, [empresa, filtroCliente]);

  useEffect(() => { cargar(); }, [cargar]);

  const resetAll = () => {
    setAdding(false);
    setEntregoNuevo('');
    setFechaNuevo(hoyYMD());
    setItemsNuevos([{ ...EMPTY_ITEM }]);
    setDocumentoGeneral(null);
    setEditingId(null);
    setForm(EMPTY_EDIT_FORM);
    setFile(null);
  };

  const startAdd = () => {
    resetAll();
    setAdding(true);
  };

  const startEdit = (row) => {
    resetAll();
    setEditingId(row._id);
    setForm({
      cliente: row.cliente || '',
      tipoDocumento: row.tipoDocumento || '',
      hojas: row.hojas ?? '',
      cantidad: row.cantidad ?? '',
      fecha: row.fecha ? new Date(row.fecha).toISOString().slice(0, 10) : '',
      costo: row.costo ?? '',
    });
  };

  const agregarFila = () => setItemsNuevos((prev) => [...prev, { ...EMPTY_ITEM }]);
  const quitarFila = (idx) => setItemsNuevos((prev) => prev.filter((_, i) => i !== idx));
  const actualizarFila = (idx, patch) => setItemsNuevos((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));

  const guardarLote = async () => {
    if (!entregoNuevo.trim()) {
      setMsg({ type: 'warn', text: 'Entrego es obligatorio.' });
      return;
    }
    if (!documentoGeneral) {
      setMsg({ type: 'warn', text: 'El soporte es obligatorio — súbelo antes de guardar.' });
      return;
    }
    const filasValidas = itemsNuevos.filter((it) => it.tipoDocumento.trim());
    if (filasValidas.length === 0) {
      setMsg({ type: 'warn', text: 'Agrega al menos un tipo de documento.' });
      return;
    }

    setSaving(true);
    setMsg(null);
    let guardados = 0;
    // Mismo id para todas las filas de esta entrega — así se pueden
    // distinguir en la tabla aunque coincidan en fecha con otra entrega.
    const entregaId = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    try {
      for (const item of filasValidas) {
        const fd = new FormData();
        fd.append('empresa', empresa);
        fd.append('cliente', entregoNuevo.trim());
        fd.append('fecha', fechaNuevo || '');
        fd.append('entregaId', entregaId);
        fd.append('tipoDocumento', item.tipoDocumento);
        fd.append('hojas', item.hojas ?? '');
        fd.append('cantidad', item.cantidad ?? '');
        fd.append('costo', item.costo ?? '');
        // El documento propio de la fila y el documento general de la
        // entrega se guardan POR SEPARADO — no se reemplazan entre sí, así
        // se pueden ver los dos de forma independiente en la tabla.
        if (item.file) fd.append('documento', item.file);
        if (documentoGeneral) fd.append('documentoGeneral', documentoGeneral);
        // eslint-disable-next-line no-await-in-loop
        await axios.post(`${API}/cerveceria`, fd);
        guardados += 1;
      }
      setMsg({ type: 'ok', text: `${guardados} documento(s) guardado(s).` });
      resetAll();
      cargar();
    } catch (e) {
      setMsg({
        type: 'error',
        text: `${e?.response?.data?.mensaje || 'No se pudo guardar.'} (se guardaron ${guardados} de ${filasValidas.length} antes del error)`,
      });
      cargar();
    } finally {
      setSaving(false);
    }
  };

  const guardarEdicion = async () => {
    if (!form.cliente.trim() || !form.tipoDocumento.trim()) {
      setMsg({ type: 'warn', text: 'Entrego y tipo de documento son obligatorios.' });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v ?? ''));
      if (file) fd.append('documento', file);
      await axios.put(`${API}/cerveceria/${editingId}`, fd);
      setMsg({ type: 'ok', text: 'Trámite actualizado.' });
      resetAll();
      cargar();
    } catch (e) {
      setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo guardar.' });
    } finally {
      setSaving(false);
    }
  };

  const eliminar = async (row) => {
    if (!await confirmar(`¿Eliminar el trámite "${row.tipoDocumento}" de ${row.cliente}? Esta acción no se puede deshacer.`)) return;
    try {
      await axios.delete(`${API}/cerveceria/${row._id}`);
      setRows((prev) => prev.filter((r) => r._id !== row._id));
    } catch (e) {
      setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo eliminar.' });
    }
  };

  const toggleEstatus = async (row, campo) => {
    const nuevoHecho = !row[campo]?.hecho;
    // Optimista: refleja el cambio de inmediato, revierte si falla.
    setRows((prev) => prev.map((r) => (
      r._id === row._id ? { ...r, [campo]: { hecho: nuevoHecho, fecha: nuevoHecho ? new Date().toISOString() : null } } : r
    )));
    try {
      await axios.patch(`${API}/cerveceria/${row._id}/estatus`, { campo, hecho: nuevoHecho });
    } catch (e) {
      setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo actualizar el estatus.' });
      cargar();
    }
  };

  const descargar = (row, tipo = 'propio') => {
    const sufijo = tipo === 'general' ? '?tipo=general' : '';
    window.location.href = `${API}/cerveceria/${row._id}/documento${sufijo}`;
  };

  // previewTipo distingue si se está viendo el documento propio de la fila
  // o el documento general compartido de la entrega — cada uno vive en su
  // propio campo (archivoPath vs archivoGeneralPath).
  const [previewRow, setPreviewRow] = useState(null);
  const [previewTipo, setPreviewTipo] = useState('propio');
  const [previewBlobUrl, setPreviewBlobUrl] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const abrirPreview = (row, tipo = 'propio') => {
    setPreviewRow(row);
    setPreviewTipo(tipo);
  };

  const previewNombre = previewTipo === 'general' ? previewRow?.archivoGeneralNombre : previewRow?.archivoNombre;
  const previewPath = previewTipo === 'general' ? previewRow?.archivoGeneralPath : previewRow?.archivoPath;
  const previewExt = (previewNombre || previewPath || '').split('.').pop()?.toLowerCase() || '';
  const esImagen = ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(previewExt);
  const esPdf = previewExt === 'pdf';
  const previewQS = previewTipo === 'general' ? '&tipo=general' : '';

  // Los PDF se piden como blob (no navegando directo a la URL) porque si el
  // navegador tiene activado "descargar PDFs en vez de abrirlos", un
  // <iframe src="..."> a la URL del servidor dispara la descarga en vez de
  // mostrar el contenido. Un blob: URL sí lo renderiza siempre.
  useEffect(() => {
    if (!previewRow || !esPdf) { setPreviewBlobUrl(null); return undefined; }
    let objectUrl = null;
    let cancelado = false;
    setPreviewLoading(true);
    setPreviewError('');
    axios.get(`${API}/cerveceria/${previewRow._id}/documento?modo=inline${previewQS}`, { responseType: 'blob' })
      .then((res) => {
        if (cancelado) return;
        objectUrl = URL.createObjectURL(res.data);
        setPreviewBlobUrl(objectUrl);
      })
      .catch(() => { if (!cancelado) setPreviewError('No se pudo cargar la vista previa.'); })
      .finally(() => { if (!cancelado) setPreviewLoading(false); });
    return () => {
      cancelado = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewRow, previewTipo, esPdf, previewQS]);

  const previewImgUrl = previewRow && esImagen ? `${API}/cerveceria/${previewRow._id}/documento?modo=inline${previewQS}` : '';

  const [exportDesde, setExportDesde] = useState('');
  const [exportHasta, setExportHasta] = useState('');
  const [exportando, setExportando] = useState(false);
  const [exportarAbierto, setExportarAbierto] = useState(false);

  const exportarExcel = async () => {
    setExportando(true);
    setMsg(null);
    try {
      const params = { empresa };
      if (exportDesde) params.desde = exportDesde;
      if (exportHasta) params.hasta = exportHasta;
      const res = await axios.get(`${API}/cerveceria/export`, { params, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `control_${empresa.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setMsg({ type: 'error', text: 'No se pudo exportar el Excel.' });
    } finally {
      setExportando(false);
    }
  };

  const [importando, setImportando] = useState(false);

  const importarExcel = async (file) => {
    if (!file) return;
    setImportando(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('empresa', empresa);
      const { data } = await axios.post(`${API}/cerveceria/import`, fd);
      const extra = data.errores?.length ? ` (${data.errores.length} fila(s) con problemas, ver consola)` : '';
      if (data.errores?.length) console.warn('Errores al importar Cervecería:', data.errores);
      setMsg({
        type: data.errores?.length ? 'warn' : 'ok',
        text: `Se importaron ${data.insertadas} de ${data.recibidas} fila(s) detectadas.${extra} Recuerda: el Excel no trae documentos adjuntos — quedan marcados "Sin archivo" hasta que los subas manualmente.`,
      });
      cargar();
    } catch (e) {
      setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo importar el Excel.' });
    } finally {
      setImportando(false);
    }
  };

  // ── Nueva factura: agrupa documentos sin facturar de un rango de fechas ──
  const [facturaModalOpen, setFacturaModalOpen] = useState(false);
  const [facturaDesde, setFacturaDesde] = useState('');
  const [facturaHasta, setFacturaHasta] = useState('');
  const [facturaCandidatos, setFacturaCandidatos] = useState([]);
  const [facturaBuscando, setFacturaBuscando] = useState(false);
  const [facturaSeleccionados, setFacturaSeleccionados] = useState([]);
  const [facturaNumero, setFacturaNumero] = useState('');
  const [facturaFechaInput, setFacturaFechaInput] = useState('');
  const [facturaGuardando, setFacturaGuardando] = useState(false);

  const abrirModalFactura = () => {
    setFacturaModalOpen(true);
    setFacturaDesde('');
    setFacturaHasta('');
    setFacturaCandidatos([]);
    setFacturaSeleccionados([]);
    setFacturaNumero('');
    setFacturaFechaInput('');
  };

  const buscarCandidatosFactura = async () => {
    setFacturaBuscando(true);
    setMsg(null);
    try {
      const params = { empresa, sinFactura: '1' };
      if (facturaDesde) params.desde = facturaDesde;
      if (facturaHasta) params.hasta = facturaHasta;
      const { data } = await axios.get(`${API}/cerveceria`, { params });
      setFacturaCandidatos(Array.isArray(data) ? data : []);
      setFacturaSeleccionados([]);
    } catch (e) {
      setMsg({ type: 'error', text: 'No se pudieron buscar documentos.' });
    } finally {
      setFacturaBuscando(false);
    }
  };

  const toggleCandidatoFactura = (id) => {
    setFacturaSeleccionados((prev) => (
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    ));
  };

  const totalSeleccionadosFactura = facturaCandidatos
    .filter((c) => facturaSeleccionados.includes(c._id))
    .reduce((acc, c) => acc + (Number(c.costo) || 0), 0);

  const [descargandoSoportes, setDescargandoSoportes] = useState(false);

  const descargarSoportesSeleccionados = async () => {
    if (!facturaSeleccionados.length) return;
    setDescargandoSoportes(true);
    try {
      const res = await axios.post(
        `${API}/cerveceria/zip-soportes`,
        { ids: facturaSeleccionados },
        { responseType: 'blob' }
      );
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'soportes.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setMsg({ type: 'error', text: 'No se pudieron descargar los soportes.' });
    } finally {
      setDescargandoSoportes(false);
    }
  };

  const crearFactura = async () => {
    if (!facturaNumero.trim()) {
      setMsg({ type: 'warn', text: 'El número de factura es obligatorio.' });
      return;
    }
    if (facturaSeleccionados.length === 0) {
      setMsg({ type: 'warn', text: 'Selecciona al menos un documento.' });
      return;
    }
    setFacturaGuardando(true);
    setMsg(null);
    try {
      await axios.post(`${API}/cerveceria/facturas`, {
        empresa,
        numeroFactura: facturaNumero.trim(),
        fecha: facturaFechaInput || null,
        tramiteIds: facturaSeleccionados,
      });
      setMsg({ type: 'ok', text: `Factura ${facturaNumero.trim()} creada con ${facturaSeleccionados.length} documento(s).` });
      setFacturaModalOpen(false);
      cargar();
    } catch (e) {
      setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo crear la factura.' });
    } finally {
      setFacturaGuardando(false);
    }
  };

  // ── Lista de facturas ya creadas ──
  const [facturasListOpen, setFacturasListOpen] = useState(false);
  const [facturasList, setFacturasList] = useState([]);
  const [facturasLoading, setFacturasLoading] = useState(false);
  const [facturaDetalle, setFacturaDetalle] = useState(null);
  const [facturaDetalleLoading, setFacturaDetalleLoading] = useState(false);

  const abrirListaFacturas = async () => {
    setFacturasListOpen(true);
    setFacturaDetalle(null);
    setFacturasLoading(true);
    try {
      const { data } = await axios.get(`${API}/cerveceria/facturas`, { params: { empresa } });
      setFacturasList(Array.isArray(data) ? data : []);
    } catch (e) {
      setMsg({ type: 'error', text: 'No se pudo cargar la lista de facturas.' });
    } finally {
      setFacturasLoading(false);
    }
  };

  const verDetalleFactura = async (id) => {
    setFacturaDetalleLoading(true);
    try {
      const { data } = await axios.get(`${API}/cerveceria/facturas/${id}`);
      setFacturaDetalle(data);
    } catch (e) {
      setMsg({ type: 'error', text: 'No se pudo cargar el detalle de la factura.' });
    } finally {
      setFacturaDetalleLoading(false);
    }
  };

  const eliminarFactura = async (id) => {
    if (!await confirmar('¿Eliminar esta factura? Los documentos que incluye quedarán sin facturar de nuevo.')) return;
    try {
      await axios.delete(`${API}/cerveceria/facturas/${id}`);
      setFacturasList((prev) => prev.filter((f) => f._id !== id));
      setFacturaDetalle(null);
      cargar();
    } catch (e) {
      setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo eliminar la factura.' });
    }
  };

  // ── Primera captura de Pedido/Entrada: casi nunca se saben al crear la
  // factura (llegan 1-2 semanas después) — se pueden escribir libremente
  // mientras sigan vacíos; una vez capturados, solo se tocan desde "Editar"
  // con la contraseña de administrador.
  const [primeraCaptura, setPrimeraCaptura] = useState({});
  const [guardandoCapturaId, setGuardandoCapturaId] = useState(null);

  const draftPrimeraCaptura = (f) => primeraCaptura[f._id] ?? { pedido: '', entrada: '' };

  const editarPrimeraCaptura = (f, campo, valor) => {
    setPrimeraCaptura((prev) => ({ ...prev, [f._id]: { ...draftPrimeraCaptura(f), [campo]: valor } }));
  };

  const guardarPrimeraCaptura = async (f, campo) => {
    const valor = draftPrimeraCaptura(f)[campo];
    if (!valor) return;
    setGuardandoCapturaId(f._id);
    try {
      const { data } = await axios.patch(`${API}/cerveceria/facturas/${f._id}`, { [campo]: valor });
      setFacturasList((prev) => prev.map((x) => (x._id === data._id ? { ...x, ...data } : x)));
      if (facturaDetalle?._id === data._id) setFacturaDetalle((prev) => ({ ...prev, ...data }));
      setPrimeraCaptura((prev) => {
        const next = { ...prev };
        if (next[f._id]) next[f._id] = { ...next[f._id], [campo]: '' };
        return next;
      });
    } catch (e) {
      setMsg({ type: 'error', text: e?.response?.data?.mensaje || 'No se pudo guardar.' });
    } finally {
      setGuardandoCapturaId(null);
    }
  };

  // ── Editar factura ya guardada: una vez creada (Pedido/Entrada incluidos),
  // solo se puede modificar con la contraseña de un administrador — sin
  // importar el rol de quien tenga la sesión abierta.
  const [facturaEditando, setFacturaEditando] = useState(null);
  const [facturaEditForm, setFacturaEditForm] = useState(null);
  const [facturaEditGuardando, setFacturaEditGuardando] = useState(false);
  const [facturaEditError, setFacturaEditError] = useState('');

  const toInputDate = (d) => {
    if (!d) return '';
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toISOString().slice(0, 10);
  };

  const abrirEditarFactura = (f) => {
    setFacturaEditando(f);
    setFacturaEditForm({
      numeroFactura: f.numeroFactura || '',
      fecha: toInputDate(f.fecha),
      total: f.total ?? '',
      pedido: f.pedido || '',
      entrada: f.entrada || '',
      adminPassword: '',
    });
    setFacturaEditError('');
  };

  const cerrarEditarFactura = () => {
    setFacturaEditando(null);
    setFacturaEditForm(null);
    setFacturaEditError('');
  };

  // ── Acuse del SAT: un documento por factura, que confirma que ya se subió
  // al portal. La primera vez se sube libre; para reemplazar uno que ya
  // existe, el backend exige la contraseña de administrador (se manda desde
  // el modal "Editar", el único lugar donde se puede reemplazar).
  const acuseInputRef = useRef(null);
  const [acuseTargetId, setAcuseTargetId] = useState(null);
  const [acuseRequierePassword, setAcuseRequierePassword] = useState(false);
  const [subiendoAcuseId, setSubiendoAcuseId] = useState(null);

  const pedirAcuse = (f) => {
    if (f.acuseNombre && !facturaEditForm?.adminPassword) {
      setFacturaEditError('Ingresa la contraseña de administrador para reemplazar el acuse.');
      return;
    }
    setAcuseTargetId(f._id);
    setAcuseRequierePassword(!!f.acuseNombre);
    acuseInputRef.current?.click();
  };

  const onAcuseSeleccionado = async (e) => {
    const file = e.target.files?.[0];
    const facturaId = acuseTargetId;
    const requierePassword = acuseRequierePassword;
    e.target.value = '';
    if (!file || !facturaId) return;
    setSubiendoAcuseId(facturaId);
    try {
      const fd = new FormData();
      fd.append('acuse', file);
      if (requierePassword) fd.append('adminPassword', facturaEditForm?.adminPassword || '');
      const { data } = await axios.post(`${API}/cerveceria/facturas/${facturaId}/acuse`, fd);
      setFacturasList((prev) => prev.map((x) => (x._id === data._id ? { ...x, ...data } : x)));
      if (facturaDetalle?._id === data._id) setFacturaDetalle((prev) => ({ ...prev, ...data }));
      setFacturaEditando((prev) => (prev?._id === data._id ? { ...prev, ...data } : prev));
    } catch (e2) {
      const texto = e2?.response?.data?.mensaje || 'No se pudo subir el acuse.';
      if (requierePassword) setFacturaEditError(texto);
      else setMsg({ type: 'error', text: texto });
    } finally {
      setSubiendoAcuseId(null);
      setAcuseTargetId(null);
    }
  };

  // ── Vista previa del acuse (mismo patrón que la vista previa de documentos).
  const [previewAcuseFactura, setPreviewAcuseFactura] = useState(null);
  const [previewAcuseBlobUrl, setPreviewAcuseBlobUrl] = useState(null);
  const [previewAcuseLoading, setPreviewAcuseLoading] = useState(false);
  const [previewAcuseError, setPreviewAcuseError] = useState('');

  const abrirPreviewAcuse = (f) => setPreviewAcuseFactura(f);

  const acuseExt = (previewAcuseFactura?.acuseNombre || previewAcuseFactura?.acusePath || '').split('.').pop()?.toLowerCase() || '';
  const acuseEsImagen = ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(acuseExt);
  const acuseEsPdf = acuseExt === 'pdf';

  useEffect(() => {
    if (!previewAcuseFactura || !acuseEsPdf) { setPreviewAcuseBlobUrl(null); return undefined; }
    let objectUrl = null;
    let cancelado = false;
    setPreviewAcuseLoading(true);
    setPreviewAcuseError('');
    axios.get(`${API}/cerveceria/facturas/${previewAcuseFactura._id}/acuse?modo=inline`, { responseType: 'blob' })
      .then((res) => {
        if (cancelado) return;
        objectUrl = URL.createObjectURL(res.data);
        setPreviewAcuseBlobUrl(objectUrl);
      })
      .catch(() => { if (!cancelado) setPreviewAcuseError('No se pudo cargar la vista previa.'); })
      .finally(() => { if (!cancelado) setPreviewAcuseLoading(false); });
    return () => {
      cancelado = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewAcuseFactura, acuseEsPdf]);

  const previewAcuseImgUrl = previewAcuseFactura && acuseEsImagen
    ? `${API}/cerveceria/facturas/${previewAcuseFactura._id}/acuse?modo=inline`
    : '';

  const descargarAcuse = (facturaId) => {
    window.location.href = `${API}/cerveceria/facturas/${facturaId}/acuse`;
  };

  const guardarEdicionFactura = async () => {
    if (!facturaEditando || !facturaEditForm) return;
    if (!facturaEditForm.adminPassword) {
      setFacturaEditError('Ingresa la contraseña de administrador.');
      return;
    }
    setFacturaEditGuardando(true);
    setFacturaEditError('');
    try {
      const { data } = await axios.patch(`${API}/cerveceria/facturas/${facturaEditando._id}`, {
        numeroFactura: facturaEditForm.numeroFactura,
        fecha: facturaEditForm.fecha || null,
        total: facturaEditForm.total === '' ? null : facturaEditForm.total,
        pedido: facturaEditForm.pedido,
        entrada: facturaEditForm.entrada,
        adminPassword: facturaEditForm.adminPassword,
      });
      setFacturasList((prev) => prev.map((x) => (x._id === data._id ? { ...x, ...data } : x)));
      if (facturaDetalle?._id === data._id) setFacturaDetalle((prev) => ({ ...prev, ...data }));
      cerrarEditarFactura();
    } catch (e) {
      setFacturaEditError(e?.response?.data?.mensaje || 'No se pudo guardar.');
    } finally {
      setFacturaEditGuardando(false);
    }
  };

  const [porPagina, setPorPagina] = usePreferencia('gestion.porPagina', 10, [10, 15]);
  const [pagina, setPagina] = useState(1);
  useEffect(() => { setPagina(1); }, [filtroCliente, porPagina]);
  const paginas = Math.max(1, Math.ceil(rows.length / porPagina));
  const actual = Math.min(pagina, paginas);

  // Cada entrega (mismo entregaId o, en datos viejos, mismo Entrego+Fecha) alterna el tono
  // de fondo, para distinguirla de otra aunque compartan fecha.
  const tonos = (() => {
    let anterior = null;
    let n = 0;
    return rows.map((row) => {
      const k = row.entregaId || `${row.cliente}|${row.fecha || ''}`;
      if (k !== anterior) { n += 1; anterior = k; }
      return n % 2 === 0;
    });
  })();

  const aviso = msg && msg.type !== 'ok' ? (
    <Nota tono={msg.type === 'error' ? 'error' : 'alerta'}>{msg.text}</Nota>
  ) : null;

  // botón para elegir archivo, con el mismo aspecto que los demás
  const elegirArchivo = (texto, onElegir, tipo = 'suave') => (
    <Boton tipo={tipo} component="label" startIcon={<UploadFileIcon />}>
      {texto}
      <input type="file" hidden onChange={(e) => onElegir(e.target.files?.[0] || null)} />
    </Boton>
  );

  const vistaPrevia = ({ esPdfV, cargando, error, blob, esImg, img, nombre }) => (
    <Box sx={{ height: '62vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1, color: 'var(--t10)', fontSize: 14 }}>
      {esPdfV && cargando && <span>Cargando vista previa…</span>}
      {esPdfV && !cargando && error && <><span style={{ color: '#b91c1c' }}>{error}</span><span>Descárgalo para abrirlo.</span></>}
      {esPdfV && !cargando && !error && blob && <iframe src={blob} title="Vista previa" style={{ width: '100%', height: '100%', border: 'none' }} />}
      {esImg && <img src={img} alt={nombre} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />}
      {!esPdfV && !esImg && <><span>No hay vista previa disponible para este tipo de archivo.</span><span>Descárgalo para abrirlo.</span></>}
    </Box>
  );

  return (
    <div className="pant pant-gestion">
      <Encabezado titulo={`Control de ${empresa}`} detalle="Documentos entregados, sus soportes y facturas." Icono={WorkOutlineIcon} />

      <div className="gestion-barra">
        <Buscador principal placeholder="Buscar por Entrego…" value={filtroCliente} onChange={setFiltroCliente} sx={{ flex: 1, minWidth: 220 }} />
        <Boton tipo="primario" grande onClick={startAdd}>+ Agregar trámite</Boton>
        <Boton tipo="exito" grande component="label" disabled={importando}>
          {importando ? 'Importando…' : 'Importar Excel'}
          <input type="file" accept=".xlsx" hidden onChange={(e) => { importarExcel(e.target.files?.[0] || null); e.target.value = ''; }} />
        </Boton>
        {puedeFacturar && <Boton grande startIcon={<ReceiptLongIcon />} onClick={abrirModalFactura}>Nueva factura</Boton>}
        <Boton tipo="borde" grande startIcon={<FactCheckIcon />} onClick={abrirListaFacturas}>Facturas</Boton>
        <Boton tipo="borde" grande startIcon={<DownloadIcon />} onClick={() => setExportarAbierto(true)}>Exportar Excel</Boton>
        <Boton tipo="borde" grande onClick={cargar}>Actualizar</Boton>
      </div>

      <Flotante mensaje={msg?.type === 'ok' ? msg.text : ''} disparo={msg} />
      {!adding && !editingId && !facturaModalOpen && aviso}

      <div className="ui-table-wrap">
        <table className="ui-table gestion-tabla">
          <colgroup>
            {[11, 11.5, 4.5, 5.5, 8, 8, 10.5, 8, 8, 11.5, 8, 5.5].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}
          </colgroup>
          <thead>
            <tr>
              {['Entrego', 'Tipo de documento', 'Hojas', 'Cantidad', 'Fecha', 'Costo', 'Facturado', 'Entregado', 'Firmado', 'Documento', 'Alta por', ''].map((h) => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {(loading || rows.length === 0) && (
              <tr className="vacio"><td colSpan={12}>{loading ? 'Cargando…' : 'Sin trámites registrados.'}</td></tr>
            )}
            {!loading && rows.slice((actual - 1) * porPagina, actual * porPagina).map((row, i, lista) => {
              const grupo = row.fecha ? fmtFecha(row.fecha) : 'Sin fecha';
              const anterior = i > 0 ? (lista[i - 1].fecha ? fmtFecha(lista[i - 1].fecha) : 'Sin fecha') : null;
              const par = tonos[(actual - 1) * porPagina + i];
              return (
                <React.Fragment key={row._id}>
                  {grupo !== anterior && <tr className="gestion-dia"><td colSpan={12}>{grupo}</td></tr>}
                  <tr className={par ? 'gestion-par' : ''}>
                    <td title={row.cliente}><b>{row.cliente}</b></td>
                    <td title={row.tipoDocumento}>{row.tipoDocumento}</td>
                    <td>{row.hojas ?? '—'}</td>
                    <td>{row.cantidad ?? '—'}</td>
                    <td>{fmtFecha(row.fecha)}</td>
                    <td>{fmtCosto(row.costo)}</td>
                    <td>
                      {row.facturaId?.numeroFactura ? (
                        <>
                          <span className="gestion-factura">Fact. {row.facturaId.numeroFactura}</span>
                          {row.facturaId.pedido && <small>Pedido: {row.facturaId.pedido}</small>}
                          {row.facturaId.entrada && <small>Entrada: {row.facturaId.entrada}</small>}
                        </>
                      ) : <span className="gestion-nada">Sin facturar</span>}
                    </td>
                    {ESTATUS_CAMPOS.map(({ key, label }) => (
                      <td key={key}>
                        <label className="gestion-marca">
                          <Checkbox size="small" checked={!!row[key]?.hecho} onChange={() => toggleEstatus(row, key)} inputProps={{ 'aria-label': label }} />
                          {row[key]?.hecho && <span>{new Date(row[key].fecha).toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: '2-digit' })}</span>}
                        </label>
                      </td>
                    ))}
                    <td>
                      <div className="gestion-botones">
                        {!row.archivoPath && !row.archivoGeneralPath && <span className="gestion-nada">Sin archivo</span>}
                        {row.archivoPath && <Boton title="Ver documento" onClick={() => abrirPreview(row, 'propio')}>Ver</Boton>}
                        {row.archivoGeneralPath && <Boton tipo="borde" title="Ver soporte de la entrega" onClick={() => abrirPreview(row, 'general')}>Soporte</Boton>}
                      </div>
                    </td>
                    <td title={row.creadoPorNombre}>{row.creadoPorNombre || '—'}</td>
                    <td>
                      {esAdmin ? (
                        <div className="gestion-botones">
                          <Tooltip title="Editar"><IconButton size="small" onClick={() => startEdit(row)}><EditIcon sx={{ fontSize: 18, color: 'var(--t8)' }} /></IconButton></Tooltip>
                          <Tooltip title={row.facturaId ? 'Ya está facturado — elimina la factura primero' : 'Eliminar'}>
                            <span><IconButton size="small" color="error" onClick={() => eliminar(row)} disabled={!!row.facturaId}><DeleteOutlineIcon sx={{ fontSize: 18 }} /></IconButton></span>
                          </Tooltip>
                        </div>
                      ) : <span className="gestion-nada">—</span>}
                    </td>
                  </tr>
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <Paginacion total={rows.length} nombre="trámites" pagina={actual} paginas={paginas} onPagina={setPagina} porPagina={porPagina} onPorPagina={setPorPagina} />

      {/* ── Alta en lote ── */}
      <Ventana
        abierta={adding} onCerrar={resetAll} ancho="md" Icono={AddCircleOutlineIcon}
        titulo="Nueva entrega" subtitulo={`Uno o varios documentos de ${empresa}.`}
        acciones={<Boton tipo="primario" onClick={guardarLote} disabled={saving || !documentoGeneral}>{saving ? 'Guardando…' : 'Guardar'}</Boton>}
      >
        <div className="gestion-forma">
          {aviso}
          <div className="gestion-fila">
            <CampoTexto label="Entrego" value={entregoNuevo} onChange={setEntregoNuevo} sx={{ flex: 1, minWidth: 220 }} />
            <Calendario label="Fecha" value={fechaNuevo} onChange={setFechaNuevo} />
          </div>
          <div className="gestion-soporte">
            <div>
              <b>Soporte <em>· obligatorio</em></b>
              <small>Se usa para las filas que no tengan su propio archivo.</small>
            </div>
            {documentoGeneral && <span className="gestion-archivo">{documentoGeneral.name}</span>}
            {elegirArchivo(documentoGeneral ? 'Cambiar' : 'Subir soporte', setDocumentoGeneral, documentoGeneral ? 'borde' : 'suave')}
            {documentoGeneral && <Boton tipo="peligro" onClick={() => setDocumentoGeneral(null)}>Quitar</Boton>}
          </div>
          {itemsNuevos.map((item, idx) => (
            <div key={idx} className="gestion-item">
              <CampoTexto label="Tipo de documento" placeholder="Aforo, Uso de suelo…" value={item.tipoDocumento} onChange={(v) => actualizarFila(idx, { tipoDocumento: v })} sx={{ flex: 1, minWidth: 200 }} />
              <CampoTexto label="Hojas" type="number" value={item.hojas} onChange={(v) => actualizarFila(idx, { hojas: v })} sx={{ width: 90 }} />
              <CampoTexto label="Cantidad" type="number" value={item.cantidad} onChange={(v) => actualizarFila(idx, { cantidad: v })} sx={{ width: 95 }} />
              <CampoTexto label="Costo" type="number" value={item.costo} onChange={(v) => actualizarFila(idx, { costo: v })} sx={{ width: 115 }} />
              {elegirArchivo(item.file ? 'Cambiar' : 'Documento', (f) => actualizarFila(idx, { file: f }), 'borde')}
              {itemsNuevos.length > 1 && (
                <IconButton size="small" color="error" aria-label="Quitar fila" onClick={() => quitarFila(idx)}><DeleteOutlineIcon sx={{ fontSize: 18 }} /></IconButton>
              )}
              {item.file && <span className="gestion-archivo ancho">{item.file.name}</span>}
            </div>
          ))}
          <div><Boton startIcon={<AddCircleOutlineIcon />} onClick={agregarFila}>Agregar otro documento</Boton></div>
        </div>
      </Ventana>

      {/* ── Edición de un trámite ── */}
      <Ventana
        abierta={!!editingId} onCerrar={resetAll} Icono={EditIcon} titulo="Editar trámite"
        acciones={<Boton tipo="primario" onClick={guardarEdicion} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</Boton>}
      >
        <div className="gestion-forma">
          {aviso}
          <div className="gestion-dos">
            <CampoTexto label="Entrego" value={form.cliente} onChange={(v) => setForm((f) => ({ ...f, cliente: v }))} />
            <CampoTexto label="Tipo de documento" value={form.tipoDocumento} onChange={(v) => setForm((f) => ({ ...f, tipoDocumento: v }))} />
            <CampoTexto label="Hojas" type="number" value={form.hojas} onChange={(v) => setForm((f) => ({ ...f, hojas: v }))} />
            <CampoTexto label="Cantidad" type="number" value={form.cantidad} onChange={(v) => setForm((f) => ({ ...f, cantidad: v }))} />
            <Calendario label="Fecha" value={form.fecha} onChange={(v) => setForm((f) => ({ ...f, fecha: v }))} sx={{ width: '100%' }} />
            <CampoTexto label="Costo" type="number" value={form.costo} onChange={(v) => setForm((f) => ({ ...f, costo: v }))} />
          </div>
          <div className="gestion-soporte">
            <div>
              <b>Documento</b>
              <small>
                {file ? file.name : rows.find((r) => r._id === editingId)?.archivoNombre
                  ? `Adjunto: ${rows.find((r) => r._id === editingId).archivoNombre} (sube otro para reemplazarlo)`
                  : 'Sin archivo adjunto.'}
              </small>
            </div>
            {elegirArchivo('Elegir documento', setFile)}
          </div>
        </div>
      </Ventana>

      {/* ── Exportar ── */}
      <Ventana
        abierta={exportarAbierto} onCerrar={() => setExportarAbierto(false)} ancho="xs" Icono={DownloadIcon} tono="verde"
        titulo={`Exportar ${empresa}`} subtitulo="Deje las fechas vacías para exportar todo."
        acciones={<Boton tipo="primario" onClick={exportarExcel} disabled={exportando}>{exportando ? 'Exportando…' : 'Exportar Excel'}</Boton>}
      >
        <div className="gestion-dos">
          <Calendario label="Desde" value={exportDesde} onChange={setExportDesde} sx={{ width: '100%' }} />
          <Calendario label="Hasta" value={exportHasta} onChange={setExportHasta} sx={{ width: '100%' }} />
        </div>
      </Ventana>

      {/* ── Vista previa de documento ── */}
      <Ventana
        abierta={!!previewRow} onCerrar={() => setPreviewRow(null)} ancho="md" Icono={VisibilityIcon}
        titulo={previewNombre || 'Documento'} subtitulo={previewTipo === 'general' ? 'Soporte de la entrega' : undefined}
        acciones={<Boton tipo="primario" startIcon={<DownloadIcon />} onClick={() => descargar(previewRow, previewTipo)}>Descargar</Boton>}
      >
        {vistaPrevia({ esPdfV: esPdf, cargando: previewLoading, error: previewError, blob: previewBlobUrl, esImg: esImagen, img: previewImgUrl, nombre: previewNombre })}
      </Ventana>

      {/* ── Nueva factura ── */}
      <Ventana
        abierta={facturaModalOpen} onCerrar={() => setFacturaModalOpen(false)} ancho="md" Icono={ReceiptLongIcon}
        titulo={`Nueva factura — ${empresa}`} subtitulo="Solo se muestran documentos que todavía no están en otra factura."
        acciones={<Boton tipo="primario" onClick={crearFactura} disabled={facturaGuardando}>{facturaGuardando ? 'Creando…' : 'Crear factura'}</Boton>}
      >
        <div className="gestion-forma">
          {aviso}
          <div className="gestion-fila">
            <Calendario label="Desde" value={facturaDesde} onChange={setFacturaDesde} />
            <Calendario label="Hasta" value={facturaHasta} onChange={setFacturaHasta} />
            <Boton grande onClick={buscarCandidatosFactura} disabled={facturaBuscando}>{facturaBuscando ? 'Buscando…' : 'Buscar documentos'}</Boton>
          </div>
          <div className="gestion-caja">
            {facturaCandidatos.length === 0 ? (
              <div className="gestion-hueco">{facturaBuscando ? 'Buscando…' : 'Sin resultados — ajusta el rango y busca.'}</div>
            ) : (
              <table className="ui-table gestion-mini">
                <colgroup><col style={{ width: 48 }} /><col style={{ width: '28%' }} /><col /><col style={{ width: 110 }} /><col style={{ width: 120 }} /></colgroup>
                <thead>
                  <tr>
                    <th>
                      <Checkbox
                        size="small" inputProps={{ 'aria-label': 'Seleccionar todos' }}
                        checked={facturaSeleccionados.length === facturaCandidatos.length}
                        onChange={() => setFacturaSeleccionados((prev) => (prev.length === facturaCandidatos.length ? [] : facturaCandidatos.map((c) => c._id)))}
                      />
                    </th>
                    <th colSpan={4}>Seleccionar todos ({facturaCandidatos.length})</th>
                  </tr>
                </thead>
                <tbody>
                  {facturaCandidatos.map((c) => (
                    <tr key={c._id}>
                      <td><Checkbox size="small" checked={facturaSeleccionados.includes(c._id)} onChange={() => toggleCandidatoFactura(c._id)} /></td>
                      <td title={c.cliente}><b>{c.cliente}</b></td>
                      <td title={c.tipoDocumento}>{c.tipoDocumento}</td>
                      <td>{fmtFecha(c.fecha)}</td>
                      <td>{fmtCosto(c.costo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="gestion-fila">
            <b style={{ fontSize: 13 }}>{facturaSeleccionados.length} seleccionado(s) — total: {fmtCosto(totalSeleccionadosFactura)}</b>
            {facturaSeleccionados.length > 0 && (
              <Boton startIcon={<DownloadIcon />} disabled={descargandoSoportes} onClick={descargarSoportesSeleccionados}>
                {descargandoSoportes ? 'Descargando…' : 'Descargar soportes seleccionados'}
              </Boton>
            )}
          </div>
          <div className="gestion-dos">
            <CampoTexto label="Número de factura" value={facturaNumero} onChange={setFacturaNumero} />
            <Calendario label="Fecha de factura" value={facturaFechaInput} onChange={setFacturaFechaInput} sx={{ width: '100%' }} />
          </div>
        </div>
      </Ventana>

      {/* ── Lista de facturas ── */}
      <input type="file" ref={acuseInputRef} style={{ display: 'none' }} onChange={onAcuseSeleccionado} accept=".pdf,.jpg,.jpeg,.png,.xml" />
      <Ventana
        abierta={facturasListOpen} onCerrar={() => setFacturasListOpen(false)} ancho="lg" Icono={FactCheckIcon}
        titulo={facturaDetalle ? `Factura ${facturaDetalle.numeroFactura}` : `Facturas — ${empresa}`}
        acciones={facturaDetalle ? <Boton tipo="borde" onClick={() => setFacturaDetalle(null)}><ArrowBackIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />Volver a la lista</Boton> : null}
      >
        {!facturaDetalle && (
          <div className="gestion-caja alta">
            {(facturasLoading || facturasList.length === 0) ? (
              <div className="gestion-hueco">{facturasLoading ? 'Cargando…' : 'Todavía no hay facturas creadas.'}</div>
            ) : (
              <table className="ui-table gestion-mini">
                <colgroup>{[10, 10, 11, 11, 12, 12, 12, 22].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
                <thead><tr>{['Número', 'Fecha', 'Documentos', 'Total', 'Pedido', 'Entrada', 'Acuse SAT', ''].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {facturasList.map((f) => (
                    <tr key={f._id}>
                      <td><b>{f.numeroFactura}</b></td>
                      <td>{fmtFecha(f.fecha) || '—'}</td>
                      <td>{f.cantidadDocumentos}</td>
                      <td>{fmtCosto(f.total)}</td>
                      {['pedido', 'entrada'].map((campo) => (
                        <td key={campo}>
                          {f[campo] ? f[campo] : puedeFacturar ? (
                            <div className="gestion-botones">
                              <input
                                className="gestion-captura" value={draftPrimeraCaptura(f)[campo]} placeholder="—" aria-label={campo}
                                onChange={(e) => editarPrimeraCaptura(f, campo, e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') guardarPrimeraCaptura(f, campo); }}
                              />
                              {draftPrimeraCaptura(f)[campo] && (
                                <Boton disabled={guardandoCapturaId === f._id} onClick={() => guardarPrimeraCaptura(f, campo)}>{guardandoCapturaId === f._id ? '…' : 'Guardar'}</Boton>
                              )}
                            </div>
                          ) : '—'}
                        </td>
                      ))}
                      <td>
                        {f.acuseNombre ? (
                          <Boton onClick={() => abrirPreviewAcuse(f)}>Ver acuse</Boton>
                        ) : puedeFacturar ? (
                          <Boton tipo="borde" disabled={subiendoAcuseId === f._id} onClick={() => pedirAcuse(f)}>{subiendoAcuseId === f._id ? 'Subiendo…' : 'Subir acuse'}</Boton>
                        ) : <span className="gestion-nada">Sin acuse</span>}
                      </td>
                      <td>
                        <div className="gestion-botones">
                          <Boton onClick={() => verDetalleFactura(f._id)}>Ver</Boton>
                          {esAdmin && <Boton tipo="borde" onClick={() => abrirEditarFactura(f)}>Editar</Boton>}
                          {esAdmin && <Boton tipo="peligro" onClick={() => eliminarFactura(f._id)}>Eliminar</Boton>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
        {facturaDetalle && (facturaDetalleLoading ? (
          <div className="gestion-hueco">Cargando…</div>
        ) : (
          <div className="gestion-forma">
            <div className="gestion-fila" style={{ fontSize: 13 }}>
              <span>Fecha: <b>{fmtFecha(facturaDetalle.fecha) || '—'}</b></span>
              <span>Total: <b>{fmtCosto(facturaDetalle.total)}</b></span>
              {facturaDetalle.pedido && <span>Pedido: <b>{facturaDetalle.pedido}</b></span>}
              {facturaDetalle.entrada && <span>Entrada: <b>{facturaDetalle.entrada}</b></span>}
              {facturaDetalle.acuseNombre ? <Boton onClick={() => abrirPreviewAcuse(facturaDetalle)}>Ver acuse</Boton> : <span className="gestion-nada">Sin acuse</span>}
            </div>
            <div className="gestion-caja alta">
              <table className="ui-table gestion-mini">
                <thead><tr>{['Entrego', 'Tipo de documento', 'Fecha', 'Costo'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {(facturaDetalle.tramites || []).map((t) => (
                    <tr key={t._id}><td><b>{t.cliente}</b></td><td>{t.tipoDocumento}</td><td>{fmtFecha(t.fecha)}</td><td>{fmtCosto(t.costo)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </Ventana>

      {/* ── Editar factura (requiere clave de administrador) ── */}
      <Ventana
        abierta={!!facturaEditando} onCerrar={cerrarEditarFactura} ancho="xs" Icono={EditIcon}
        titulo={`Editar factura ${facturaEditando?.numeroFactura || ''}`}
        acciones={<Boton tipo="primario" onClick={guardarEdicionFactura} disabled={facturaEditGuardando}>{facturaEditGuardando ? 'Guardando…' : 'Guardar'}</Boton>}
      >
        {facturaEditForm && (
          <div className="gestion-forma">
            <CampoTexto label="Número de factura" value={facturaEditForm.numeroFactura} onChange={(v) => setFacturaEditForm((p) => ({ ...p, numeroFactura: v }))} />
            <div className="gestion-dos">
              <Calendario label="Fecha de factura" value={facturaEditForm.fecha} onChange={(v) => setFacturaEditForm((p) => ({ ...p, fecha: v }))} sx={{ width: '100%' }} />
              <CampoTexto label="Total" type="number" value={facturaEditForm.total} onChange={(v) => setFacturaEditForm((p) => ({ ...p, total: v }))} />
              <CampoTexto label="Pedido" value={facturaEditForm.pedido} onChange={(v) => setFacturaEditForm((p) => ({ ...p, pedido: v }))} />
              <CampoTexto label="Entrada" value={facturaEditForm.entrada} onChange={(v) => setFacturaEditForm((p) => ({ ...p, entrada: v }))} />
            </div>
            <div className="gestion-soporte">
              <div><b>Acuse SAT</b><small>{facturaEditando?.acuseNombre || 'Sin subir'}</small></div>
              {facturaEditando?.acuseNombre && <Boton onClick={() => abrirPreviewAcuse(facturaEditando)}>Ver</Boton>}
              <Boton tipo="borde" disabled={subiendoAcuseId === facturaEditando?._id} onClick={() => pedirAcuse(facturaEditando)}>
                {subiendoAcuseId === facturaEditando?._id ? 'Subiendo…' : facturaEditando?.acuseNombre ? 'Reemplazar' : 'Subir acuse'}
              </Boton>
            </div>
            <CampoTexto
              label="Contraseña de administrador" type="password" value={facturaEditForm.adminPassword}
              onChange={(v) => setFacturaEditForm((p) => ({ ...p, adminPassword: v }))}
              onKeyDown={(e) => { if (e.key === 'Enter' && !facturaEditGuardando) guardarEdicionFactura(); }}
              inputProps={{ 'aria-label': 'Contraseña de administrador', 'data-sin-mayusculas': true, autoComplete: 'new-password' }}
            />
            {facturaEditError && <Nota tono="error">{facturaEditError}</Nota>}
          </div>
        )}
      </Ventana>

      {/* ── Vista previa del acuse SAT (encima de las demás) ── */}
      <Ventana
        abierta={!!previewAcuseFactura} onCerrar={() => setPreviewAcuseFactura(null)} ancho="md" Icono={VisibilityIcon}
        titulo={`Acuse SAT — Factura ${previewAcuseFactura?.numeroFactura || ''}`}
        acciones={<Boton tipo="primario" startIcon={<DownloadIcon />} onClick={() => descargarAcuse(previewAcuseFactura._id)}>Descargar</Boton>}
      >
        {vistaPrevia({ esPdfV: acuseEsPdf, cargando: previewAcuseLoading, error: previewAcuseError, blob: previewAcuseBlobUrl, esImg: acuseEsImagen, img: previewAcuseImgUrl, nombre: 'Acuse SAT' })}
      </Ventana>
    </div>
  );
}
