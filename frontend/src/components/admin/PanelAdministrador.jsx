// frontend/src/components/admin/PanelAdministrador.jsx
// Panel de administrador: usuarios + candados/permisos especiales, y la
// bitácora global de auditoría (quién hizo qué, cuándo, desde qué IP).
import React from "react";
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import GroupIcon from "@mui/icons-material/Group";
import HistoryIcon from "@mui/icons-material/History";
import SettingsIcon from "@mui/icons-material/Settings";
import UsuariosCandados from "./UsuariosCandados";
import BitacoraTab from "./BitacoraTab";
import SistemaTab from "./SistemaTab";
import usePreferencia from "../ui/usePreferencia";
import useDireccion from '../ui/useDireccion';
import Encabezado from "../ui/Encabezado";

const SECCIONES = [
  { id: "usuarios", texto: "Usuarios y candados", Icono: GroupIcon, detalle: "Quién usa el sistema y qué permisos especiales tiene cada persona.", Vista: UsuariosCandados },
  { id: "bitacora", texto: "Bitácora", Icono: HistoryIcon, detalle: "Quién hizo qué, cuándo y desde qué equipo.", Vista: BitacoraTab },
  { id: "sistema", texto: "Sistema", Icono: SettingsIcon, detalle: "Mantenimiento de las computadoras conectadas.", Vista: SistemaTab },
];

export default function PanelAdministrador() {
  const [tab, setTab] = usePreferencia("panel.pestana", "usuarios", SECCIONES.map((s) => s.id));
  const { Vista, detalle } = SECCIONES.find((s) => s.id === tab);
  const anim = useDireccion(SECCIONES.findIndex((s) => s.id === tab));

  return (
    <div className="ui-pantalla">
      <Encabezado titulo="Panel de administrador" Icono={AdminPanelSettingsIcon} detalle={detalle} pestanas={SECCIONES} activa={tab} onCambiar={setTab} />

      <div className={anim} key={tab}>
        <Vista />
      </div>
    </div>
  );
}
