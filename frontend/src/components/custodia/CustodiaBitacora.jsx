// frontend/src/components/custodia/CustodiaBitacora.jsx
// Pantalla dedicada: estado actual de custodia de todos los trámites, y el
// historial completo (bitácora) de movimientos, con filtros.
import React, { useEffect, useMemo, useState, useCallback } from "react";
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import axios from "axios";
import { useAuth } from "../../auth/AuthContext";
import CustodiaControl from "./CustodiaControl";
import { ACCION_LABEL, ESTADOS, estadoInfo, fmtFechaHora } from "./custodiaConstants";
import AssignmentTurnedInIcon from "@mui/icons-material/AssignmentTurnedIn";
import HistoryIcon from "@mui/icons-material/History";
import Buscador from "../ui/Buscador";
import Encabezado from "../ui/Encabezado";
import Paginacion from "../ui/Paginacion";
import Selector from "../ui/Selector";
import Tabla from "../ui/Tabla";
import useAltoDisponible from "../ui/useAltoDisponible";
import usePreferencia from "../ui/usePreferencia";
import useDireccion from '../ui/useDireccion';
import "../ui/base.css";

const API = process.env.REACT_APP_API_URL || "http://localhost:8010/api";

const PESTANAS = [
  { id: "actual", texto: "Estado actual", Icono: AssignmentTurnedInIcon },
  { id: "historial", texto: "Historial completo", Icono: HistoryIcon },
];
const DETALLE = {
  actual: "Dónde está cada expediente en este momento.",
  historial: "Todos los movimientos de custodia.",
};
const TIPOS = ["Protocolito", "Escritura"].map((v) => ({ valor: v, texto: v }));
const ESTADOS_FILTRO = Object.entries(ESTADOS).map(([valor, e]) => ({ valor, texto: e.label }));
const ACCIONES = Object.entries(ACCION_LABEL).map(([valor, texto]) => ({ valor, texto }));

export default function CustodiaBitacora() {
  const { token } = useAuth();
  const authCfg = useMemo(() => ({ headers: { Authorization: `Bearer ${token}` } }), [token]);
  const [tab, setTab] = usePreferencia("custodia.pestana", "actual", ["actual", "historial"]);
  const anim = useDireccion(tab === "actual" ? 0 : 1);
  const [refPantalla, alto] = useAltoDisponible();

  return (
    <div ref={refPantalla} className="ui-pantalla ui-llena" style={{ height: alto }}>
      <Encabezado titulo="Custodia de documentos" Icono={SwapHorizIcon} detalle={DETALLE[tab]} pestanas={PESTANAS} activa={tab} onCambiar={setTab} />
      <div key={tab} className={`ui-cuerpo ui-columna ${anim}`}>
        {tab === "actual" ? <EstadoActual authCfg={authCfg} /> : <Historial authCfg={authCfg} />}
      </div>
    </div>
  );
}

