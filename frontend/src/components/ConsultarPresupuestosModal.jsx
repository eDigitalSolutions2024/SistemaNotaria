import React, { useEffect, useMemo, useState } from "react";
import SearchIcon from '@mui/icons-material/RequestQuoteOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import HistoryIcon from '@mui/icons-material/History';
import Boton from './ui/Boton';
import Buscador from './ui/Buscador';
import CampoTexto from './ui/CampoTexto';
import Nota from './ui/Nota';
import Paginacion from './ui/Paginacion';
import Ventana from './ui/Ventana';
import usePreferencia from './ui/usePreferencia';

export default function ConsultarPresupuestosModal({
  open,
  onClose,
  api,
  clienteIdNumber, // si tu backend filtra por idCliente numérico
  onPick,
  isAdmin = false, // "Cargar" (= editar) solo lo puede hacer un administrador
}) {
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(undefined);

  // Popup password
  const [askPwd, setAskPwd] = useState(false);
  const [pwd, setPwd] = useState("");
  const [pwdErr, setPwdErr] = useState("");
  const [pendingPick, setPendingPick] = useState(null);

  // Historial de versiones (solo aparece si el presupuesto ya fue editado)
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyPresupuesto, setHistoryPresupuesto] = useState(null);
  const [historyItems, setHistoryItems] = useState([]);

  const [limit, setLimit] = usePreferencia('presupuestos.porPagina', 10, [10, 15]);
  const baseURL = useMemo(() => api.defaults.baseURL.replace(/\/$/, ""), [api.defaults.baseURL]);

  const fetchData = async () => {
    try {
      setLoading(true);
      setErr("");

      // ✅ Ajusta params según tu backend
      const params = { page, limit };

      // filtro por cliente (numérico) si lo soportas
      if (clienteIdNumber) params.idCliente = clienteIdNumber;

      // búsqueda general
      if (debouncedQ.trim()) params.q = debouncedQ.trim();

      const res = await api.get("/presupuestos", { params });

      // soporta ambos formatos: {items: []} o []
      const data = res.data?.items || res.data || [];
      setItems(Array.isArray(data) ? data : []);
      setTotal(Number.isFinite(res.data?.total) ? res.data.total : undefined);
    } catch (e) {
      console.error(e);
      setErr("No se pudieron cargar los presupuestos");
    } finally {
      setLoading(false);
    }
  };

  // Búsqueda en tiempo real: espera a que el usuario deje de escribir
  // (400ms) antes de disparar la búsqueda, y regresa a la página 1.
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      setDebouncedQ(q);
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, open]);

  useEffect(() => {
    if (!open) return;
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, page, debouncedQ, limit]);

  // Enter en el campo de búsqueda: dispara al instante, sin esperar el debounce
  const searchNow = () => {
    setDebouncedQ(q);
    setPage(1);
  };

  const openPasswordPrompt = (p) => {
    setPendingPick(p);
    setPwd("");
    setPwdErr("");
    setAskPwd(true);
  };

  const confirmPasswordAndPick = () => {
    // ✅ contraseña fija
    const MASTER = "Not17cdj";

    if (pwd !== MASTER) {
      setPwdErr("Contraseña incorrecta");
      return;
    }

    setAskPwd(false);
    if (onPick && pendingPick) onPick(pendingPick);
    setPendingPick(null);
  };

  // "Ver PDF": si el presupuesto nunca se editó, abre el PDF directo (igual
  // que siempre). Si tiene historial, muestra un modal para elegir cuál ver
  // (actual, o cualquier versión anterior/posterior a una edición puntual).
  const verPdf = async (p) => {
    try {
      const res = await api.get(`/presupuestos/${p._id}/versiones`);
      const versiones = res.data?.data || [];
      if (!versiones.length) {
        window.open(`${baseURL}/presupuestos/${p._id}/pdf`, "_blank");
        return;
      }
      setHistoryPresupuesto(p);
      setHistoryItems(versiones);
      setHistoryOpen(true);
    } catch (e) {
      console.error(e);
      window.open(`${baseURL}/presupuestos/${p._id}/pdf`, "_blank");
    }
  };

  const abrirPdf = (ruta) => window.open(`${baseURL}/presupuestos/${ruta}`, "_blank");

  return (
    <>
      <Ventana
        abierta={open} onCerrar={onClose} ancho="lg" Icono={SearchIcon}
        titulo="Consultar presupuestos" subtitulo="Abra el PDF o cargue uno para editarlo."
      >
        <div onKeyDown={(e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") searchNow(); }}>
          <Buscador principal placeholder="Buscar por cliente, número de cliente, trámite o ID…" value={q} onChange={setQ} sx={{ width: '100%' }} />
        </div>
        {err && <Nota tono="error">{err}</Nota>}
        <div className="pres-lista-caja">
          <table className="ui-table gestion-mini pres-lista">
            <colgroup>
              {[11, 27, 14, 17, 13, 18].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}
            </colgroup>
            <thead><tr>{['Fecha', 'Cliente', 'Trámite', 'Creado por', 'Total', 'Acciones'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {(loading || !items.length) && (
                <tr><td colSpan={6} className="gestion-hueco">{loading ? "Cargando…" : "No hay presupuestos."}</td></tr>
              )}
              {!loading && items.map((p) => {
                const cliente = `${p.cliente?.idCliente ? `${p.cliente.idCliente} - ` : ""}${p.cliente?.nombre || p.nombreCliente || "(sin nombre)"}`;
                return (
                  <tr key={p._id}>
                    <td>{new Date(p.createdAt || p.fecha).toLocaleDateString("es-MX")}</td>
                    <td title={cliente}><b>{cliente}</b></td>
                    <td title={p.tipoTramite}>{p.tipoTramite || "-"}</td>
                    <td title={p.responsable}>{p.responsable || "-"}</td>
                    <td>{(Number(p.totalPresupuesto) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" })}</td>
                    <td>
                      <div className="gestion-botones">
                        <Boton tipo="borde" onClick={() => verPdf(p)}>Ver PDF</Boton>
                        {isAdmin && <Boton title="Editar este presupuesto (requiere contraseña)" onClick={() => openPasswordPrompt(p)}>Cargar</Boton>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Paginacion
          total={total} nombre="presupuestos" porPagina={limit} pagina={page}
          paginas={total === undefined ? undefined : Math.ceil(total / limit)}
          haySiguiente={!loading && (total === undefined ? items.length === limit : page * limit < total)}
          onPagina={setPage} onPorPagina={(n) => { setLimit(n); setPage(1); }}
        />
      </Ventana>

      <Ventana
        abierta={askPwd} onCerrar={() => setAskPwd(false)} ancho="xs" Icono={LockIcon}
        titulo="Confirmación" subtitulo="Para cargar este presupuesto al formulario, ingresa la contraseña."
        acciones={<Boton tipo="primario" onClick={confirmPasswordAndPick} disabled={!pwd}>Confirmar</Boton>}
      >
        <div className="gestion-forma">
          <CampoTexto
            label="Contraseña" type="password" value={pwd} onChange={setPwd} autoFocus
            onKeyDown={(e) => { if (e.key === "Enter") confirmPasswordAndPick(); }}
            inputProps={{ 'aria-label': 'Contraseña', 'data-sin-mayusculas': true, autoComplete: 'new-password' }}
          />
          {pwdErr && <Nota tono="error">{pwdErr}</Nota>}
        </div>
      </Ventana>

      {/* Historial de versiones — solo aparece si el presupuesto ya se editó */}
      <Ventana abierta={historyOpen} onCerrar={() => setHistoryOpen(false)} Icono={HistoryIcon} titulo="Historial de cambios">
        <div className="gestion-forma">
          <div className="gestion-soporte">
            <div><b>Versión actual</b></div>
            <Boton onClick={() => abrirPdf(`${historyPresupuesto._id}/pdf`)}>Ver PDF</Boton>
          </div>
          {historyItems.map((v) => (
            <div key={v._id} className="pres-version">
              <small>{new Date(v.fecha || v.createdAt).toLocaleString("es-MX")}</small>
              <div><b>Motivo:</b> {v.motivo || "-"}</div>
              <small>Solicitado por: <b>{v.solicitanteNombre || "-"}</b> · Modificado por: <b>{v.modificadoPorNombre || "-"}</b></small>
              <div className="gestion-botones">
                <Boton tipo="borde" onClick={() => abrirPdf(`${historyPresupuesto._id}/versiones/${v._id}/pdf?tipo=anterior`)}>Ver antes</Boton>
                {v.versionNueva
                  ? <Boton tipo="borde" onClick={() => abrirPdf(`${historyPresupuesto._id}/versiones/${v._id}/pdf?tipo=nueva`)}>Ver después</Boton>
                  : <span style={{ fontSize: 13, color: '#b91c1c' }}>Eliminado</span>}
              </div>
            </div>
          ))}
        </div>
      </Ventana>
    </>
  );
}
