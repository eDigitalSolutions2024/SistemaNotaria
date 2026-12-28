import React, { useEffect, useState } from 'react';
import MeetingRoomOutlinedIcon from '@mui/icons-material/MeetingRoomOutlined';
import { notificar } from './ui/flotantes';
import axios from 'axios';
import API_URL from '../api';
import { avisar } from './ui/dialogos';
import Boton from './ui/Boton';
import Selector from './ui/Selector';
import Tarjeta from './ui/Tarjeta';
import '../css/RegistrarCliente.css';
import AgendaSalas, { hora } from './AgendaSalas';
import { fechaLocal } from './CitaDeHoy';


const TablaSalas = () => {
  const [salas, setSalas] = useState([]);
  const [abogados, setAbogados] = useState([]);
  const [seleccionados, setSeleccionados] = useState({});
  const [reservas, setReservas] = useState([]);
  const [agenda, setAgenda] = useState(false);

  useEffect(() => {
    fetchSalas();
    fetchAbogados();
    fetchReservas();
    const cada = setInterval(() => { fetchSalas(); fetchReservas(); }, 60000);
    return () => clearInterval(cada);
  }, []);

  const fetchReservas = () => axios.get(`${API_URL}/salas/reservas`, {
    params: { fecha: fechaLocal(new Date()) }, headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
  }).then(({ data }) => setReservas(data)).catch(() => {});

  // lo siguiente apartado hoy en esa sala
  const proxima = (salaId) => reservas.find((r) => r.salaId === salaId && new Date(r.fin) > new Date());

  const fetchSalas = async () => {
    try {
      const res = await axios.get(`${API_URL}/salas`);
      setSalas(res.data);
    } catch (error) {
      console.error('Error al cargar salas:', error);
    }
  };

  const fetchAbogados = async () => {
    try {
      const res = await axios.get(`${API_URL}/abogados`);
      // Solo mostrar abogados que están asignados a un cliente pero que NO tienen sala aún
      setAbogados(res.data);
    } catch (error) {
      console.error('Error al cargar abogados:', error);
    }
  };

  const asignarSala = async (salaId) => {
    const abogadoId = seleccionados[salaId];
    if (!abogadoId) return avisar("Selecciona un abogado");
    try {
      await axios.put(`${API_URL}/salas/asignar`, {
        salaId,
        abogadoId,
      });
      notificar('Sala asignada correctamente.');
      fetchSalas();
      fetchAbogados();
    } catch (error) {
      console.error(error);
      avisar(error?.response?.data?.mensaje || 'No se pudo asignar la sala.');
    }
  };

  const liberarSala = async (salaId) => {
    try {
      await axios.put(`${API_URL}/salas/liberar/${salaId}`);
      notificar('Sala liberada.');
      fetchSalas();
      fetchAbogados();
    } catch (error) {
      console.error(error);
      avisar('❌ Error al liberar sala');
    }
  };

  const handleSelectChange = (salaId, value) => {
    setSeleccionados(prev => ({ ...prev, [salaId]: value }));
  };

  // apartada: su cita es ahora o empieza en los próximos 30 minutos
  const enCurso = (r) => r && new Date(r.inicio) <= new Date(Date.now() + 30 * 60000);
  const estado = (sala) => (!sala.disponible ? 'ocupada' : enCurso(proxima(sala._id)) ? 'apartada' : 'libre');

  const porAsignar = abogados.filter((a) => a.disponible === false && (!a.ubicacion || a.ubicacion === '---' || a.ubicacion === 'Sin sala'));

  return (
    <Tarjeta titulo="Salas" Icono={MeetingRoomOutlinedIcon} accion={<Boton tipo="borde" onClick={() => setAgenda(true)}>Agenda del día</Boton>}>
      <AgendaSalas abierta={agenda} salas={salas} onCerrar={() => setAgenda(false)} onCambio={fetchReservas} />
      <ul className="rcl-salas">
        {salas.map((sala) => (
          <li key={sala._id} className={estado(sala)}>
            <div className="rcl-sala-nombre">
              <strong>{sala.nombre}</strong>
              <span><i />{{ libre: 'Disponible', apartada: 'Apartada', ocupada: 'Ocupada' }[estado(sala)]}</span>
              {proxima(sala._id) && (
                <small className="rcl-sala-apartada" title={proxima(sala._id).cliente}>
                  {estado(sala) === 'libre' ? 'Cita ' : ''}{hora(proxima(sala._id).inicio)}
                </small>
              )}
            </div>
            <div className="rcl-sala-quien">
              {!sala.abogado_asignado ? (
                <Selector
                  value={String(seleccionados[sala._id] || '')} onChange={(v) => handleSelectChange(sala._id, v)} placeholder="Abogado…" sx={{ width: '100%', minWidth: 0 }}
                  opciones={porAsignar.map((a) => ({ valor: String(a._id), texto: a.nombre }))}
                />
              ) : (
                <b>{abogados.find((a) => a._id === sala.abogado_asignado)?.nombre || 'Cargando...'}</b>
              )}
            </div>
            {sala.abogado_asignado
              ? <Boton tipo="peligro" onClick={() => liberarSala(sala._id)}>Liberar</Boton>
              : <Boton tipo="suave" disabled={!seleccionados[sala._id]} onClick={() => asignarSala(sala._id)}>Asignar</Boton>}
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
};

export default TablaSalas;
