// frontend/src/components/custodia/CustodiaControl.jsx
// Celda de acción para las tablas de Escrituras/Protocolito: muestra el
// estado actual de custodia del expediente y, según el rol del usuario y el
// estado, el botón de la siguiente acción del flujo.
import React, { useMemo, useState } from "react";
import axios from "axios";
import { CircularProgress } from "@mui/material";
import { useAuth } from "../../auth/AuthContext";
import { estadoInfo } from "./custodiaConstants";
import SendIcon from "@mui/icons-material/Send";
import MoveToInboxIcon from "@mui/icons-material/MoveToInbox";
import AssignmentReturnIcon from "@mui/icons-material/AssignmentReturn";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import Boton from "../ui/Boton";
import { notificar } from "../ui/flotantes";
import "./custodia.css";

const API = process.env.REACT_APP_API_URL || "http://localhost:8010/api";

// todos los botones de custodia miden lo mismo, diga lo que diga cada uno
const MISMO_ANCHO = { "&.MuiButton-root.MuiButton-root": { width: 184 } };

const HECHO = { enviar: "enviado a recepción.", recibir: "marcado como recibido.", entregar: "entregado al abogado.", confirmar: "recepción confirmada." };

export default function CustodiaControl({ tipoTramite, control, custodia, abogadoAsignado, onChanged, compact, sinEstado }) {
  const { token, user } = useAuth();
  const authCfg = useMemo(() => ({ headers: { Authorization: `Bearer ${token}` } }), [token]);
  const role = String(user?.role || "").toUpperCase();
  const userId = Number(user?.id ?? user?._id);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const estado = custodia?.estado || "CON_ABOGADO";
  const info = estadoInfo(estado);

  const esAbogadoLike = ["ABOGADO", "ASISTENTE", "ADMIN"].includes(role);
  const esRecepcionLike = ["RECEPCION", "ADMIN"].includes(role);
  const esDestinatario = custodia?.abogadoId != null && Number(custodia.abogadoId) === userId;

  async function ejecutar(accion, body) {
    setBusy(true);
    setError("");
    try {
      const { data } = await axios.post(
        `${API}/custodia/${tipoTramite}/${control}/${accion}`,
        body || {},
        authCfg
      );
      if (data?.ok) {
        notificar(`${tipoTramite} #${control}: ${HECHO[accion]}`);
        onChanged?.(data.data.custodia);
        window.dispatchEvent(new Event('custodia-cambio')); // actualiza el aviso de arriba
      } else {
        setError(data?.msg || "No se pudo actualizar");
      }
    } catch (e) {
      setError(e?.response?.data?.msg || "No se pudo actualizar");
    } finally {
      setBusy(false);
    }
  }

  // Botones que aplican al estado actual — pueden ser varios a la vez
  // (p.ej. ADMIN ve tanto "Enviar" como "Marcar recibido" en CON_ABOGADO).
  const botones = [];

  if (estado === "CON_ABOGADO" && esAbogadoLike) {
    botones.push(
      <Boton key="enviar" sx={MISMO_ANCHO} startIcon={<SendIcon />} onClick={() => ejecutar("enviar")}>
        Enviar a recepción
      </Boton>
    );
  }

  if (estado === "ENVIADO_A_RECEPCION" && esRecepcionLike) {
    botones.push(
      <Boton key="recibir" sx={MISMO_ANCHO} tipo="exito" startIcon={<MoveToInboxIcon />} onClick={() => ejecutar("recibir")}>
        Marcar recibido
      </Boton>
    );
  }

  if (estado === "EN_RECEPCION" && esRecepcionLike) {
    // No hay a quién elegir: siempre se regresa al abogado que el propio
    // trámite tiene asignado (el backend lo resuelve solo).
    const texto = abogadoAsignado ? `Entregar a ${abogadoAsignado}` : "Entregar al abogado";
    botones.push(
      <Boton key="entregar" sx={MISMO_ANCHO} tipo="borde" title={texto} startIcon={<AssignmentReturnIcon />} onClick={() => ejecutar("entregar")}>
        {texto}
      </Boton>
    );
  }

  if (estado === "ENTREGADO_PENDIENTE_CONFIRMACION" && (esDestinatario || role === "ADMIN")) {
    botones.push(
      <Boton key="confirmar" sx={MISMO_ANCHO} tipo="aviso" startIcon={<CheckCircleIcon />} onClick={() => ejecutar("confirmar")}>
        Confirmo que lo recibí
      </Boton>
    );
  }

  const accionBoton = busy ? <CircularProgress size={16} /> : botones;

  const etiqueta = estado === "ENTREGADO_PENDIENTE_CONFIRMACION" && custodia?.abogadoNombre
    ? `${info.label} · ${custodia.abogadoNombre}`
    : info.label;

  return (
    <div className={`cust ${compact ? "en-linea" : ""}`}>
      {!sinEstado && (
        <span className="cust-estado" style={{ color: info.color }} title={etiqueta}>
          <i style={{ background: info.color }} />
          <span>{etiqueta}</span>
        </span>
      )}
      {accionBoton}
      {sinEstado && !busy && !botones.length && <span style={{ color: "var(--t13)" }}>—</span>}
      {error && <small style={{ color: "#b91c1c" }}>{error}</small>}
    </div>
  );
}
