// Las alertas en tabla; al dar clic se abre la alerta en una ventana para resolverla.
import React, { useEffect, useState } from 'react';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
import { VariasJuntas, porCliente } from '../AlertasPorCliente';
import Boton from '../ui/Boton';
import Segmentos from '../ui/Segmentos';
import TablaFija from '../ui/TablaFija';
import Ventana from '../ui/Ventana';
import TarjetaAlerta from './TarjetaAlerta';
import { BASE, ESTADOS, TIPOS, fechaHora } from './comun';

const tipoDe = (a) => (a.coincidencia?.por === 'nombre parcial' ? 'Coincidencia parcial de nombre' : TIPOS[a.tipo] || a.tipo);
const estadoDe = (a) => (a.tipo === 'COINCIDENCIA_LISTA' && a.estado === 'ATENDIDA' ? 'Confirmada' : ESTADOS[a.estado] || a.estado);
// en las coincidencias basta con saber con quién y en qué lista
const resumen = (a) => (a.coincidencia ? `Con «${a.coincidencia.nombre}»${a.coincidencia.situacion ? ` (${a.coincidencia.situacion})` : ''}` : a.mensaje);
export const coincidenciasAbiertas = (alertas) => alertas.filter((a) => a.tipo === 'COINCIDENCIA_LISTA' && a.estado === 'ABIERTA');

export default function TablaAlertas({ alertas, onCambio, onVerCliente, resaltada, onResaltadaVista, clave, vacio, conEstados }) {
  const [viendo, setViendo] = useState(''); // id de la alerta abierta
  const [ver, setVer] = useState('pendientes');
  const pendientes = alertas.filter((a) => a.estado === 'ABIERTA');
  const resueltas = alertas.filter((a) => a.estado !== 'ABIERTA');
  const lista = !conEstados ? alertas : ver === 'pendientes' ? pendientes : ver === 'resueltas' ? resueltas : alertas;
  // primero lo que falta por atender; lo de un mismo cliente, junto
  const filas = porCliente([...lista].sort((a, b) => (b.estado === 'ABIERTA') - (a.estado === 'ABIERTA'))).flatMap(([, suyas]) => suyas);
  // si al resolverla deja de estar en la lista, la ventana se cierra sola
  const alerta = alertas.find((a) => a._id === viendo);
  const juntas = alerta ? coincidenciasAbiertas(alertas.filter((a) => a.persona === alerta.persona)) : [];

  // al llegar desde la barra de notificaciones se abre directo
  useEffect(() => {
    if (!resaltada || !alertas.some((a) => a._id === resaltada)) return;
    setViendo(resaltada);
    onResaltadaVista?.();
  }, [resaltada, alertas, onResaltadaVista]);

  const conCliente = !!onVerCliente;
  const columnas = [
    conCliente && { titulo: 'Cliente', ancho: '20%', valor: (a) => <strong className="ui-may">{a.nombre}</strong> },
    { titulo: 'Tipo', ancho: conCliente ? '18%' : '22%', valor: (a) => <span className={`ui-accion${a.estado === 'ABIERTA' ? ' alerta' : ''}`}>{tipoDe(a)}</span> },
    { titulo: 'Qué pasó', ancho: conCliente ? '28%' : '39%', valor: resumen },
    { titulo: 'Atiende', ancho: conCliente ? '12%' : '14%', valor: (a) => <span className="ui-may">{a.abogados?.join(', ') || '—'}</span> },
    { titulo: 'Estado', ancho: '11%', valor: (a) => <span className={a.estado === 'ABIERTA' ? 'ui-accion alerta' : `ui-estado${a.estado === 'ATENDIDA' ? ' si' : ''}`}>{estadoDe(a)}</span> },
    { titulo: 'Fecha', ancho: conCliente ? '11%' : '14%', valor: (a) => fechaHora(a.createdAt) },
  ].filter(Boolean);

  return (
    <>
      {conEstados && (
        <Segmentos label="Cuáles ver" value={ver} onChange={setVer} opciones={[
          { valor: 'pendientes', texto: 'Por atender', conteo: pendientes.length },
          { valor: 'resueltas', texto: 'Ya resueltas', conteo: resueltas.length },
          { valor: 'todas', texto: 'Todas', conteo: alertas.length },
        ]} />
      )}
      <TablaFija key={`${clave}${ver}`} filas={filas} clave={(a) => a._id} columnas={columnas} nombre="alertas" onVer={(a) => setViendo(a._id)}
        estilo={(a) => (a.estado === 'ABIERTA' ? undefined : { opacity: 0.6 })}
        vacio={conEstados && ver === 'pendientes' && alertas.length ? 'No hay nada por atender.' : vacio} />
      <span className="ui-conteo">«Por atender» es lo que falta revisar. «Ya no aplica»: el sistema la cerró porque cambiaron los datos; no hay que hacer nada.</span>
      <Ventana abierta={!!alerta} onCerrar={() => setViendo('')} ancho="md" Icono={NotificationsActiveIcon} tono={alerta?.estado === 'ABIERTA' ? 'rojo' : 'gris'}
        titulo={alerta?.nombre || ''} subtitulo={alerta ? tipoDe(alerta) : ''}
        acciones={alerta && onVerCliente ? <Boton tipo="suave" onClick={() => onVerCliente(alerta.persona)}>Ver cliente</Boton> : null}>
        {alerta && (
          <div className="ui-pila">
            {juntas.length > 1 && <VariasJuntas key={juntas.map((a) => a._id).join()} base={BASE} alertas={juntas} onCambio={onCambio} />}
            <TarjetaAlerta key={`${alerta._id}-${alerta.estado}`} alerta={alerta} onCambio={onCambio} />
          </div>
        )}
      </Ventana>
    </>
  );
}
