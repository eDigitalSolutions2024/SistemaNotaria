// components/SalaDeCita.jsx — en el detalle de una cita: apartarle sala, cambiarla o quitarla.
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import MeetingRoomOutlinedIcon from '@mui/icons-material/MeetingRoomOutlined';
import API_URL from '../api';
import Selector from './ui/Selector';
import { avisar } from './ui/dialogos';

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

export default function SalaDeCita({ eventoId, calendarId }) {
  const [datos, setDatos] = useState(null);
  const cargar = useCallback(() => axios.get(`${API_URL}/salas/cita`, { ...auth(), params: { eventoId, calendarId } })
    .then(({ data }) => setDatos(data))
    .catch(() => setDatos(null)), [eventoId, calendarId]);
  useEffect(() => { setDatos(null); cargar(); }, [cargar]);

  if (!datos?.aplica) return null;

  const cambiar = async (salaId) => {
    try {
      await axios.put(`${API_URL}/salas/cita`, { eventoId, calendarId, salaId }, auth());
    } catch (e) {
      avisar(e?.response?.data?.mensaje || 'No se pudo apartar la sala.');
    }
    cargar();
  };

  return (
    <div className="cal-row">
      <div className="cal-row__icon"><MeetingRoomOutlinedIcon /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Selector
            label="Sala apartada" sx={{ width: '100%' }} value={datos.salaId} onChange={cambiar} disabled={!datos.editable}
            opciones={[{ valor: '', texto: 'Sin sala' }, ...datos.salas.filter((s) => s.libre).map((s) => ({ valor: s._id, texto: s.nombre }))]}
          />
      </div>
    </div>
  );
}
