// Campana de la barra superior: coincidencias en listas y avisos recientes.
import React, { useEffect, useState } from 'react';
import CampaignIcon from '@mui/icons-material/Campaign';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import axios from 'axios';
import PersonIcon from '@mui/icons-material/Person';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import Boton from './ui/Boton';
import Pastilla from './ui/Pastilla';
import Ventana from './ui/Ventana';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const describir = (c) => (c.relacion ? `${c.relacion} «${c.sujeto}» del cliente «${c.cliente}»` : `«${c.sujeto}»`);

const fecha = (v) => new Date(v).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

export default function BarraNotificaciones({ onVerAlertas }) {
  const [datos, setDatos] = useState({ coincidencias: [], avisos: [] });
  const [aviso, setAviso] = useState(null); // aviso abierto en ventana

  useEffect(() => {
    let vivo = true;
    const cargar = () => axios.get(`${API}/notificaciones`)
      .then(({ data }) => { if (vivo) setDatos({ coincidencias: data.coincidencias || [], avisos: data.avisos || [] }); })
      .catch(() => {});
    cargar();
    const t = setInterval(cargar, 60 * 1000);
    window.addEventListener('alertas-actualizadas', cargar);
    return () => { vivo = false; clearInterval(t); window.removeEventListener('alertas-actualizadas', cargar); };
  }, []);

  const { coincidencias, avisos } = datos;
  const total = coincidencias.length + avisos.length;
  const hayListas = coincidencias.length > 0;
  const porRevisar = coincidencias.filter((c) => !c.confirmada).length;
  const confirmadas = coincidencias.length - porRevisar;
  const resumen = [
    porRevisar && `${porRevisar} por revisar en listas`,
    confirmadas && `${confirmadas} confirmada(s) en listas`,
  ].filter(Boolean).join(' · ');

  // con coincidencias sin revisar el aviso es amplio y dice de quién son
  const pendientes = coincidencias.filter((c) => !c.confirmada);
  // lleva a la tarjeta de esa alerta, donde se confirma o se descarta
  const revisar = (c) => onVerAlertas({ id: c.id, cliente: c.cliente, abierta: !c.confirmada });
  // todas las de una persona, o las de todos si no se indica
  const revisarCliente = (cliente = '') => onVerAlertas({ cliente, abierta: porRevisar > 0 });
  const porCliente = [...coincidencias.reduce((m, c) => m.set(c.cliente, [...(m.get(c.cliente) || []), c]), new Map())];
  const nombres = [...new Set(pendientes.map((c) => c.sujeto))];
  const quienes = (
    <>
      {nombres.slice(0, 2).map((n) => <span key={n} className="ui-nombre"><PersonIcon sx={{ fontSize: 14 }} />{n}</span>)}
      {nombres.length > 2 && <span className="ui-nombre">+{nombres.length - 2}</span>}
    </>
  );
  const amplio = porRevisar > 0 && {
    titulo: porRevisar === 1 ? '1 coincidencia en listas sin revisar' : `${porRevisar} coincidencias en listas sin revisar`,
    detalle: <>{quienes} {onVerAlertas ? 'Confirme o descarte antes de continuar con sus trámites.' : 'Avise al abogado responsable.'}</>,
    resumen: nombres.join(', '),
    accion: onVerAlertas ? 'Revisar' : 'Ver detalle',
    // si todas son de la misma persona, llega ya filtrado por ella
    onAccion: onVerAlertas && (() => revisarCliente(new Set(pendientes.map((c) => c.cliente)).size === 1 ? pendientes[0].cliente : '')),
  };

  return (
    <>
    <Pastilla
      amplio={amplio}
      tono={hayListas ? 'rojo' : 'gris'} Icono={hayListas ? WarningAmberIcon : NotificationsNoneIcon}
      texto={resumen} conteo={total} titulo="Notificaciones"
    >
      {(cerrar) => (
        <>
          {!total && <span className="ui-conteo">Sin notificaciones pendientes.</span>}
          {porCliente.map(([cliente, suyas]) => (
            <div key={cliente} className="ui-panel-grupo">
              <header>
                <span className="ui-panel-persona"><PersonIcon sx={{ fontSize: 18 }} /></span>
                <span className="ui-may">{cliente}</span>
                {onVerAlertas && (
                  <Boton tipo="peligro" onClick={() => { cerrar(); revisarCliente(cliente); }}>
                    {suyas.length === 1 ? 'Revisar' : `Revisar las ${suyas.length}`}
                  </Boton>
                )}
              </header>
              {suyas.map((c) => (
                <button
                  type="button" key={c.id} className="ui-panel-item rojo clic" disabled={!onVerAlertas}
                  onClick={() => { cerrar(); revisar(c); }}
                >
                  <span style={{ flex: 1 }}>
                    <b style={{ color: '#b91c1c' }}>{c.confirmada ? 'Confirmada' : 'Por revisar'}:</b>{' '}
                    {describir(c)} en la lista {c.lista}
                    {c.detalle && <small>{c.detalle}</small>}
                    <small>{fecha(c.fecha)}</small>
                  </span>
                  {onVerAlertas && <ChevronRightIcon sx={{ color: 'var(--t13)' }} />}
                </button>
              ))}
            </div>
          ))}
          {avisos.map((a) => (
            <button
              type="button" key={a.id} className={`ui-panel-item clic${a.urgente ? ' rojo' : ''}`}
              onClick={() => { cerrar(); setAviso(a); }}
            >
              <span style={{ flex: 1 }}>
                <b>{a.urgente ? 'URGENTE — ' : ''}{a.titulo}</b>
                <span className="ui-panel-resumen">{a.mensaje}</span>
                <small>{fecha(a.fecha)}</small>
              </span>
              <ChevronRightIcon sx={{ color: 'var(--t13)' }} />
            </button>
          ))}
          {hayListas && onVerAlertas && (
            <Boton tipo="peligro" grande fullWidth onClick={() => { cerrar(); revisarCliente(); }}>Revisar todas las personas</Boton>
          )}
        </>
      )}
    </Pastilla>
    <Ventana
      abierta={!!aviso} onCerrar={() => setAviso(null)} titulo={aviso?.titulo || ''} subtitulo={aviso ? fecha(aviso.fecha) : ''}
      Icono={CampaignIcon} tono={aviso?.urgente ? 'rojo' : 'azul'}
    >
      <p className="ui-texto">{aviso?.mensaje}</p>
    </Ventana>
    </>
  );
}
