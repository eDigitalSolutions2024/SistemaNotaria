// Aviso para recepción: documentos que un abogado envió y falta marcar como
// recibidos. Va en la barra superior, con contador y botón en cada uno.
import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import MoveToInboxIcon from "@mui/icons-material/MoveToInbox";
import { useAuth } from "../../auth/AuthContext";
import { fmtFechaHora } from "./custodiaConstants";
import Boton from "../ui/Boton";
import Pastilla from "../ui/Pastilla";

const API = process.env.REACT_APP_API_URL || "http://localhost:8010/api";

export default function CustodiaPorRecibirBanner() {
  const { token, user } = useAuth();
  const puede = ["RECEPCION", "ADMIN"].includes(String(user?.role || "").toUpperCase());
  const [items, setItems] = useState([]);
  const [ocupado, setOcupado] = useState("");
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    if (!token || !puede) return;
    try {
      const { data } = await axios.get(`${API}/custodia/estado-actual`, {
        headers: { Authorization: `Bearer ${token}` },
        params: { estado: "ENVIADO_A_RECEPCION" },
      });
      setItems(Array.isArray(data?.data) ? data.data : []);
    } catch {
      // el aviso no aparece si falla; en Custodia de Documentos se ve el detalle
    }
  }, [token, puede]);

  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 60 * 1000); // lo que envían aparece en un minuto o menos
    window.addEventListener("custodia-cambio", cargar);
    return () => { clearInterval(t); window.removeEventListener("custodia-cambio", cargar); };
  }, [cargar]);

  const recibir = async (it) => {
    setOcupado(`${it.tipoTramite}-${it.control}`);
    setError("");
    try {
      await axios.post(`${API}/custodia/${it.tipoTramite}/${it.control}/recibir`, {}, { headers: { Authorization: `Bearer ${token}` } });
    } catch (e) {
      setError(e?.response?.data?.msg || "No se pudo marcar como recibido.");
    } finally {
      setOcupado("");
      window.dispatchEvent(new Event("custodia-cambio"));
    }
  };

  if (!puede || items.length === 0) return null;

  return (
    <Pastilla tono="naranja" Icono={MoveToInboxIcon} conteo={items.length} titulo="Documentos por recibir" texto="Por recibir">
      <span className="ui-conteo">Enviados a recepción. Márquelos cuando los tenga en la mano.</span>
      {error && <span className="ui-conteo" style={{ color: "#b91c1c" }}>{error}</span>}
      {items.map((it) => {
        const clave = `${it.tipoTramite}-${it.control}`;
        return (
          <div key={clave} className="ui-panel-item naranja">
            <span>
              <b>{it.tipoTramite}</b> #{it.control} — {it.cliente || "sin cliente"}
              <small>Envió {it.custodia?.actualizadoPor || it.abogadoAsignado || "—"} el {fmtFechaHora(it.custodia?.actualizadoEn)}</small>
            </span>
            <Boton tipo="exito" ocupado={ocupado === clave} disabled={!!ocupado} onClick={() => recibir(it)}>Marcar recibido</Boton>
          </div>
        );
      })}
    </Pastilla>
  );
}
