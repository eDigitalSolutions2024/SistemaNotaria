// Las alertas en tabla; al dar clic se abren en una ventana para resolverlas. En la vista
// general hay un renglón por cliente con sus tipos agrupados.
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
const abierta = (a) => a.estado === 'ABIERTA';
const TIPOS_A_LA_VISTA = 3;

// Los tipos de un cliente, sin repetir; primero los que faltan por atender.
function Tipos({ alertas }) {
  const tipos = new Map();
  [...alertas].sort((a, b) => abierta(b) - abierta(a)).forEach((a) => {
    const t = tipos.get(tipoDe(a)) || { n: 0, abierta: false };
    tipos.set(tipoDe(a), { n: t.n + 1, abierta: t.abierta || abierta(a) });
  });
  const lista = [...tipos];
  const visibles = lista.length > TIPOS_A_LA_VISTA ? lista.slice(0, TIPOS_A_LA_VISTA - 1) : lista;
  const resto = lista.slice(visibles.length);
  return (
    <span className="al-tipos">
      {visibles.map(([texto, t]) => <span key={texto} className={`ui-accion${t.abierta ? ' alerta' : ''}`}>{texto}{t.n > 1 ? ` ×${t.n}` : ''}</span>)}
      {resto.length > 0 && <span className="al-mas" title={resto.map(([texto]) => texto).join(', ')}>y {resto.length} tipos más</span>}
    </span>
  );
}

// Todo lo de un cliente, resumido en un renglón.
const grupoDe = ([nombre, suyas]) => ({
  nombre,
  suyas,
  porAtender: suyas.filter(abierta).length,
  abogados: [...new Set(suyas.flatMap((a) => a.abogados || []))],
  ultima: suyas.reduce((m, a) => (new Date(a.createdAt) > new Date(m) ? a.createdAt : m), suyas[0].createdAt),
});

export const coincidenciasAbiertas = (alertas) => alertas.filter((a) => a.tipo === 'COINCIDENCIA_LISTA' && a.estado === 'ABIERTA');

export default function TablaAlertas({ alertas, onCambio, onVerCliente, resaltada, onResaltadaVista, clave, vacio, conEstados }) {
  const [viendo, setViendo] = useState(''); // lo abierto: un cliente (vista general) o una alerta
  const [ver, setVer] = useState('pendientes');
  const pendientes = alertas.filter((a) => a.estado === 'ABIERTA');
  const resueltas = alertas.filter((a) => a.estado !== 'ABIERTA');
  const lista = !conEstados ? alertas : ver === 'pendientes' ? pendientes : ver === 'resueltas' ? resueltas : alertas;
  const conCliente = !!onVerCliente;
  // primero lo que falta por atender
  const ordenadas = [...lista].sort((a, b) => abierta(b) - abierta(a));
  const filas = conCliente ? porCliente(ordenadas).map(grupoDe) : ordenadas;
  // si al resolverlas dejan de estar en la lista, la ventana se cierra sola
  const abiertas = !viendo ? [] : conCliente ? ordenadas.filter((a) => a.nombre === viendo) : alertas.filter((a) => a._id === viendo);
  const alerta = abiertas[0];
  const juntas = alerta ? coincidenciasAbiertas(conCliente ? abiertas : alertas.filter((a) => a.persona === alerta.persona)) : [];

  // al llegar desde la barra de notificaciones se abre directo
  useEffect(() => {
    const llegada = resaltada && alertas.find((a) => a._id === resaltada);
    if (!llegada) return;
    setViendo(conCliente ? llegada.nombre : llegada._id);
    onResaltadaVista?.();
  }, [resaltada, alertas, conCliente, onResaltadaVista]);

  const etiquetaEstado = (a) => <span className={abierta(a) ? 'ui-accion alerta' : `ui-estado${a.estado === 'ATENDIDA' ? ' si' : ''}`}>{estadoDe(a)}</span>;
  const columnas = conCliente ? [
    { titulo: 'Cliente', ancho: '20%', valor: (g) => <strong className="ui-may">{g.nombre}</strong> },
    { titulo: 'Tipo', ancho: '20%', valor: (g) => <Tipos alertas={g.suyas} /> },
    { titulo: 'Qué pasó', ancho: '26%', valor: (g) => resumen(g.suyas[0]) },
    { titulo: 'Atiende', ancho: '12%', valor: (g) => <span className="ui-may">{g.abogados.join(', ') || '—'}</span> },
    { titulo: 'Estado', ancho: '11%', valor: (g) => (g.porAtender > 1 ? <span className="ui-accion alerta">{g.porAtender} por atender</span>
      : g.porAtender || g.suyas.length === 1 ? etiquetaEstado(g.suyas[0]) : <span className="ui-estado">{g.suyas.length} resueltas</span>) },
    { titulo: 'Fecha', ancho: '11%', valor: (g) => fechaHora(g.ultima) },
  ] : [
    { titulo: 'Tipo', ancho: '22%', valor: (a) => <span className={`ui-accion${abierta(a) ? ' alerta' : ''}`}>{tipoDe(a)}</span> },
    { titulo: 'Qué pasó', ancho: '39%', valor: resumen },
    { titulo: 'Atiende', ancho: '14%', valor: (a) => <span className="ui-may">{a.abogados?.join(', ') || '—'}</span> },
    { titulo: 'Estado', ancho: '11%', valor: etiquetaEstado },
    { titulo: 'Fecha', ancho: '14%', valor: (a) => fechaHora(a.createdAt) },
  ];

  return (
    <>
      {conEstados && (
        <Segmentos label="Cuáles ver" value={ver} onChange={setVer} opciones={[
          { valor: 'pendientes', texto: 'Por atender', conteo: pendientes.length },
          { valor: 'resueltas', texto: 'Ya resueltas', conteo: resueltas.length },
          { valor: 'todas', texto: 'Todas', conteo: alertas.length },
        ]} />
      )}
      <TablaFija key={`${clave}${ver}`} filas={filas} clave={(f) => (conCliente ? f.nombre : f._id)} columnas={columnas} nombre={conCliente ? 'clientes' : 'alertas'}
        onVer={(f) => setViendo(conCliente ? f.nombre : f._id)}
        estilo={(f) => ((conCliente ? f.porAtender : abierta(f)) ? undefined : { opacity: 0.6 })}
        vacio={conEstados && ver === 'pendientes' && alertas.length ? 'No hay nada por atender.' : vacio} />
      <span className="ui-conteo">«Por atender» es lo que falta revisar. «Ya no aplica»: el sistema la cerró porque cambiaron los datos; no hay que hacer nada.</span>
      <Ventana abierta={!!alerta} onCerrar={() => setViendo('')} ancho="md" Icono={NotificationsActiveIcon} tono={abiertas.some(abierta) ? 'rojo' : 'gris'}
        titulo={alerta?.nombre || ''} subtitulo={!alerta ? '' : abiertas.length > 1 ? `${abiertas.length} alertas` : tipoDe(alerta)}
        acciones={alerta && onVerCliente ? <Boton tipo="suave" onClick={() => onVerCliente(alerta.persona)}>Ver cliente</Boton> : null}>
        {alerta && (
          <div className="ui-pila">
            {juntas.length > 1 && <VariasJuntas key={juntas.map((a) => a._id).join()} base={BASE} alertas={juntas} onCambio={onCambio} />}
            {abiertas.map((a) => <TarjetaAlerta key={`${a._id}-${a.estado}`} alerta={a} onCambio={onCambio} />)}
          </div>
        )}
      </Ventana>
    </>
  );
}
