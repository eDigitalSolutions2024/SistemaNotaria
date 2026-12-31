// frontend/src/pages/MainPage.jsx
import React, { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, MenuItem } from '@mui/material';
import Entrada from '../components/ui/Entrada';
import './MainPage.css';

// MUI Icons
import PeopleAltIcon      from '@mui/icons-material/PeopleAlt';
import PersonAddIcon      from '@mui/icons-material/PersonAdd';
import LibraryBooksIcon   from '@mui/icons-material/LibraryBooks';
import ManageSearchIcon   from '@mui/icons-material/ManageSearch';
import BadgeIcon          from '@mui/icons-material/Badge';
import Badge from '@mui/material/Badge';
import ReceiptLongIcon    from '@mui/icons-material/ReceiptLong';
import AddCardIcon        from '@mui/icons-material/AddCard';
import FolderOpenIcon     from '@mui/icons-material/FolderOpen';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import AssessmentIcon from '@mui/icons-material/Assessment';
import FolderSharedIcon   from '@mui/icons-material/FolderShared';
import DescriptionIcon    from '@mui/icons-material/Description';
import MenuBookIcon       from '@mui/icons-material/MenuBook';
import RequestQuoteIcon   from '@mui/icons-material/RequestQuote';
import CalendarMonthIcon  from '@mui/icons-material/CalendarMonth';
import PolicyOutlinedIcon from '@mui/icons-material/PolicyOutlined';
import SwapHorizIcon      from '@mui/icons-material/SwapHoriz';
import CampaignIcon       from '@mui/icons-material/Campaign';
import LogoutIcon         from '@mui/icons-material/Logout';
import ChevronLeftIcon    from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon   from '@mui/icons-material/ChevronRight';
import ExpandMoreIcon     from '@mui/icons-material/ExpandMore';
import ExpandLessIcon     from '@mui/icons-material/ExpandLess';
import WorkOutlineIcon    from '@mui/icons-material/WorkOutline';
import SportsBarIcon      from '@mui/icons-material/SportsBar';
import DomainIcon         from '@mui/icons-material/Domain';
import StorefrontIcon     from '@mui/icons-material/Storefront';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import EditIcon           from '@mui/icons-material/Edit';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';

import FormAbogado        from '../components/FormAbogado';
import RegistrarCliente   from '../pages/Home';
import Protocolito        from '../components/Protocolito';
import Recibo             from '../components/ReciboNotaria17';
import ConsultarRecibos   from '../components/ConsultarRecibos';
import Escrituras         from '../components/Escrituras';
import RegistrarGenerales from '../components/RegistrarGenerales';
import ConsultarGenerales from '../components/ConsultarGenerales';
import Presupuesto        from '../components/Presupuesto';
import Calendario         from '../components/Calendario';
import PLDSeccion         from '../components/pld/PLDSeccion';
import CustodiaBitacora   from '../components/custodia/CustodiaBitacora';
import ExpedientesClientes from '../components/ExpedientesClientes';
import ConsolidadoClientes from '../components/ConsolidadoClientes';
import MetodologiaRiesgos from '../components/MetodologiaRiesgos';
import CustodiaPendientesBanner from '../components/custodia/CustodiaPendientesBanner';
import CustodiaPorRecibirBanner from '../components/custodia/CustodiaPorRecibirBanner';
import AnunciosAdmin      from '../components/anuncios/AnunciosAdmin';
import AnunciosDisplay    from '../components/anuncios/AnunciosDisplay';
import BarraNotificaciones from '../components/BarraNotificaciones';
import ManualFlotante     from '../components/ManualFlotante';
import ActualizacionVersion from '../components/ActualizacionVersion';
import VistaAdminSwitcher from '../components/VistaAdminSwitcher';
import ControlCerveceria  from '../components/ControlCerveceria';
import PanelAdministrador from '../components/admin/PanelAdministrador';
import '../components/ui/animaciones.css';
import Encabezado from '../components/ui/Encabezado';
import { transicion } from '../components/ui/Transicion';
import '../css/pantallas.css';

import { useAuth } from '../auth/AuthContext';
import Login from '../components/Login';
import AyudaPasoAPaso from '../components/ayuda/AyudaPasoAPaso';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';

const SECTION_LABELS = {
  'registrar-cliente':   'Registrar Cliente',
  'registrar-abogado':   'Gestión de Abogados',
  'registrar-generales': 'Registrar Generales',
  'consultar-generales': 'Consultar Generales',
  'protocolito':         'Protocolito',
  'Escrituras':          'Escrituras',
  'escritura-estatus':   'Estatus de Escritura',
  'recibo':              'Recibos',
  'recibos-consultar':   'Consultar Recibos',
  'presupuesto':         'Presupuesto',
  'calendario':          'Calendario',
  'ExpedientesPLD':      'Expedientes PLD',
  'custodia':            'Custodia de Documentos',
  'expedientes':         'Expedientes digitales',
  'consolidado':         'Consolidado y alertas',
  'metodologia':         'Metodología de riesgos',
  'anuncios':            'Anuncios',
  'admin-panel':         'Panel de administrador',
};

