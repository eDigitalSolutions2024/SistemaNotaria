// components/VistaAdminSwitcher.jsx
// Botón flotante EXCLUSIVO de la cuenta ADMIN real (ver AuthContext.js:
// esAdminReal) que deja "ver" el sistema como lo vería otro rol, sin cerrar
// sesión ni cambiar de cuenta. Es solo una vista de desarrollo: el token que
// se manda al backend en cada request sigue siendo el de ADMIN, así que
// cualquier candado real del servidor se sigue evaluando como ADMIN — esto
// únicamente cambia qué botones/menús se muestran en el frontend.
//
// Por eso este botón nunca se monta/desmonta según la vista activa (a
// diferencia del resto del sidebar, que sí reacciona a `role`): su propia
// visibilidad depende de `esAdminReal`, no de `role`, para poder volver
// siempre a la vista real. Al estar montado una sola vez en MainPage (fuera
// del contenido de cada sección), con position:fixed, se queda en pantalla
// sin importar a qué parte del sistema te muevas — igual que ManualFlotante.
//
// Es arrastrable: se puede mover con el mouse a cualquier parte de la
// pantalla, y su posición se recuerda (localStorage) para la próxima vez.
import React, { useEffect, useRef, useState } from 'react';
import { Box, Fab, Tooltip, Menu, MenuItem, ListItemIcon, ListItemText } from '@mui/material';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import CheckIcon from '@mui/icons-material/Check';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import GavelOutlinedIcon from '@mui/icons-material/GavelOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined';
import { useAuth } from '../auth/AuthContext';

const VISTAS = [
  { rol: 'ADMIN',       label: 'Administrador', Icono: AdminPanelSettingsOutlinedIcon },
  { rol: 'RECEPCION',   label: 'Recepción', Icono: SupportAgentOutlinedIcon },
  { rol: 'ABOGADO',     label: 'Abogado', Icono: GavelOutlinedIcon },
  { rol: 'ASISTENTE',   label: 'Asistente', Icono: PersonOutlineIcon },
  { rol: 'PROTOCOLITO', label: 'Protocolito', Icono: DescriptionOutlinedIcon },
];

const LS_POS_KEY = 'vistaAdminSwitcherPos2';
// En el hueco izquierdo de la barra superior, para no tapar el contenido.
const POS_DEFAULT = { top: 8, left: 298 };
const BTN_SIZE = 44;
const DRAG_THRESHOLD = 4; // px — menos que esto se considera un clic, no arrastre

function clamp(pos) {
  const minLeft = (document.querySelector('.sidebar')?.offsetWidth || 0) + 8; // nunca encima del menú
  const maxLeft = Math.max(minLeft, window.innerWidth - BTN_SIZE - 8);
  const maxTop = Math.max(0, window.innerHeight - BTN_SIZE - 8);
  return {
    left: Math.min(Math.max(minLeft, pos.left), maxLeft),
    top: Math.min(Math.max(0, pos.top), maxTop),
  };
}

function cargarPosGuardada() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_POS_KEY));
    if (raw && typeof raw.top === 'number' && typeof raw.left === 'number') return clamp(raw);
  } catch {}
  return null; // sin mover: en su sitio de siempre
}

