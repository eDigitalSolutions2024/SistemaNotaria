// frontend/src/components/ConsultarRecibos.jsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { DataGrid } from '@mui/x-data-grid';
import { avisar } from './ui/dialogos';
import columnaOpciones, { AyudaOpciones } from './ui/columnaOpciones';
import Boton from './ui/Boton';
import Buscador from './ui/Buscador';
import Calendario from './ui/Calendario';
import CampoTexto from './ui/CampoTexto';
import Ventana, { Datos } from './ui/Ventana';
import useAltoDisponible from './ui/useAltoDisponible';
import '../css/Escrituras.css';
import '../css/ConsultarRecibos.css';

const API = process.env.REACT_APP_API_URL || 'http://localhost:4000';

const sinAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Helper: sacar role del JWT guardado en localStorage como "token"
function getRoleFromToken() {
  try {
    let token = localStorage.getItem('token');
    if (!token) return null;

    // quita "Bearer "
    token = token.replace(/^Bearer\s+/i, '');

    const [, b64] = token.split('.');
    if (!b64) return null;

    const json = JSON.parse(atob(b64.replace(/-/g, '+').replace(/_/g, '/')));

    const raw =
      json.role ??
      json.rol ??
      json.roles?.[0] ??
      json.user?.role ??
      json.user?.rol ??
      null;

    return raw ? String(raw).toUpperCase() : null;
  } catch {
    return null;
  }
}


export default function ConsultarRecibos({ onOpenRecibo }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [error, setError] = useState(null);

  // recibo abierto en el panel lateral
  const [elegido, setElegido] = useState(null);
  const [refTabla, altoTabla] = useAltoDisponible(16, 360);
  const [pagina, setPagina] = useState({ page: 0, pageSize: 10 });
  const [hayMas, setHayMas] = useState(false);
  const peticion = useRef(0);

  // lista de abogados detectados para el modal de exportación
  const [abogadosSet, setAbogadosSet] = useState([]);

  // --- modal de exportación ---
  const [openExport, setOpenExport] = useState(false);
  const [exDesde, setExDesde] = useState('');
  const [exHasta, setExHasta] = useState('');
  const [exAbogadoQ, setExAbogadoQ] = useState('');
  const [exAbogadosSel, setExAbogadosSel] = useState([]);

  // --- modal de cancelación ---
  const [openCancel, setOpenCancel] = useState(false);
  const [cancelMotivo, setCancelMotivo] = useState('');
  const [cancelTarget, setCancelTarget] = useState(null); // { id, numero, cliente, total }

  // --- modal para ver motivo ---
  const [openReason, setOpenReason] = useState(false);
  const [reasonTarget, setReasonTarget] = useState(null); // { numero, motivo, fecha, usuarioNombre }

  // role
  const [role, setRole] = useState(null);
  useEffect(() => { setRole(getRoleFromToken()); }, []);


  useEffect(() => {
  const local = getRoleFromToken();
  if (local) { setRole(local); return; }

  // Fallback: pide /auth/me (ajusta la ruta a tu API)
  axios.get(`${API}/auth/me`, { withCredentials: true })
    .then(({ data }) => setRole(String(data?.role || data?.user?.role || '').toUpperCase()))
    .catch(() => setRole(null));
}, []);

  const fetchData = async () => {
    const turno = ++peticion.current; // si llega tarde una respuesta anterior, se ignora
    try {
      setLoading(true);
      setError(null);
      const params = { limit: 5000 };
      if (desde) params.desde = desde;
      if (hasta) params.hasta = hasta;
      params.estatus = 'Todos'; // <- mostrar Activos y Cancelados

      const { data } = await axios.get(`${API}/recibos`, { params });
      if (turno !== peticion.current) return;
      setHayMas(Number(data?.total) > (data?.items?.length ?? 0));
      const mapped = (Array.isArray(data) ? data : data?.items || []).map((r, i) => ({
        id: r._id || r.id || i,
        ...r
      }));
      setRows(mapped);

      const uniq = Array.from(
        new Set(
          mapped.map(r => (r?.abogado || '').trim()).filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b, 'es'));
      setAbogadosSet(uniq);
    } catch (e) {
      console.error(e);
      if (turno !== peticion.current) return;
      setError('No se pudieron cargar los recibos.');
    } finally {
      if (turno === peticion.current) setLoading(false);
    }
  };

  // las fechas se aplican en cuanto se eligen; el texto se filtra al escribir
  useEffect(() => { fetchData(); }, [desde, hasta]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPagina((p) => ({ ...p, page: 0 })); }, [q, desde, hasta]);

  // Reemplaza tu onlyDate por esta:
