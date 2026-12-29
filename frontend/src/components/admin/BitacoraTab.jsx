// frontend/src/components/admin/BitacoraTab.jsx
// Bitácora global de auditoría: quién hizo qué, cuándo, y desde qué IP.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import HistoryIcon from "@mui/icons-material/History";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import Ventana, { Datos, Seccion } from "../ui/Ventana";
import { leerDetalle, nombreCampo, nombreEquipo, nombreModulo, nombreNavegador, resumenDetalle } from "./detalleBitacora";
import { useAuth } from "../../auth/AuthContext";
import API_URL from "../../api";
import { fmtFechaHora } from "../custodia/custodiaConstants";
import siluetas from "../ui/Siluetas";
import Buscador from "../ui/Buscador";
import LimpiarFiltros from "../ui/LimpiarFiltros";
import Selector from "../ui/Selector";
import Calendario from "../ui/Calendario";
import Paginacion from "../ui/Paginacion";
import usePreferencia from "../ui/usePreferencia";

const ACCION_LABEL = {
  LOGIN_OK: "Inicio de sesión",
  LOGIN_FALLIDO: "Inicio de sesión fallido",
  CREAR_RECIBO: "Crear recibo",
  VER_DOCUMENTO: "Abrir documento",
  DESCARGAR_DOCUMENTO: "Descargar documento",
  CONSULTAR_EXPEDIENTE: "Abrir expediente",
  DESCARGAR_GENERALES: "Descargar generales",
  EXPORTAR_RECIBOS: "Excel de recibos",
  EXPORTAR_PROTOCOLITO: "Excel de Protocolito",
  EXPORTAR_ESCRITURAS: "Excel de Escrituras",
  EXPORTAR_CERVECERIA: "Excel de gestiones",
  CAMBIO_DATOS: "Cambio de datos",
  ENVIAR_RECIBO_WHATSAPP: "Recibo por WhatsApp",
  CANCELAR_RECIBO: "Cancelar recibo",
  CREAR_PRESUPUESTO: "Crear presupuesto",
  EDITAR_PRESUPUESTO: "Editar presupuesto",
  ELIMINAR_PRESUPUESTO: "Eliminar presupuesto",
  CREAR_ESCRITURA: "Tomar número de Escritura",
  EDITAR_ESCRITURA: "Editar Escritura",
  ELIMINAR_ESCRITURA: "Eliminar Escritura",
  CREAR_PROTOCOLITO: "Tomar número de Protocolito",
  EDITAR_PROTOCOLITO: "Editar Protocolito",
  ELIMINAR_PROTOCOLITO: "Eliminar Protocolito",
  CREAR_CLIENTE: "Registrar cliente",
  CLIENTE_REPETIDO: "Registró un cliente repetido",
  CREAR_DATOS_GENERALES: "Crear datos generales",
  FALLO_DATOS_GENERALES: "No se guardaron generales",
  EDITAR_DATOS_GENERALES: "Editar datos generales",
  ELIMINAR_DATOS_GENERALES: "Eliminar datos generales",
  CREAR_USUARIO: "Crear usuario",
  EDITAR_USUARIO: "Editar usuario",
  CAMBIAR_PASSWORD: "Cambiar contraseña",
  EDITAR_PERMISOS: "Editar permisos",
  ASIGNAR_SALA: "Asignar sala",
  LIBERAR_SALA: "Liberar sala",
  QUITAR_APARTADO_SALA: "Quitar apartado de sala",
  AGENDAR_CITA: "Agendar cita",
  APARTAR_SALA: "Apartar sala",
  CITA_ELIMINADA: "Eliminar cita",
  CONECTAR_OUTLOOK: "Conectar Outlook",
  DESCONECTAR_OUTLOOK: "Desconectar Outlook",
  ACCESO_DENEGADO: "Intento sin permiso",
  PUBLICAR_ANUNCIO: "Publicar anuncio",
  DESACTIVAR_ANUNCIO: "Desactivar anuncio",
  CREAR_BENEFICIARIO: "Registrar beneficiario",
  ACTUALIZAR_BENEFICIARIO: "Actualizar beneficiario",
  BAJA_BENEFICIARIO: "Baja de beneficiario",
  CREAR_FACTURA: "Registrar factura",
  ELIMINAR_ACUSE_FACTURA: "Eliminar acuse de factura",
  IMPORTAR_CERVECERIA: "Importar trámites",
  CREAR_TRAMITE_CERVECERIA: "Registrar trámite especial",
  EDITAR_TRAMITE_CERVECERIA: "Editar trámite especial",
  ESTATUS_TRAMITE_CERVECERIA: "Estatus de trámite especial",
  ELIMINAR_TRAMITE_CERVECERIA: "Eliminar trámite especial",
  ENVIAR_DOCUMENTO: "Enviar expediente",
  RECIBIR_DOCUMENTO: "Recibir expediente",
  ENTREGAR_DOCUMENTO: "Entregar expediente",
  CONFIRMAR_DOCUMENTO: "Confirmar expediente",
  CONFIGURAR_MODULO: "Configurar módulo",
  BRINCAR_VOLUMEN: "Saltar de volumen",
  DIGITALIZAR_EXPEDIENTE: "Subir documentos",
  ANULAR_DOC_DIGITAL: "Anular documento",
  CREAR_AVISO_PLD: "Generar aviso PLD",
  EDITAR_AVISO_PLD: "Editar aviso PLD",
  GENERAR_XML_PLD: "Generar XML PLD",
  REGISTRAR_ACUSE_PLD: "Registrar acuse PLD",
  RECHAZO_PLD: "Aviso PLD rechazado",
  VINCULAR_RECIBO: "Vincular recibo",
  DESVINCULAR_RECIBO: "Desvincular recibo",
};