function EstadoActual({ authCfg }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tipoTramite, setTipoTramite] = useState("");
  const [estado, setEstado] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = usePreferencia("custodia.porPagina", 10, [10, 15]);
  useEffect(() => setPage(1), [tipoTramite, estado, q, limit]);
  const totalPages = Math.max(1, Math.ceil(items.length / limit));
  const actual = Math.min(page, totalPages); // al cambiar de estado un trámite puede salir de la lista
  const pagina = items.slice((actual - 1) * limit, actual * limit);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API}/custodia/estado-actual`, {
        ...authCfg,
        params: { tipoTramite: tipoTramite || undefined, estado: estado || undefined, q: q || undefined },
      });
      setItems(Array.isArray(data?.data) ? data.data : []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipoTramite, estado, q]);

  useEffect(() => {
    const t = setTimeout(cargar, 250); // debounce por el buscador
    return () => clearTimeout(t);
  }, [cargar]);

  return (
    <>
      <div className="ui-toolbar ui-filtros">
        <Buscador label="Buscar" placeholder="Ej. Juan Pérez, Wilber, 14119…" value={q} onChange={setQ} sx={{ flex: 1, minWidth: 260 }} />
        <Selector label="Tipo" textoVacio="Todos" sinBusqueda value={tipoTramite} onChange={setTipoTramite} opciones={TIPOS} />
        <Selector label="Estado" textoVacio="Todos los estados" value={estado} onChange={setEstado} opciones={ESTADOS_FILTRO} sx={{ width: 240 }} />
      </div>

      <Tabla
        renglones={limit} clave={`${actual}-${limit}`} cargando={loading}
        columnas={[
          { titulo: "Tipo", ancho: "11%" }, { titulo: "#", ancho: "9%" }, { titulo: "Cliente", ancho: "17%" }, { titulo: "Abogado asignado", ancho: "16%" },
          { titulo: "Estado", ancho: "16%" }, { titulo: "Actualizado", ancho: "11%" }, { titulo: "Acción", ancho: "20%" },
        ]}
      >
        {pagina.map((it) => {
          const info = estadoInfo(it.custodia?.estado);
          const pendiente = it.custodia?.estado === "ENTREGADO_PENDIENTE_CONFIRMACION" && it.custodia?.abogadoNombre;
          const ultima = `${it.custodia?.actualizadoPor ? `${it.custodia.actualizadoPor} · ` : ""}${fmtFechaHora(it.custodia?.actualizadoEn)}`;
          return (
            <tr key={`${it.tipoTramite}-${it.control}`}>
              <td>{it.tipoTramite}</td>
              <td><strong>#{it.control}</strong></td>
              <td title={it.cliente}>{it.cliente || "—"}</td>
              <td title={it.abogadoAsignado}>{it.abogadoAsignado || "—"}</td>
              <td title={pendiente ? `${info.label} · ${it.custodia.abogadoNombre}` : info.label}>
                <span key={it.custodia?.estado} className="ui-accion ui-cambia" style={{ background: info.bg, color: info.color }}>{info.label}</span>
                {pendiente && <small className="ui-conteo"> {it.custodia.abogadoNombre}</small>}
              </td>
              <td className="ui-conteo" title={ultima}>{ultima}</td>
              <td>
                <CustodiaControl
                  tipoTramite={it.tipoTramite}
                  control={it.control}
                  custodia={it.custodia}
                  abogadoAsignado={it.abogadoAsignado}
                  compact
                  sinEstado
                  onChanged={(nueva) =>
                    setItems((prev) =>
                      prev.map((p) =>
                        p.tipoTramite === it.tipoTramite && p.control === it.control
                          ? { ...p, custodia: nueva }
                          : p
                      )
                    )
                  }
                />
              </td>
            </tr>
          );
        })}
      </Tabla>

      <Paginacion total={items.length} nombre="trámites" pagina={actual} paginas={totalPages} onPagina={setPage} porPagina={limit} onPorPagina={setLimit} />
    </>
  );
}

function Historial({ authCfg }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [tipoTramite, setTipoTramite] = useState("");
  const [q, setQ] = useState("");
  const [accion, setAccion] = useState("");
  const [limit, setLimit] = usePreferencia("custodia.historial.porPagina", 15, [10, 15]);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API}/custodia/eventos`, {
        ...authCfg,
        params: {
          tipoTramite: tipoTramite || undefined,
          q: q || undefined,
          accion: accion || undefined,
          page,
          limit,
        },
      });
      setItems(data?.data?.items || []);
      setTotal(data?.data?.total || 0);
    } catch {
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipoTramite, q, accion, page, limit]);

  useEffect(() => {
    const t = setTimeout(cargar, 250);
    return () => clearTimeout(t);
  }, [cargar]);

  useEffect(() => setPage(1), [tipoTramite, q, accion, limit]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <>
      <div className="ui-toolbar ui-filtros">
        <Buscador label="Buscar" placeholder="Ej. 14119, Wilber, Juan Pérez…" value={q} onChange={setQ} sx={{ flex: 1, minWidth: 260 }} />
        <Selector label="Tipo" textoVacio="Todos" sinBusqueda value={tipoTramite} onChange={setTipoTramite} opciones={TIPOS} />
        <Selector label="Acción" textoVacio="Todas las acciones" value={accion} onChange={setAccion} opciones={ACCIONES} sx={{ width: 260 }} />
      </div>

      <Tabla
        renglones={limit} clave={items[0]?._id || "vacio"} cargando={loading} vacio="Sin movimientos."
        columnas={[{ titulo: "Fecha", ancho: "17%" }, { titulo: "Tipo", ancho: "11%" }, { titulo: "#", ancho: "8%" }, { titulo: "Acción", ancho: "22%" }, { titulo: "De", ancho: "21%" }, { titulo: "Para", ancho: "21%" }]}
      >
        {items.map((ev) => (
          <tr key={ev._id}>
            <td>{fmtFechaHora(ev.createdAt)}</td>
            <td>{ev.tipoTramite}</td>
            <td><strong>#{ev.control}</strong></td>
            <td><span className="ui-accion">{ACCION_LABEL[ev.accion] || ev.accion}</span></td>
            <td title={ev.deUsuarioNombre}>{ev.deUsuarioNombre || "—"}</td>
            <td title={ev.paraUsuarioNombre}>{ev.paraUsuarioNombre || "—"}</td>
          </tr>
        ))}
      </Tabla>

      <Paginacion total={total} nombre="movimientos" pagina={page} paginas={totalPages} onPagina={setPage} porPagina={limit} onPorPagina={setLimit} />
    </>
  );
}