const onlyDate = (d) => {
  if (!d) return '';

  // 1) Si ya es fecha "plana" (sin hora), respétala.
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    return d;
  }

  const dt = new Date(d);
  if (isNaN(dt)) return '';

  // 2) ¿Es exactamente medianoche en UTC? (caso típico guardado como 00:00:00Z)
  const isMidnightUTC =
    dt.getUTCHours() === 0 && dt.getUTCMinutes() === 0 && dt.getUTCSeconds() === 0;

  if (isMidnightUTC) {
    // Usa partes UTC para no “bajar” un día en la zona local
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const day = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  // 3) Para datetimes reales, muestra en horario local del usuario
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};


  const openCancelModal = (row) => {
    setCancelTarget({
      id: row._id || row.id,
      numero: (row._id || row.id) ? String(row._id || row.id).slice(-5).toUpperCase() : '',
      cliente: row.recibiDe || '',
      total: row.total ?? row.totalPagado ?? 0
    });
    setCancelMotivo('');
    setOpenCancel(true);
  };
  const closeCancelModal = () => setOpenCancel(false);

  const submitCancel = async () => {
    if (!cancelTarget?.id) return;
    if (!cancelMotivo.trim()) {
      avisar('Por favor escribe el motivo de la cancelación.');
      return;
    }
    try {
      setLoading(true);
      await axios.patch(`${API}/recibos/${cancelTarget.id}/cancel`, {
        motivo: cancelMotivo.trim()
      });
      setOpenCancel(false);
      await fetchData();
    } catch (e) {
      console.error(e);
      avisar('No se pudo cancelar el recibo.');
    } finally {
      setLoading(false);
    }
  };

  // abrir modal para ver motivo
  const openReasonModal = (row) => {
    const num = (row._id || row.id) ? String(row._id || row.id).slice(-5).toUpperCase() : '';
    setReasonTarget({
      numero: num,
      motivo: row?.cancelacion?.motivo || '(Sin motivo registrado)',
      fecha: row?.cancelacion?.fecha ? new Date(row.cancelacion.fecha) : null,
      usuarioNombre: row?.cancelacion?.usuarioNombre || ''
    });
    setOpenReason(true);
  };
  const closeReasonModal = () => setOpenReason(false);

  const fechaCorta = (d) => onlyDate(d).split('-').reverse().join('/');
  const pesos = (n) => `$${Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const folio = (r) => { const id = r?._id || r?.id || ''; return id ? String(id).slice(-5).toUpperCase() : ''; };
  const tramite = (r) => {
    const tipo = r?.tipoTramite || 'Otro';
    // solo Protocolito y Escritura tienen número de trámite propio
    return (tipo === 'Protocolito' || tipo === 'Escritura') && r?.control ? `${tipo} #${r.control}` : tipo;
  };

  // texto de cada recibo para buscar: cada palabra escrita debe aparecer, sin importar acentos
  const indice = useMemo(() => rows.map((r) => {
    const monto = Number(r.total ?? r.totalPagado ?? 0);
    return [r, sinAcentos([
      String(r._id || r.id || '').slice(-5), r.recibiDe, r.concepto, r.abogado, r.estatus, tramite(r), r.control,
      fechaCorta(r.fecha), monto, pesos(monto),
    ].join(' '))];
  }), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const palabras = sinAcentos(q).split(/\s+/).filter(Boolean);
  const visibles = palabras.length ? indice.filter(([, t]) => palabras.every((p) => t.includes(p))).map(([r]) => r) : rows;

  // los renglones reparten el alto libre para que la tabla no deje huecos
  const altoRenglon = Math.max(38, Math.min(64, Math.floor(((altoTabla || 540) - 44 - 52 - 4) / pagina.pageSize)));

  const columns = [
    { field: 'numeroRecibo', headerName: 'Recibo', width: 135, valueGetter: (_v, row) => folio(row) },
    { field: 'fecha', headerName: 'Fecha', width: 100, valueGetter: (_v, row) => onlyDate(row?.fecha), valueFormatter: (v) => String(v || '').split('-').reverse().join('/') },
    { field: 'recibiDe', headerName: 'Cliente', flex: 1.4, minWidth: 150 },
    { field: 'tipoTramite', headerName: 'Trámite', width: 130, valueGetter: (_v, row) => tramite(row) },
    { field: 'concepto', headerName: 'Concepto', flex: 1.3, minWidth: 130 },
    {
      field: 'total', headerName: 'Total', width: 115, type: 'number',
      valueGetter: (_v, row) => row?.total ?? row?.totalPagado ?? null,
      valueFormatter: (v) => (v === null || v === undefined ? '' : pesos(v)),
    },
    { field: 'abogado', headerName: 'Abogado', flex: 1, minWidth: 130, valueGetter: (_v, row) => row?.abogado || '' },
    {
      field: 'estatus', headerName: 'Estatus', width: 100,
      valueGetter: (_v, row) => row?.estatus || 'Activo',
      renderCell: (p) => <span className={`cr-estado ${p.value === 'Cancelado' ? 'no' : ''}`}><i />{p.value}</span>,
    },
  ];

  const actual = elegido ? visibles.find((r) => r.id === elegido) : null;
  const cancelado = actual?.estatus === 'Cancelado';
  const formas = (actual?.pagos || []).filter((x) => x?.forma)
    .map((x) => `${x.forma.charAt(0)}${x.forma.slice(1).toLowerCase()}${actual.pagos.length > 1 ? ` ${pesos(x.monto)}` : ''}`).join(', ');

  // --- exportación ---
  const openExportModal = () => {
    setExDesde(desde || '');
    setExHasta(hasta || '');
    setExAbogadoQ('');
    setExAbogadosSel([]);
    setOpenExport(true);
  };
  const closeExportModal = () => setOpenExport(false);

  const toggleExAbogado = (name) => {
    setExAbogadosSel(prev =>
      prev.includes(name) ? prev.filter(n => n !== name) : [...prev, name]
    );
  };

  const exportarExcel = async () => {
    try {
      const params = {};
      if (exDesde) params.desde = exDesde;
      if (exHasta) params.hasta = exHasta;
      if (exAbogadosSel.length) params.abogados = exAbogadosSel.join(',');
      if (exAbogadoQ.trim()) params.abogadoQ = exAbogadoQ.trim();
      if (q) params.q = q;
      params.estatus = 'Todos'; // <- incluir Activos y Cancelados
      
      const res = await axios.get(`${API}/recibos/export`, {
        params,
        responseType: 'blob'
      });

      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      const hoy = new Date();
      const y = hoy.getFullYear();
      const m = String(hoy.getMonth() + 1).padStart(2, '0');
      const d = String(hoy.getDate()).padStart(2, '0');
      a.href = url;
      a.download = `recibos_${y}-${m}-${d}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      closeExportModal();
    } catch (e) {
      console.error(e);
      avisar('No se pudo exportar el Excel.');
    }
  };

  return (
    <div className="cr">
      <div className="cr-barra">
        <Buscador value={q} onChange={setQ} placeholder="Buscar cliente, folio, trámite, importe…" sx={{ flex: 1, minWidth: 280 }} />
        <div className="cr-rango"><span>Desde</span><Calendario nombre="Desde" value={desde} onChange={setDesde} sx={{ width: 165 }} /></div>
        <div className="cr-rango"><span>Hasta</span><Calendario nombre="Hasta" value={hasta} onChange={setHasta} sx={{ width: 165 }} /></div>
        <Boton tipo="borde" onClick={() => { setQ(''); setDesde(''); setHasta(''); }}>Limpiar</Boton>
        <Boton tipo="exito" onClick={openExportModal}>Exportar Excel</Boton>
      </div>

      {hayMas && <div className="cr-nota">Se muestran los 5,000 más recientes; use las fechas para ver anteriores.</div>}
      {error && <div className="cr-error" role="alert">{error}</div>}

      <AyudaOpciones que="ver, imprimir y demás acciones del recibo" />
      <div ref={refTabla} className="esc-zona" style={{ height: altoTabla }}>
        <div className="esc-zona-tabla cr-tabla">
          <DataGrid
            rows={visibles}
            columns={[columnaOpciones, ...columns]}
            loading={loading}
            rowHeight={altoRenglon}
            columnHeaderHeight={44}
            disableRowSelectionOnClick
            pageSizeOptions={[10, 15]}
            paginationModel={pagina}
            onPaginationModelChange={setPagina}
            slotProps={{ baseTooltip: { placement: 'bottom' } }}
            onRowClick={(p) => setElegido((prev) => (prev === p.row.id ? null : p.row.id))}
            // fila roja si está cancelado
            getRowClassName={(params) => [params.row?.estatus === 'Cancelado' ? 'row-cancelado' : '', params.row.id === elegido ? 'row-elegida' : ''].join(' ')}
          />
        </div>

        {actual && (
          <aside className="esc-panel">
            <div className="esc-panel-cab">
              <div>
                <strong>Recibo #{folio(actual)}</strong>
                <em>{tramite(actual)}</em>
              </div>
              <button type="button" className="esc-panel-cerrar" onClick={() => setElegido(null)} aria-label="Cerrar detalle">×</button>
            </div>
            <p className="esc-panel-cliente">{actual.recibiDe || '—'}</p>
            <dl className="esc-panel-datos">
              <div><dt>Fecha</dt><dd>{fechaCorta(actual.fecha) || '—'}</dd></div>
              <div><dt>Estatus</dt><dd><span className={`cr-estado ${cancelado ? 'no' : ''}`}><i />{actual.estatus || 'Activo'}</span></dd></div>
              <div className="ancho"><dt>Abogado</dt><dd>{actual.abogado || '—'}</dd></div>
              <div className="ancho"><dt>Concepto</dt><dd>{actual.concepto || '—'}</dd></div>
              {formas && <div className="ancho"><dt>Forma de pago</dt><dd>{formas}</dd></div>}
            </dl>
            <dl className="esc-panel-importes">
              {actual.totalTramite != null && <div><dt>Total del trámite</dt><dd>{pesos(actual.totalTramite)}</dd></div>}
              <div><dt>Este recibo</dt><dd>{pesos(actual.total ?? actual.totalPagado)}</dd></div>
              {actual.restante != null && <div><dt>Restante</dt><dd>{pesos(actual.restante)}</dd></div>}
            </dl>
            <h4>Acciones</h4>
            <div className="cr-acciones">
              <Boton tipo="suave" fullWidth onClick={() => window.open(`${API}/recibos/${actual._id || actual.id}/pdf`, '_blank')}>Abrir PDF</Boton>
              {cancelado
                ? <Boton tipo="borde" fullWidth onClick={() => openReasonModal(actual)}>Ver motivo</Boton>
                : role === 'ADMIN' && <Boton tipo="peligro" fullWidth onClick={() => openCancelModal(actual)}>Cancelar recibo</Boton>}
            </div>
          </aside>
        )}
      </div>

      <Ventana
        abierta={openExport} onCerrar={closeExportModal} titulo="Exportar a Excel"
        acciones={<Boton tipo="exito" onClick={exportarExcel}>Exportar</Boton>}
      >
        {q.trim() && <p className="cr-nota">El Excel busca «{q.trim()}» tal como está escrito, solo en cliente, concepto, abogado, tipo y número de trámite.</p>}
        <div className="cr-dos">
          <Calendario nombre="Desde" label="Desde" value={exDesde} onChange={setExDesde} sx={{ width: '100%' }} />
          <Calendario nombre="Hasta" label="Hasta" value={exHasta} onChange={setExHasta} sx={{ width: '100%' }} />
        </div>
        <CampoTexto label="Buscar abogado (texto)" value={exAbogadoQ} onChange={setExAbogadoQ} placeholder="Escribe parte del nombre del abogado…" />
        <p className="cr-rotulo">Seleccionar abogados (opcional)</p>
        <div className="cr-abogados">
          {abogadosSet.length === 0 && <span>No hay abogados detectados en los resultados actuales.</span>}
          {abogadosSet.map((name) => (
            <label key={name}>
              <input type="checkbox" checked={exAbogadosSel.includes(name)} onChange={() => toggleExAbogado(name)} />
              <span>{name}</span>
            </label>
          ))}
        </div>
      </Ventana>

      <Ventana
        abierta={openCancel} onCerrar={closeCancelModal} titulo="Cancelar recibo" tono="rojo"
        acciones={<Boton tipo="peligro" onClick={submitCancel}>Confirmar cancelación</Boton>}
      >
        {cancelTarget && (
          <div className="cr-resumen">
            <div>
              <strong>{cancelTarget.cliente || '—'}</strong>
              <span>Recibo #{cancelTarget.numero}</span>
            </div>
            <b>{pesos(cancelTarget.total)}</b>
          </div>
        )}
        <p className="cr-aviso">El recibo quedará marcado como <b>Cancelado</b>.</p>
        <CampoTexto label="Motivo de cancelación *" value={cancelMotivo} onChange={setCancelMotivo} renglones={3} placeholder="Ej. se capturó mal el importe" />
      </Ventana>

      <Ventana abierta={openReason} onCerrar={closeReasonModal} titulo="Motivo de cancelación">
        {reasonTarget && (
          <>
            <Datos filas={[
              ['Recibo', `#${reasonTarget.numero}`],
              ['Cancelado por', reasonTarget.usuarioNombre],
              ['Fecha', reasonTarget.fecha?.toLocaleString('es-MX', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })],
            ]} />
            <p className="cr-rotulo">Motivo</p>
            <p className="cr-motivo">{reasonTarget.motivo}</p>
          </>
        )}
      </Ventana>
    </div>
  );
}