// Pantallas cuyo título se pone aquí (las demás ya traen el suyo).
const ENCABEZADOS = {
  'registrar-cliente':   'Anote a quien llega, asígnele abogado y sala.',
  'registrar-abogado':   'Alta de abogados, turnos y contraseñas.',
  'registrar-generales': 'Capture los datos de las personas que intervienen en el trámite.',
  'consultar-generales': 'Elija un cliente para ver o corregir sus datos.',
  'recibo':              'Capture el pago y genere el PDF del recibo.',
  'recibos-consultar':   'Busque, filtre y exporte los recibos emitidos.',
};

// el mismo icono que la sección tiene en el menú
const ICONOS_SECCION = {
  'registrar-cliente':   PersonAddIcon,
  'registrar-abogado':   BadgeIcon,
  'registrar-generales': LibraryBooksIcon,
  'consultar-generales': ManageSearchIcon,
  'recibo':              AddCardIcon,
  'recibos-consultar':   FolderOpenIcon,
};

// Ícono por nombre de módulo de Gestiones especiales — los dos conocidos
// tienen su propio ícono; cualquier módulo nuevo que se dé de alta usa el
// genérico (StorefrontIcon).
const ICONOS_MODULO = {
  'Cervecería': SportsBarIcon,
  'Controladora': DomainIcon,
};

export default function MainPage() {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <AuthedApp /> : <Login />;
}

