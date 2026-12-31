// components/AgendaSalas.jsx — lo apartado en un día, sala por sala, con los huecos libres a la vista.
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import CloseIcon from '@mui/icons-material/Close';
import { IconButton } from '@mui/material';
import API_URL from '../api';
import Calendario from './ui/Calendario';
import Ventana from './ui/Ventana';
import { avisar, confirmar } from './ui/dialogos';
import { fechaLocal } from './CitaDeHoy';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

const DESDE = 8;
const HASTA = 20;
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
export const hora = (v) => new Date(v).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
// posición de una hora dentro de la barra del día, en %
const lugar = (v) => {
  const d = new Date(v);
  return Math.min(100, Math.max(0, ((d.getHours() + d.getMinutes() / 60 - DESDE) / (HASTA - DESDE)) * 100));
};

export default function AgendaSalas({ abierta, salas, onCerrar, onCambio }) {
  const [fecha, setFecha] = useState(() => fechaLocal(new Date()));
  const [reservas, setReservas] = useState([]);

  const cargar = useCallback(() => axios.get(`${API_URL}/salas/reservas`, { ...auth(), params: { fecha } })
    .then(({ data }) => setReservas(data))
    .catch(() => setReservas([])), [fecha]);

  useEffect(() => { if (abierta) cargar(); }, [abierta, cargar]);

  // si movieron la cita en Outlook puede quedar encima de otra: se avisa
  const encimada = (r) => reservas.some((x) => x._id !== r._id && x.salaId === r.salaId && x.inicio < r.fin && x.fin > r.inicio);

  const quitar = async (r) => {
    if (!await confirmar(`¿Quitar el apartado de ${r.salaNombre} (${hora(r.inicio)} a ${hora(r.fin)})? La cita sigue en el calendario.`)) return;
    try {
      await axios.delete(`${API_URL}/salas/reservas/${r._id}`, auth());
      cargar();
      onCambio?.();
    } catch (e) {
      avisar(e?.response?.data?.mensaje || 'No se pudo quitar el apartado.');
    }
  };

  return (
    <Ventana abierta={abierta} onCerrar={onCerrar} ancho="md" Icono={EventOutlinedIcon} titulo="Agenda de salas" subtitulo="En azul lo apartado; lo demás está libre.">
      <Calendario label="Día" value={fecha} onChange={(v) => v && setFecha(v)} />
      <div className="sala-dia">
        <div className="sala-dia-fila horas">
          <span />
          <div>{Array.from({ length: (HASTA - DESDE) / 2 + 1 }, (_, i) => <small key={i} style={{ left: `${(i * 2 * 100) / (HASTA - DESDE)}%` }}>{DESDE + i * 2}:00</small>)}</div>
        </div>
        {salas.map((s) => (
          <div key={s._id} className="sala-dia-fila">
            <span>{s.nombre}</span>
            <div className="sala-dia-barra">
              {reservas.filter((r) => r.salaId === s._id).map((r) => (
                <i key={r._id} title={`${hora(r.inicio)} a ${hora(r.fin)} · ${r.cliente}`} style={{ left: `${lugar(r.inicio)}%`, width: `${Math.max(1.5, lugar(r.fin) - lugar(r.inicio))}%` }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <ul className="sala-dia-lista">
        {!reservas.length && <li className="vacio">Ninguna sala apartada este día.</li>}
        {reservas.map((r) => (
          <li key={r._id}>
            <b className={encimada(r) ? 'choque' : undefined} title={encimada(r) ? 'Se encima con otro apartado de la misma sala' : undefined}>{hora(r.inicio)} a {hora(r.fin)}{encimada(r) && <WarningAmberIcon fontSize="inherit" sx={{ verticalAlign: '-2px', ml: 0.5 }} />}</b>
            <span>{r.salaNombre}</span>
            <span className="quien" title={r.cliente}>{r.cliente}{r.abogadoNombre ? ` · ${r.abogadoNombre}` : ''}</span>
            <IconButton size="small" aria-label="Quitar apartado" onClick={() => quitar(r)}><CloseIcon sx={{ fontSize: 16 }} /></IconButton>
          </li>
        ))}
      </ul>
    </Ventana>
  );
}
