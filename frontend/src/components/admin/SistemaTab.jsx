// components/admin/SistemaTab.jsx
// Mantenimiento: forzar a todos los navegadores conectados a recargar el
// sistema (útil justo después de un despliegue).
import React, { useState } from "react";
import axios from "axios";
import { Alert, } from "@mui/material";
import SystemUpdateAltIcon from "@mui/icons-material/SystemUpdateAlt";
import Boton from "../ui/Boton";
import { Flotante } from "../ui/flotantes";
import { useAuth } from "../../auth/AuthContext";
import { confirmar } from '../ui/dialogos';
import ColoresSistema from './ColoresSistema';

const API = process.env.REACT_APP_API_URL || "http://localhost:8010/api";

export default function SistemaTab() {
  const { token } = useAuth();
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const forzar = async () => {
    if (!await confirmar("¿Pedir a TODOS los usuarios conectados que actualicen el sistema? Verán una cuenta regresiva de 30 segundos y se recargará su pantalla.")) return;
    setEnviando(true); setMsg(""); setError("");
    try {
      const { data } = await axios.post(
        `${API}/sistema/forzar-actualizacion`,
        { segundos: 30 },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setMsg(`Aviso enviado a ${data.conectados} navegador(es) conectado(s).`);
    } catch (e) {
      setError(e?.response?.data?.msg || "No se pudo enviar el aviso.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
    <ColoresSistema />
    <div className="ui-card">
      <span className="ui-card-icono"><SystemUpdateAltIcon /></span>
      <h3>Actualizar el sistema en todas las computadoras</h3>
      <p>
        Después de publicar una versión nueva, cada computadora detecta sola el cambio y muestra
        una barra para actualizar. Si necesitas que todos actualicen ahora mismo, usa este botón:
        verán una cuenta regresiva de 30 segundos y su pantalla se recargará sola.
      </p>
      <Boton tipo="aviso" grande startIcon={<SystemUpdateAltIcon />} ocupado={enviando} listo={!!msg} onClick={forzar}>
        {enviando ? "Enviando…" : "Forzar actualización a todos"}
      </Boton>
      <Flotante mensaje={msg} />
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
    </div>
    </>
  );
}