function AuthedApp() {
  const { user, logout } = useAuth();
  const role = user?.role || '';
  const manualRef = useRef(null);
  // Permiso del submenú "Expedientes PLD" — inicialmente solo Administrador,
  // mismo criterio ya usado para "Registrar Abogado" más abajo. El módulo
  // PLD en sí (ExpedientePLD, sus tabs) sigue teniendo su propio control de
  // permisos interno (puedeEditarPLD/puedePresentarPLD, sin cambios aquí).
  // PLD_USUARIOS_EXTRA: usuarios no-Administrador con acceso concedido a mano
  // (backend/pld/roles.js ya limita lo que ven a sus propios avisos, vía el
  // mapeo ABOGADO -> NOTARIO).
  const PLD_USUARIOS_EXTRA = [1012, 1017]; // Sahara Rodríguez, Fátima
  // Menú desactivado: XML, Acuse e Historial ya están en Expedientes digitales.
  // Para volver a mostrarlo, cambiar a true.
  const MOSTRAR_EXPEDIENTES_PLD = false;
  const puedeVerExpedientesPLD = MOSTRAR_EXPEDIENTES_PLD &&
    (role === 'ADMIN' || role === 'admin' || PLD_USUARIOS_EXTRA.includes(user?.id));
  // Anuncios: solo ADMIN redacta/envía; el aviso emergente (AnunciosDisplay)
  // en cambio se monta para todos los roles, más abajo.
  // Expedientes digitales: solo ADMIN (todos) y abogados/asistentes (los suyos).
  const puedeVerExpedientes = ['ADMIN', 'ABOGADO', 'ASISTENTE'].includes(String(role).toUpperCase());
  const puedeVerAnuncios =role === 'ADMIN' || role === 'admin';
  const esAdmin = role === 'ADMIN' || role === 'admin';
  // Recibos: los abogados no pueden generar recibos (candado ya existente
  // en el backend) — así que tampoco les mostramos el menú.
  const puedeVerRecibos = esAdmin || role === 'RECEPCION' || role === 'recepcion';

  // Gestiones especiales: catálogo dinámico de clientes (Cervecería,
  // Controladora, y los que un ADMIN dé de alta después desde la app). El
  // propio backend ya filtra lo que no le toca ver a un no-admin.
  const [modulosGestion, setModulosGestion] = useState([]);
  const cargarModulosGestion = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API}/gestion-especial-modulos`);
      setModulosGestion(Array.isArray(data) ? data : []);
    } catch {
      setModulosGestion([]);
    }
  }, []);
  useEffect(() => { cargarModulosGestion(); }, [cargarModulosGestion]);

  const [nuevoModuloOpen, setNuevoModuloOpen] = useState(false);
  const [nuevoModuloNombre, setNuevoModuloNombre] = useState('');
  const [nuevoModuloVisibilidad, setNuevoModuloVisibilidad] = useState('admin');
  const [nuevoModuloGuardando, setNuevoModuloGuardando] = useState(false);
  const [nuevoModuloError, setNuevoModuloError] = useState('');
  // null = creando uno nuevo; con valor = editando ese módulo existente
  // (mismo modal, reutilizado — así no hay que pedírmelo cada vez que
  // quieras cambiar quién ve un módulo).
  const [editandoModuloId, setEditandoModuloId] = useState(null);

  const abrirNuevoModulo = () => {
    setEditandoModuloId(null);
    setNuevoModuloNombre('');
    setNuevoModuloVisibilidad('admin');
    setNuevoModuloError('');
    setNuevoModuloOpen(true);
  };
  const abrirEditarModulo = (m) => {
    setEditandoModuloId(m._id);
    setNuevoModuloNombre(m.nombre);
    setNuevoModuloVisibilidad(m.soloAdmin ? 'admin' : 'todos');
    setNuevoModuloError('');
    setNuevoModuloOpen(true);
  };

  const crearModuloGestion = async () => {
    if (!nuevoModuloNombre.trim()) {
      setNuevoModuloError('El nombre es obligatorio.');
      return;
    }
    setNuevoModuloGuardando(true);
    setNuevoModuloError('');
    try {
      const payload = {
        nombre: nuevoModuloNombre.trim(),
        soloAdmin: nuevoModuloVisibilidad === 'admin',
      };
      if (editandoModuloId) {
        await axios.patch(`${API}/gestion-especial-modulos/${editandoModuloId}`, payload);
      } else {
        await axios.post(`${API}/gestion-especial-modulos`, payload);
      }
      setNuevoModuloOpen(false);
      setNuevoModuloNombre('');
      setNuevoModuloVisibilidad('admin');
      setEditandoModuloId(null);
      await cargarModulosGestion();
    } catch (e) {
      setNuevoModuloError(e?.response?.data?.mensaje || 'No se pudo guardar el módulo.');
    } finally {
      setNuevoModuloGuardando(false);
    }
  };

  const INACTIVITY_LIMIT = 60 * 60 * 1000;

  useEffect(() => {
    const touchActivity = () => localStorage.setItem('lastActivity', String(Date.now()));
    window.addEventListener('click',     touchActivity);
    window.addEventListener('keydown',   touchActivity);
    window.addEventListener('mousemove', touchActivity);
    touchActivity();

    const intervalId = setInterval(() => {
      const last = Number(localStorage.getItem('lastActivity') || 0);
      if (!last) return;
      if (Date.now() - last > INACTIVITY_LIMIT) {
        clearInterval(intervalId);
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('lastActivity');
        logout();
      }
    }, 1000);

    return () => {
      window.removeEventListener('click',     touchActivity);
      window.removeEventListener('keydown',   touchActivity);
      window.removeEventListener('mousemove', touchActivity);
      clearInterval(intervalId);
    };
  }, [logout, INACTIVITY_LIMIT]);

  const [seccion,               setSeccion]               = useState(role === 'PROTOCOLITO' ? 'registrar-generales' : 'registrar-cliente');

  // Alertas abiertas del consolidado, para el menú
  const [alertasAbiertas, setAlertasAbiertas] = useState(0);
  useEffect(() => {
    if (!puedeVerExpedientes) return undefined;
    const contar = () => axios.get(`${API}/consolidado/alertas/conteo`)
      .then(({ data }) => setAlertasAbiertas(data.abiertas || 0))
      .catch(() => {});
    contar();
    const t = setInterval(contar, 5 * 60 * 1000);
    window.addEventListener('alertas-actualizadas', contar);
    return () => { clearInterval(t); window.removeEventListener('alertas-actualizadas', contar); };
  }, [puedeVerExpedientes, seccion]);
  const [mostrarSubmenu,           setMostrarSubmenu]           = useState(false);
  const [mostrarSubmenuRecibos,    setMostrarSubmenuRecibos]    = useState(false);
  const [mostrarSubmenuEscrituras, setMostrarSubmenuEscrituras] = useState(false);
  const [mostrarSubmenuGestiones,  setMostrarSubmenuGestiones]  = useState(false);
  const [sidebarOpen,           setSidebarOpen]           = useState(true);
  const [reciboRow,             setReciboRow]             = useState(null);
  const [clienteExpediente,     setClienteExpediente]     = useState(null);
  const [personaExpediente,     setPersonaExpediente]     = useState(null);
  const [clienteGenerales,      setClienteGenerales]      = useState(null); // viene del expediente

  const isMobile = () => window.innerWidth < 992;

  const [alertaFoco, setAlertaFoco] = useState(null); // alerta pedida desde la barra superior
  const go = (sec) => {
    setSeccion(sec);
    setClienteExpediente(null);
    setPersonaExpediente(null);
    setClienteGenerales(null);
    setMostrarSubmenu(false);
    setMostrarSubmenuRecibos(false);
    setMostrarSubmenuEscrituras(false);
    setMostrarSubmenuGestiones(false);
    if (isMobile()) setSidebarOpen(false);
  };

  useEffect(() => {
    const target = localStorage.getItem('postLoginGoTo');
    if (target) {
      localStorage.removeItem('postLoginGoTo');
      go(target);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // otra pantalla pide cambiar de sección (p. ej. "usar este registro" al registrar)
  useEffect(() => {
    const ir = (e) => go(e.detail);
    window.addEventListener('ir-seccion', ir);
    return () => window.removeEventListener('ir-seccion', ir);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // desde el candado al tomar número: lleva a capturar lo que falta
  const irACompletarDatos = ({ code, clienteId, personaId }) => {
    if (code === 'SIN_GENERALES' || !puedeVerExpedientes) { go('registrar-generales'); setClienteGenerales(clienteId); return; }
    go('expedientes'); setClienteExpediente(clienteId); setPersonaExpediente(personaId);
  };

  const renderContenido = () => {
    if (role === 'PROTOCOLITO') return <RegistrarGenerales />;

    // Secciones dinámicas de Gestiones especiales: 'gm:<nombre del módulo>'.
    // modulosGestion ya viene filtrado por el backend según el rol, así que
    // si el nombre está ahí, este usuario sí puede verlo.
    if (seccion.startsWith('gm:')) {
      const nombreModulo = seccion.slice(3);
      const visible = modulosGestion.some((m) => m.nombre === nombreModulo);
      return visible ? <ControlCerveceria empresa={nombreModulo} /> : <RegistrarCliente />;
    }

    switch (seccion) {
      case 'registrar-cliente':   return <RegistrarCliente />;
      case 'registrar-abogado':   return <FormAbogado />;
      case 'registrar-generales': return (
        <RegistrarGenerales
          clienteInicial={clienteGenerales}
          onIrExpediente={puedeVerExpedientes ? (id) => { go('expedientes'); setClienteExpediente(id); } : undefined}
        />
      );
      case 'consultar-generales': return (
        <ConsultarGenerales
          onIrExpediente={puedeVerExpedientes ? (clienteId, personaId) => { go('expedientes'); setClienteExpediente(clienteId); setPersonaExpediente(personaId); } : undefined}
        />
      );
      case 'protocolito':
        return (
          <Protocolito
            onCompletarDatos={irACompletarDatos}
            onOpenRecibo={(row) => { setReciboRow(row); setSeccion('recibo'); }}
          />
        );
      case 'Escrituras':
        return (
          <Escrituras
            onCompletarDatos={irACompletarDatos}
            onOpenRecibo={(row) => { setReciboRow(row); setSeccion('recibo'); }}
          />
        );
      case 'recibo':
        return <Recibo row={reciboRow} onBack={() => setSeccion('protocolito')} />;
      case 'recibos-consultar':
        return (
          <ConsultarRecibos
            onOpenRecibo={(row) => { setReciboRow(row); setSeccion('recibo'); }}
          />
        );
      case 'presupuesto': return <Presupuesto />;
      case 'calendario':  return <Calendario />;
      case 'custodia':    return <CustodiaBitacora />;
      case 'metodologia': return esAdmin ? <MetodologiaRiesgos /> : <RegistrarCliente />;
      case 'consolidado': return puedeVerExpedientes ? <ConsolidadoClientes foco={alertaFoco} onFocoUsado={() => setAlertaFoco(null)} /> : <RegistrarCliente />;
      case 'expedientes': return puedeVerExpedientes ? <ExpedientesClientes clienteInicial={clienteExpediente} personaInicial={personaExpediente} onRegistrarGenerales={(id) => { go('registrar-generales'); setClienteGenerales(id); }} onVerAlertas={(cliente) => { setAlertaFoco({ cliente, abierta: true }); go('consolidado'); }} /> : <RegistrarCliente />;
      case 'ExpedientesPLD':
        return puedeVerExpedientesPLD ? <PLDSeccion /> : <RegistrarCliente />;
      case 'anuncios':
        return puedeVerAnuncios ? <AnunciosAdmin /> : <RegistrarCliente />;
      case 'admin-panel':
        return esAdmin ? <PanelAdministrador /> : <RegistrarCliente />;
      default:            return <RegistrarCliente />;
    }
  };

  // el submenú flota junto a su opción (no empuja el resto del menú)
  const colocarSubmenu = useCallback((ul) => {
    const boton = ul?.previousElementSibling;
    if (!boton) return;
    const r = boton.getBoundingClientRect();
    ul.style.top = `${Math.max(8, Math.min(r.top, window.innerHeight - ul.offsetHeight - 8))}px`;
    ul.style.left = `${Math.max(8, Math.min(r.right + 14, window.innerWidth - ul.offsetWidth - 8))}px`;
  }, []);
  const hayFlotante = mostrarSubmenu || mostrarSubmenuRecibos || mostrarSubmenuEscrituras || mostrarSubmenuGestiones;
  useEffect(() => {
    if (!hayFlotante) return undefined;
    const cerrar = () => {
      setMostrarSubmenu(false);
      setMostrarSubmenuRecibos(false);
      setMostrarSubmenuEscrituras(false);
      setMostrarSubmenuGestiones(false);
    };
    const fuera = (e) => { if (!e.target.closest('.nav-submenu, .nav-item')) cerrar(); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', tecla);
    window.addEventListener('resize', cerrar);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('keydown', tecla);
      window.removeEventListener('resize', cerrar);
    };
  }, [hayFlotante]);

  const registrarActive = ['registrar-cliente', 'registrar-generales', 'consultar-generales', 'registrar-abogado'].includes(seccion);
  const recibosActive   = ['recibo', 'recibos-consultar'].includes(seccion);
  const escriturasActive = ['Escrituras', 'ExpedientesPLD'].includes(seccion);
  const gestionesActive  = seccion.startsWith('gm:');

  const today = new Date().toLocaleDateString('es-MX', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });

  const isz = { fontSize: 20 };

  return (
    <div className="main-layout">
      {/* Anuncios manuales en vivo: modal urgente / toast, para cualquier rol */}
      <AnunciosDisplay />

      {/* Detecta versión nueva del sistema y permite forzar la recarga */}
      <ActualizacionVersion />

      {/* Botón flotante y ventana del manual; también la abre el ítem del menú. */}
      <ManualFlotante ref={manualRef} />

      {/* Botón flotante solo para la cuenta ADMIN real: ver el sistema como otro rol */}
      <VistaAdminSwitcher anchoMenu={sidebarOpen ? 276 : 64} />

      {/* ── SIDEBAR ── */}
      <aside className={`sidebar ${sidebarOpen ? 'expanded' : 'collapsed'}`}>

        <button
          className="sidebar-handle"
          onClick={() => setSidebarOpen((o) => !o)}
          aria-label={sidebarOpen ? 'Ocultar menú' : 'Mostrar menú'}
        >
          {sidebarOpen
            ? <ChevronLeftIcon sx={{ fontSize: 18 }} />
            : <ChevronRightIcon sx={{ fontSize: 18 }} />}
        </button>

        {/* Brand */}
        <div className="sidebar-brand">
          {sidebarOpen ? (
            <>
              <img src="/logo-n17.svg" alt="Notaría 17" className="sidebar-logo" />
              <span className="sidebar-brand-text">Notaría 17</span>
            </>
          ) : (
            <img src="/logo-n17.svg" alt="Notaría 17" className="sidebar-logo" />
          )}
        </div>

        <hr className="sidebar-divider" />

        {/* Nav items */}
        <ul className="sidebar-nav">
          {role === 'PROTOCOLITO' ? (
            <li
              className={`nav-item ${seccion === 'registrar-generales' ? 'active' : ''}`}
              onClick={() => go('registrar-generales')}
              title="Registrar Generales"
            >
              <LibraryBooksIcon sx={isz} />
              {sidebarOpen && <span>Registrar Generales</span>}
            </li>
          ) : (
            <>
              {/* ── Registrar (submenu) ── */}
              <li
                className={`nav-item ${registrarActive ? 'active' : ''}`}
                title="Registrar"
                onClick={() => {
                  if (!sidebarOpen) { setSidebarOpen(true); return; }
                  setMostrarSubmenu((v) => !v);
                  setMostrarSubmenuRecibos(false);
                  setMostrarSubmenuEscrituras(false);
                  setMostrarSubmenuGestiones(false);
                }}
              >
                <PeopleAltIcon sx={isz} />
                {sidebarOpen && (
                  <>
                    <span style={{ flex: 1 }}>Registrar</span>
                    {mostrarSubmenu
                      ? <ExpandLessIcon sx={{ fontSize: 16 }} />
                      : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
                  </>
                )}
              </li>
              {sidebarOpen && mostrarSubmenu && (
                <ul className="nav-submenu" ref={colocarSubmenu}>
                  <li className={`nav-sub-item ${seccion === 'registrar-cliente' ? 'active' : ''}`}
                      onClick={() => go('registrar-cliente')}>
                    <PersonAddIcon sx={{ fontSize: 17 }} />
                    <span>Registrar Cliente</span>
                  </li>
                  <li className={`nav-sub-item ${seccion === 'registrar-generales' ? 'active' : ''}`}
                      onClick={() => go('registrar-generales')}>
                    <LibraryBooksIcon sx={{ fontSize: 17 }} />
                    <span>Registrar Generales</span>
                  </li>
                  <li className={`nav-sub-item ${seccion === 'consultar-generales' ? 'active' : ''}`}
                      onClick={() => go('consultar-generales')}>
                    <ManageSearchIcon sx={{ fontSize: 17 }} />
                    <span>Consultar Generales</span>
                  </li>
                  {(role === 'ADMIN' || role === 'admin') && (
                    <li className={`nav-sub-item ${seccion === 'registrar-abogado' ? 'active' : ''}`}
                        onClick={() => go('registrar-abogado')}>
                      <BadgeIcon sx={{ fontSize: 17 }} />
                      <span>Registrar Abogado</span>
                    </li>
                  )}
                </ul>
              )}

              {/* ── Recibos (submenu) — solo ADMIN/RECEPCION, los abogados no pueden generar recibos ── */}
              {puedeVerRecibos && (
                <>
                  <li
                    className={`nav-item ${recibosActive ? 'active' : ''}`}
                    title="Recibos"
                    onClick={() => {
                      if (!sidebarOpen) { setSidebarOpen(true); return; }
                      setMostrarSubmenuRecibos((v) => !v);
                      setMostrarSubmenu(false);
                      setMostrarSubmenuEscrituras(false);
                      setMostrarSubmenuGestiones(false);
                    }}
                  >
                    <ReceiptLongIcon sx={isz} />
                    {sidebarOpen && (
                      <>
                        <span style={{ flex: 1 }}>Recibos</span>
                        {mostrarSubmenuRecibos
                          ? <ExpandLessIcon sx={{ fontSize: 16 }} />
                          : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
                      </>
                    )}
                  </li>
                  {sidebarOpen && mostrarSubmenuRecibos && (
                    <ul className="nav-submenu" ref={colocarSubmenu}>
                      <li className={`nav-sub-item ${seccion === 'recibo' ? 'active' : ''}`}
                          onClick={() => go('recibo')}>
                        <AddCardIcon sx={{ fontSize: 17 }} />
                        <span>Generar recibo</span>
                      </li>
                      <li className={`nav-sub-item ${seccion === 'recibos-consultar' ? 'active' : ''}`}
                          onClick={() => go('recibos-consultar')}>
                        <FolderOpenIcon sx={{ fontSize: 17 }} />
                        <span>Consultar recibos</span>
                      </li>
                    </ul>
                  )}
                </>
              )}

              {/* ── Protocolito ── */}
              <li className={`nav-item ${seccion === 'protocolito' ? 'active' : ''}`}
                  title="Protocolito" onClick={() => go('protocolito')}>
                <DescriptionIcon sx={isz} />
                {sidebarOpen && <span>Protocolito</span>}
              </li>

              {/* ── Escrituras (submenu) ── */}
              <li
                className={`nav-item ${escriturasActive ? 'active' : ''}`}
                title="Escrituras"
                onClick={() => {
                  // sin Expedientes PLD no hay submenú: se abre Escrituras directo
                  if (!puedeVerExpedientesPLD) { go('Escrituras'); return; }
                  if (!sidebarOpen) { setSidebarOpen(true); return; }
                  setMostrarSubmenuEscrituras((v) => !v);
                  setMostrarSubmenu(false);
                  setMostrarSubmenuRecibos(false);
                  setMostrarSubmenuGestiones(false);
                }}
              >
                <MenuBookIcon sx={isz} />
                {sidebarOpen && (
                  <>
                    <span style={{ flex: 1 }}>Escrituras</span>
                    {puedeVerExpedientesPLD && (mostrarSubmenuEscrituras
                      ? <ExpandLessIcon sx={{ fontSize: 16 }} />
                      : <ExpandMoreIcon sx={{ fontSize: 16 }} />)}
                  </>
                )}
              </li>
              {sidebarOpen && puedeVerExpedientesPLD && mostrarSubmenuEscrituras && (
                <ul className="nav-submenu" ref={colocarSubmenu}>
                  <li className={`nav-sub-item ${seccion === 'Escrituras' ? 'active' : ''}`}
                      onClick={() => go('Escrituras')}>
                    <MenuBookIcon sx={{ fontSize: 17 }} />
                    <span>Escrituras</span>
                  </li>
                  {puedeVerExpedientesPLD && (
                    <li className={`nav-sub-item ${seccion === 'ExpedientesPLD' ? 'active' : ''}`}
                        onClick={() => go('ExpedientesPLD')}>
                      <PolicyOutlinedIcon sx={{ fontSize: 17 }} />
                      <span>Expedientes PLD</span>
                    </li>
                  )}
                </ul>
              )}

              {/* ── Presupuesto ── */}
              <li className={`nav-item ${seccion === 'presupuesto' ? 'active' : ''}`}
                  title="Presupuesto" onClick={() => go('presupuesto')}>
                <RequestQuoteIcon sx={isz} />
                {sidebarOpen && <span>Presupuesto</span>}
              </li>

              {/* ── Calendario ── */}
              <li className={`nav-item ${seccion === 'calendario' ? 'active' : ''}`}
                  title="Calendario" onClick={() => go('calendario')}>
                <CalendarMonthIcon sx={isz} />
                {sidebarOpen && <span>Calendario</span>}
              </li>

              {/* ── Expedientes digitales (por cliente) ── */}
              {puedeVerExpedientes && (
              <li className={`nav-item ${seccion === 'expedientes' ? 'active' : ''}`}
                  title="Expedientes digitales" onClick={() => go('expedientes')}>
                <FolderSharedIcon sx={isz} />
                {sidebarOpen && <span>Expedientes digitales</span>}
              </li>
              )}

              {/* ── Consolidado por cliente y alertas ── */}
              {puedeVerExpedientes && (
              <li className={`nav-item ${seccion === 'consolidado' ? 'active' : ''}`}
                  title="Consolidado y alertas" onClick={() => go('consolidado')}>
                <Badge badgeContent={alertasAbiertas} color="error">
                  <NotificationsActiveIcon sx={isz} />
                </Badge>
                {sidebarOpen && <span>Consolidado y alertas</span>}
              </li>
              )}

              {/* ── Metodología de riesgos (solo admin) ── */}
              {esAdmin && (
              <li className={`nav-item ${seccion === 'metodologia' ? 'active' : ''}`}
                  title="Metodología de riesgos" onClick={() => go('metodologia')}>
                <AssessmentIcon sx={isz} />
                {sidebarOpen && <span>Metodología de riesgos</span>}
              </li>
              )}

              {/* ── Custodia de documentos ── */}
              <li className={`nav-item ${seccion === 'custodia' ? 'active' : ''}`}
                  title="Custodia de Documentos" onClick={() => go('custodia')}>
                <SwapHorizIcon sx={isz} />
                {sidebarOpen && <span>Custodia de Documentos</span>}
              </li>

              {/* ── Gestiones especiales (submenu dinámico) ── */}
              {(esAdmin || modulosGestion.length > 0) && (
              <>
              <li
                className={`nav-item ${gestionesActive ? 'active' : ''}`}
                title="Gestiones especiales"
                onClick={() => {
                  if (!sidebarOpen) { setSidebarOpen(true); return; }
                  setMostrarSubmenuGestiones((v) => !v);
                  setMostrarSubmenu(false);
                  setMostrarSubmenuRecibos(false);
                  setMostrarSubmenuEscrituras(false);
                }}
              >
                <WorkOutlineIcon sx={isz} />
                {sidebarOpen && (
                  <>
                    <span style={{ flex: 1 }}>Gestiones especiales</span>
                    {mostrarSubmenuGestiones
                      ? <ExpandLessIcon sx={{ fontSize: 16 }} />
                      : <ExpandMoreIcon sx={{ fontSize: 16 }} />}
                  </>
                )}
              </li>
              {sidebarOpen && mostrarSubmenuGestiones && (
                <ul className="nav-submenu" ref={colocarSubmenu}>
                  {modulosGestion.map((m) => {
                    const Icono = ICONOS_MODULO[m.nombre] || StorefrontIcon;
                    const key = `gm:${m.nombre}`;
                    return (
                      <li key={m._id} className={`nav-sub-item ${seccion === key ? 'active' : ''}`}
                          onClick={() => go(key)}
                          style={{ display: 'flex', alignItems: 'center' }}>
                        <Icono sx={{ fontSize: 17 }} />
                        <span style={{ flex: 1 }}>Control de {m.nombre}</span>
                        {esAdmin && (
                          <span
                            onClick={(e) => { e.stopPropagation(); abrirEditarModulo(m); }}
                            title="Editar módulo"
                            style={{ display: 'inline-flex', opacity: 0.7, flex: '0 0 auto' }}
                          >
                            <EditIcon sx={{ fontSize: 15 }} />
                          </span>
                        )}
                      </li>
                    );
                  })}
                  {esAdmin && (
                    <li className="nav-sub-item" onClick={abrirNuevoModulo}>
                      <AddCircleOutlineIcon sx={{ fontSize: 17 }} />
                      <span>Nuevo módulo…</span>
                    </li>
                  )}
                </ul>
              )}
              </>
              )}

              {/* ── Anuncios (solo ADMIN) ── */}
              {puedeVerAnuncios && (
                <li className={`nav-item ${seccion === 'anuncios' ? 'active' : ''}`}
                    title="Anuncios" onClick={() => go('anuncios')}>
                  <CampaignIcon sx={isz} />
                  {sidebarOpen && <span>Anuncios</span>}
                </li>
              )}

              {/* ── Panel de administrador (solo ADMIN) ── */}
              {esAdmin && (
                <li className={`nav-item ${seccion === 'admin-panel' ? 'active' : ''}`}
                    title="Panel de administrador" onClick={() => go('admin-panel')}>
                  <AdminPanelSettingsIcon sx={isz} />
                  {sidebarOpen && <span>Panel de administrador</span>}
                </li>
              )}
            </>
          )}

          {/* ── Manual de usuario (todos los roles) ── */}
          <li className="nav-item" title="Manual de usuario"
              onClick={() => manualRef.current?.abrir()}>
            <MenuBookIcon sx={isz} />
            {sidebarOpen && <span>Manual de usuario</span>}
          </li>
        </ul>

        {/* Footer */}
        <div className="sidebar-footer">
          {sidebarOpen ? (
            <>
              <div className="sidebar-user-info">
                <span className="user-name">{user?.nombre || '-'}</span>
                <span className="user-meta">ID {user?._id || user?.id || '-'} · {user?.role || '-'}</span>
              </div>
              <button className="btn-logout btn-logout-full" onClick={() => transicion('salida', user?.nombre, logout)}>
                <LogoutIcon sx={{ fontSize: 17 }} />
                <span>Cerrar sesión</span>
              </button>
            </>
          ) : (
            <button className="btn-logout btn-logout-icon" onClick={() => transicion('salida', user?.nombre, logout)} title="Cerrar sesión">
              <LogoutIcon sx={{ fontSize: 18 }} />
            </button>
          )}
        </div>
      </aside>

      {/* ── MAIN CONTENT ── */}
      <div
        className="main-content-wrapper"
        style={{ marginLeft: sidebarOpen ? 276 : 64 }}
      >
        {/* Top bar */}
        <header className="topbar">
          {/* cada pantalla lleva su propio título; aquí no se repite */}
          <div className="topbar-title" />
          <div className="topbar-right">
            <CustodiaPorRecibirBanner />
            <CustodiaPendientesBanner />
            <BarraNotificaciones onVerAlertas={puedeVerExpedientes ? (foco) => { setAlertaFoco(foco || { abierta: true }); go('consolidado'); } : undefined} />
            <span className="topbar-date">{today}</span>
            <AyudaPasoAPaso rol={role} seccion={seccion} />
            <div className="topbar-user">
              <span className="topbar-user-id">{user?.nombre || user?._id || user?.id}</span>
              <span className="topbar-user-role">{user?.role}</span>
            </div>
          </div>
        </header>

        <main className="contenido">
          <div key={seccion} className={`anim-seccion pant pant-${seccion.split(':')[0]}`}>
            {ENCABEZADOS[seccion] && role !== 'PROTOCOLITO' && <Encabezado titulo={SECTION_LABELS[seccion]} detalle={ENCABEZADOS[seccion]} Icono={ICONOS_SECCION[seccion]} />}
            {renderContenido()}
          </div>
        </main>
      </div>

      {/* ── Nuevo módulo / editar módulo de Gestiones especiales (solo ADMIN) ── */}
      <Dialog open={nuevoModuloOpen} onClose={() => setNuevoModuloOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{editandoModuloId ? 'Editar módulo' : 'Nuevo módulo'}</DialogTitle>
        <DialogContent dividers>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 6 }}>
            <Entrada
              label="Nombre del cliente"
              size="small"
              value={nuevoModuloNombre}
              onChange={(e) => setNuevoModuloNombre(e.target.value)}
              placeholder="Ej. Casino, Del Río…"
              autoFocus
            />
            <Entrada
              select
              label="Quién lo puede ver"
              size="small"
              value={nuevoModuloVisibilidad}
              onChange={(e) => setNuevoModuloVisibilidad(e.target.value)}
            >
              <MenuItem value="admin">Solo administrador</MenuItem>
              <MenuItem value="todos">Todo el staff</MenuItem>
            </Entrada>
            {nuevoModuloError && (
              <div style={{ fontSize: 13, color: '#b4232c' }}>{nuevoModuloError}</div>
            )}
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNuevoModuloOpen(false)}>Cancelar</Button>
          <Button variant="contained" onClick={crearModuloGestion} disabled={nuevoModuloGuardando}>
            {nuevoModuloGuardando ? 'Guardando…' : (editandoModuloId ? 'Guardar cambios' : 'Crear módulo')}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