export default function VistaAdminSwitcher({ anchoMenu }) {
  const { esAdminReal, realRole, vistaSimulada, cambiarVistaSimulada } = useAuth() || {};
  const [anchorEl, setAnchorEl] = useState(null);
  const [guardada, setPos] = useState(cargarPosGuardada);
  const [arrastrando, setArrastrando] = useState(false);
  const dragRef = useRef(null); // { startX, startY, startLeft, startTop, movido }

  useEffect(() => {
    const onResize = () => setPos((p) => p && clamp(p));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const pos = guardada
    ? { ...guardada, left: Math.max(guardada.left, anchoMenu + 8) }
    : { ...POS_DEFAULT, left: anchoMenu + 20 };

  if (!esAdminReal) return null;

  const vistaActivaRol = String(vistaSimulada || realRole || '').toUpperCase();
  const rolReal = String(realRole || '').toUpperCase();
  const simulando = !!vistaSimulada && vistaActivaRol !== rolReal;
  const labelActiva = VISTAS.find((v) => v.rol === vistaActivaRol)?.label || vistaActivaRol;

  const cerrar = () => setAnchorEl(null);
  const elegir = (rol) => {
    cambiarVistaSimulada(rol);
    cerrar();
  };

  const onPointerDown = (e) => {
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startLeft: pos.left,
      startTop: pos.top,
      movido: false,
    };
    setArrastrando(true);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.movido && (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD)) {
      d.movido = true;
    }
    if (d.movido) {
      setPos(clamp({ left: d.startLeft + dx, top: d.startTop + dy }));
    }
  };

  const onPointerUp = (e) => {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    setArrastrando(false);
    const d = dragRef.current;
    dragRef.current = null;
    if (d?.movido) {
      // Fue un arrastre: guarda la posición nueva y NO abre el menú.
      setPos((p) => {
        if (!p) return p;
        const clamped = clamp(p);
        localStorage.setItem(LS_POS_KEY, JSON.stringify(clamped));
        return clamped;
      });
    } else {
      // Fue un clic real (casi sin movimiento): abre el menú.
      setAnchorEl(e.target.closest('button'));
    }
  };

  return (
    <>
      <Tooltip
        title={simulando ? `Viendo como: ${labelActiva} (clic para cambiar · arrastra para mover)` : 'Vista de administrador — clic para probar otros roles, arrastra para mover'}
        placement="right"
      >
        <Fab
          onPointerDown={onPointerDown}
          size="medium"
          aria-label="Cambiar vista"
          sx={{
            width: BTN_SIZE, height: BTN_SIZE, minHeight: 0,
            boxShadow: '0 6px 16px var(--t79)',
            position: 'fixed',
            top: pos.top,
            left: pos.left,
            zIndex: 1250,
            bgcolor: simulando ? '#f59e0b' : 'var(--t76)',
            color: 'var(--t3)',
            cursor: arrastrando ? 'grabbing' : 'grab',
            touchAction: 'none',
            '&:hover': { bgcolor: simulando ? '#d97706' : 'var(--t11)' },
          }}
        >
          <SwapHorizIcon sx={{ fontSize: 22 }} />
        </Fab>
      </Tooltip>

      <Menu
        anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={cerrar}
        slotProps={{ paper: { sx: { mt: 1, width: 290, borderRadius: '16px', boxShadow: '0 18px 44px var(--t94)' } }, list: { sx: { p: 1 } } }}
      >
        <Box component="li" sx={{ px: 1.5, pt: 0.5, pb: 1.25, mb: 0.75, borderBottom: '1px solid var(--t15)', listStyle: 'none' }}>
          <Box sx={{ fontWeight: 700, color: 'var(--t11)' }}>Ver el sistema como…</Box>
          <Box sx={{ fontSize: 12.5, color: simulando ? '#b45309' : 'var(--t10)' }}>
            {simulando ? `Viendo como ${labelActiva}. Su cuenta sigue siendo ADMIN.` : 'Está en su vista real de administrador.'}
          </Box>
        </Box>
        {VISTAS.map((v) => {
          const activa = v.rol === vistaActivaRol;
          return (
            <MenuItem key={v.rol} onClick={() => elegir(v.rol)} selected={activa} sx={{ borderRadius: '10px', py: 0.9, mb: 0.25 }}>
              <ListItemIcon sx={{ color: activa ? 'var(--t8)' : 'var(--t10)' }}><v.Icono fontSize="small" /></ListItemIcon>
              <ListItemText primary={v.label} secondary={v.rol === rolReal ? 'Vista real' : null} />
              {activa && <CheckIcon sx={{ fontSize: 18, color: 'var(--t8)' }} />}
            </MenuItem>
          );
        })}
      </Menu>
    </>
  );
}
