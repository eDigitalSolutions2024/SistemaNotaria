// src/components/ConsolidadoClientes.jsx
// Consolidado por cliente (todos sus actos), acumulación de 6 meses y alertas
// de perfil transaccional (Fracc. II).
import React, { useCallback, useEffect, useState } from 'react';
import GroupsIcon from '@mui/icons-material/Groups';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import ManageSearchIcon from '@mui/icons-material/ManageSearch';
import PaymentsIcon from '@mui/icons-material/Payments';
import TimerIcon from '@mui/icons-material/Timer';
import { useAuth } from '../auth/AuthContext';
import AvisosExpediente from './AvisosExpediente';
import ListasOficiales from './ListasOficiales';
import RegistroEfectivo from './RegistroEfectivo';
import Alertas, { ALERTAS_SIN_FILTROS } from './consolidado/Alertas';
import Clientes from './consolidado/Clientes';
import Detalle from './consolidado/Detalle';
import Encabezado from './ui/Encabezado';
import useAltoDisponible from './ui/useAltoDisponible';
import useDireccion from './ui/useDireccion';
import usePreferencia from './ui/usePreferencia';
import './ui/base.css';

const PESTANAS = [
  { id: 'clientes', texto: 'Clientes', Icono: GroupsIcon, detalle: 'Cada cliente con todos sus actos, su grado de riesgo y lo acumulado.' },
  { id: 'alertas', texto: 'Alertas', Icono: NotificationsActiveIcon, detalle: 'Lo que hay que revisar, separado por cliente.' },
  { id: 'listas', texto: 'Listas y búsqueda', Icono: ManageSearchIcon, detalle: 'Listas oficiales y búsqueda por nombre, RFC o CURP.' },
  { id: 'efectivo', texto: 'Efectivo y metales', Icono: PaymentsIcon, detalle: 'Pagos en efectivo y metales preciosos.', soloAdmin: true },
  { id: 'urgentes', texto: 'Avisos de 24 horas', Icono: TimerIcon, detalle: 'Avisos urgentes y su plazo.', soloAdmin: true },
];

export default function ConsolidadoClientes({ foco, onFocoUsado }) {
  const { user } = useAuth();
  const esAdmin = String(user?.role || '').toUpperCase() === 'ADMIN';
  const pestanas = PESTANAS.filter((p) => esAdmin || !p.soloAdmin);
  const [pestana, setPestana] = usePreferencia('consolidado.pestana', 'clientes', pestanas.map((p) => p.id));
  const [clave, setClave] = useState(''); // cliente abierto
  const [filtrosClientes, setFiltrosClientes] = useState({});
  const [filtrosAlertas, setFiltrosAlertas] = useState(ALERTAS_SIN_FILTROS);
  const [resaltada, setResaltada] = useState('');
  const quitarResaltada = useCallback(() => setResaltada(''), []);
  const [llegadas, setLlegadas] = useState(0); // para volver a consultar al llegar desde la barra
  const [refPantalla, alto] = useAltoDisponible(18, 620);
  const anim = useDireccion(pestanas.findIndex((p) => p.id === pestana));

  useEffect(() => {
    if (!foco) return;
    setClave('');
    setPestana('alertas');
    setFiltrosAlertas({ ...ALERTAS_SIN_FILTROS, cliente: foco.cliente || '', estado: foco.abierta !== false ? 'ABIERTA' : '' });
    setResaltada(foco.id || '');
    setLlegadas((n) => n + 1);
    onFocoUsado?.();
  }, [foco, onFocoUsado, setPestana]);

  const actual = pestanas.find((p) => p.id === pestana) || pestanas[0];

  return (
    <div ref={refPantalla} className="ui-pantalla ui-llena" style={{ height: alto }}>
      <Encabezado titulo="Consolidado y alertas" Icono={NotificationsActiveIcon} detalle={actual.detalle} pestanas={pestanas} activa={pestana}
        onCambiar={(id) => { setClave(''); setPestana(id); }} />
      {clave ? (
        <div key={clave} className="ui-cuerpo anim-subseccion"><Detalle clave={clave} onVolver={() => setClave('')} /></div>
      ) : (
        <div key={pestana} className={`ui-cuerpo ${['clientes', 'alertas', 'efectivo'].includes(pestana) ? 'ui-columna' : ''} ${anim}`}>
          {pestana === 'clientes' && <Clientes filtros={filtrosClientes} onFiltros={setFiltrosClientes} onVer={setClave} />}
          {pestana === 'alertas' && <Alertas filtros={filtrosAlertas} onFiltros={setFiltrosAlertas} resaltada={resaltada} onResaltadaVista={quitarResaltada} recargar={llegadas} onVerCliente={setClave} />}
          {pestana === 'listas' && <ListasOficiales esAdmin={esAdmin} />}
          {pestana === 'efectivo' && esAdmin && <RegistroEfectivo />}
          {pestana === 'urgentes' && esAdmin && <AvisosExpediente />}
        </div>
      )}
    </div>
  );
}
