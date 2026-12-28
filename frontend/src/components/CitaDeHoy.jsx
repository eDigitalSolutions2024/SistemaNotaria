// components/CitaDeHoy.jsx — el cliente viene con cita: se elige cuál es (del calendario
// de hoy) y la sala que tiene apartada, o una libre si no apartó.
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import API_URL from '../api';
import Selector from './ui/Selector';

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
const dos = (n) => String(n).padStart(2, '0');
export const fechaLocal = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
export const fechaHoraLocal = (d) => `${fechaLocal(d)}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
export const SIN_EVENTO = 'ninguno';

export default function CitaDeHoy({ conCita, eventoId, salaId, onElegir, onSinCalendario, onSalas }) {
  const [citas, setCitas] = useState(null); // null = cargando, false = sin calendario
  const [reservas, setReservas] = useState([]);
  const [salas, setSalas] = useState([]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const hoy = new Date();
      const manana = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);
      try {
        if (!conCita) throw new Error('sin cita');
        const { data: cal } = await axios.get(`${API_URL}/calendar/calendars`, auth());
        const calendarios = [{ id: 'primary', name: cal?.primary?.name || 'Principal' }, ...(cal?.calendars || [])];
        const { data } = await axios.get(`${API_URL}/calendar/events`, {
          ...auth(),
          params: { from: fechaLocal(hoy), to: fechaLocal(manana), calendarIds: calendarios.map((c) => c.id).join(',') },
        });
        const nombreDe = new Map(calendarios.map((c) => [c.id, c.name]));
        if (vivo) {
          setCitas((data.events || []).filter((e) => !e.allDay).map((e) => ({
            id: e.extendedProps.eventId, titulo: e.title, hora: String(e.start).slice(11, 16), calendario: nombreDe.get(e.extendedProps.calendarId) || '',
          })));
        }
      } catch {
        if (vivo && conCita) { setCitas(false); onSinCalendario?.(); }
      }
      // si el servidor aún no sabe de apartados, simplemente no se ofrecen salas
      const [r, s] = await Promise.all([
        axios.get(`${API_URL}/salas/reservas`, { ...auth(), params: { fecha: fechaLocal(hoy) } }).catch(() => ({ data: [] })),
        axios.get(`${API_URL}/salas/disponibles`, { ...auth(), params: { inicio: fechaHoraLocal(hoy), fin: fechaHoraLocal(new Date(hoy.getTime() + 30 * 60000)) } }).catch(() => ({ data: [] })),
      ]);
      if (vivo) { setReservas(r.data); setSalas(s.data); onSalas?.(s.data.length > 0); }
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conCita]);

  if (conCita && citas === false && !salas.length) return <span className="rcl-tenue">No se pudo leer el calendario; se registra sin ligar la cita.</span>;

  const apartadaDe = (id) => reservas.find((r) => r.eventoId && r.eventoId === id);
  const apartada = conCita ? apartadaDe(eventoId) : null;
  const libres = salas.filter((s) => s.libre);

  return (
    <div className={conCita ? 'rcl-par rcl-cita-par' : undefined}>
      {conCita && (citas === false ? <span className="rcl-tenue">No se pudo leer el calendario.</span> : (
        <Selector
          label="¿Cuál es su cita de hoy? *" sx={{ width: '100%' }} sinBusqueda={false} placeholder={citas ? 'Elija la cita' : 'Cargando citas…'}
          value={eventoId} onChange={(v) => onElegir({ eventoId: v, salaId: apartadaDe(v) ? '' : null, cita: (citas || []).find((c) => c.id === v) })}
          opciones={[
            ...(citas || []).map((c) => ({ valor: c.id, texto: `${c.hora} · ${c.titulo} (${c.calendario})` })),
            { valor: SIN_EVENTO, texto: 'No está en el calendario' },
          ]}
        />
      ))}
      {apartada ? (
        <div className="rcl-apartada"><span>Sala apartada</span><b>{apartada.salaNombre}</b></div>
      ) : salas.length > 0 && (
        <Selector
          label="Sala *" sx={{ width: '100%' }} placeholder={libres.length ? 'Elija una sala libre' : 'No hay salas libres'}
          value={salaId} onChange={(v) => onElegir({ eventoId, salaId: v })}
          opciones={[{ valor: '', texto: 'Sin sala por ahora' }, ...libres.map((s) => ({ valor: s._id, texto: s.nombre }))]}
        />
      )}
    </div>
  );
}