// las acciones sin nombre propio se muestran legibles: ANULAR_DOC_DIGITAL → Anular doc digital
const nombreAccion = (a) => ACCION_LABEL[a] || String(a || "").replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
const esDelicada = (a) => /ELIMINA|CANCELAR|ANULAR|FALLIDO|DENEGADO|DESCONECTAR|DESVINCULAR|RECHAZO|BAJA/.test(a);
const claseAccion = (a) => `ui-accion${esDelicada(a) ? " alerta" : ""}`;
const fechaLarga = (v) => new Date(v).toLocaleString("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });

export default function BitacoraTab() {
  const { token } = useAuth();
  const authCfg = useMemo(() => ({ headers: { Authorization: `Bearer ${token}` } }), [token]);

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [acciones, setAcciones] = useState([]);

  const [accion, setAccion] = useState("");
  const [usuario, setUsuario] = useState("");
  const [usuarios, setUsuarios] = useState([]);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = usePreferencia("bitacora.porPagina", 15, [10, 15]);
  const [abierto, setAbierto] = useState(null); // movimiento que se está viendo completo
  const hayFiltros = !!(accion || usuario || desde || hasta || q);
  const limpiar = () => { setAccion(""); setUsuario(""); setDesde(""); setHasta(""); setQ(""); };

  useEffect(() => {
    axios
      .get(`${API_URL}/bitacora/acciones`, authCfg)
      .then(({ data }) => setAcciones(Array.isArray(data?.acciones) ? data.acciones : []))
      .catch(() => setAcciones([]));
    axios
      .get(`${API_URL}/abogados`, authCfg)
      .then(({ data }) => setUsuarios(Array.isArray(data) ? data : []))
      .catch(() => setUsuarios([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API_URL}/bitacora`, {
        ...authCfg,
        params: {
          accion: accion || undefined,
          usuario: usuario || undefined,
          desde: desde || undefined,
          hasta: hasta || undefined,
          q: q || undefined,
          page,
          limit,
        },
      });
      setItems(Array.isArray(data?.items) ? data.items : []);
      setTotal(data?.total || 0);
    } catch {
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accion, usuario, desde, hasta, q, page, limit]);

  useEffect(() => {
    const t = setTimeout(cargar, 250);
    return () => clearTimeout(t);
  }, [cargar]);

  useEffect(() => setPage(1), [accion, usuario, desde, hasta, q, limit]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <>
      <div className="ui-toolbar ui-filtros bit-filtros">
        <Buscador label="Buscar" placeholder="Nombre o número…" value={q} onChange={setQ} sx={{ flex: 1, minWidth: 150 }} />
        <Selector
          label="Usuario" textoVacio="Todos" value={usuario} onChange={setUsuario} sx={{ width: 160, minWidth: 0 }}
          opciones={usuarios.map((u) => ({ valor: String(u._id), texto: u.nombre }))}
        />
        <Selector
          label="Acción" textoVacio="Todas las acciones" value={accion} onChange={setAccion} sx={{ width: 190, minWidth: 0 }}
          opciones={acciones.map((a) => ({ valor: a, texto: nombreAccion(a) }))}
        />
        <Calendario label="Desde" value={desde} onChange={setDesde} max={hasta || undefined} />
        <Calendario label="Hasta" value={hasta} onChange={setHasta} min={desde || undefined} />
        <LimpiarFiltros activo={hayFiltros} onClick={limpiar} />
      </div>

      <div className="ui-table-wrap">
        <table className="ui-table ui-bitacora">
          <colgroup>
            <col style={{ width: 172 }} /><col style={{ width: 210 }} /><col style={{ width: 128 }} /><col style={{ width: 176 }} /><col />
          </colgroup>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Usuario</th>
              <th>IP</th>
              <th>Acción</th>
              <th>Detalle</th>
            </tr>
          </thead>
          <tbody key={items[0]?._id || "vacio"} className="ui-renglones">
            {items.map((ev) => (
              <tr key={ev._id} className="clic" tabIndex={0} title="Ver detalle completo" onClick={() => setAbierto(ev)} onKeyDown={(e) => e.key === "Enter" && setAbierto(ev)}>
                <td>{fmtFechaHora(ev.createdAt)}</td>
                <td className="bit-nombre">{ev.usuarioNombre || "Desconocido"}</td>
                <td className="ui-ip">{ev.ip || "—"}</td>
                <td><span className={claseAccion(ev.accion)}>{nombreAccion(ev.accion)}</span></td>
                <td>{resumenDetalle(ev)}</td>
              </tr>
            ))}
            {/* renglones de relleno: la tabla mide lo mismo en todas las páginas */}
            {loading && !items.length ? siluetas(limit, 5) : Array.from({ length: Math.max(0, limit - items.length) }, (_, i) => (
              <tr key={`vacio${i}`} className="vacio">
                <td colSpan={5}>{i === 0 && items.length === 0 ? (loading ? "Cargando…" : "Sin movimientos.") : "\u00a0"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Ventana
        abierta={!!abierto} onCerrar={() => setAbierto(null)}
        titulo={abierto ? nombreAccion(abierto.accion) : ""}
        subtitulo={abierto ? fechaLarga(abierto.createdAt) : ""}
        Icono={abierto && esDelicada(abierto.accion) ? WarningAmberIcon : HistoryIcon}
        tono={abierto && esDelicada(abierto.accion) ? "rojo" : "azul"}
      >
        {abierto && (
          <>
            <Datos filas={[
              ["Quién lo hizo", abierto.usuarioNombre || "Desconocido"],
              ["Desde qué equipo", nombreEquipo(abierto.ip)],
              ["Navegador", nombreNavegador(abierto.navegador)],
              ["Módulo", nombreModulo(abierto.entidad)],
              ["Número de registro", abierto.entidadId],
              ["Cliente", abierto.clienteId ? `#${abierto.clienteId}` : ""],
            ]} />
            <Seccion titulo="Qué pasó">
              <p className="ui-texto">{leerDetalle(abierto).texto || "Sin detalle registrado."}</p>
              {leerDetalle(abierto).cambios.length > 0 && (
                <ul className="ui-cambios">
                  {leerDetalle(abierto).cambios.map((c) => (
                    <li key={c.nombre}>{c.nombre}<span className={`ui-estado${c.activado ? " si" : ""}`}>{c.activado ? "Activado" : "Quitado"}</span></li>
                  ))}
                </ul>
              )}
            </Seccion>
            {abierto.cambios?.length > 0 && (
              <Seccion titulo="Qué cambió">
                <table className="bit-cambios">
                  <thead><tr><th>Dato</th><th>Antes</th><th>Después</th></tr></thead>
                  <tbody>
                    {abierto.cambios.map((x, i) => (
                      <tr key={i}>
                        <td>{nombreCampo(x.campo)}{x.modelo && <small>{nombreModulo(x.modelo)} · {x.tipo}</small>}</td>
                        <td className="antes">{x.antes || "—"}</td>
                        <td>{x.despues || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Seccion>
            )}
            {!abierto.cambios?.length && abierto.datos?.length > 0 && (
              <Seccion titulo="Lo que capturó">
                <table className="bit-cambios">
                  <tbody>{abierto.datos.map((x, i) => <tr key={i}><td>{nombreCampo(x.campo)}</td><td>{x.valor}</td></tr>)}</tbody>
                </table>
              </Seccion>
            )}
          </>
        )}
      </Ventana>

      <Paginacion total={total} nombre="movimientos" pagina={page} paginas={totalPages} onPagina={setPage} porPagina={limit} onPorPagina={setLimit} />
    </>
  );
}
