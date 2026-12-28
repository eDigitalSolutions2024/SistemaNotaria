import React, { useEffect, useState } from 'react';
import BadgeIcon from '@mui/icons-material/Badge';
import { DataGrid } from '@mui/x-data-grid';
import Tarjeta from './ui/Tarjeta';
import '../css/RegistrarCliente.css';
import '../css/estilos.css';
import API_URL from '../api';

const AbogadosTable = () => {
  const [abogados, setAbogados] = useState([]);

  useEffect(() => {
    const token = localStorage.getItem('token');
    fetch(`${API_URL}/abogados`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).then(res => res.json())
      .then(data => setAbogados(Array.isArray(data) ? data : []))
      .catch(error => console.error('Error al cargar abogados:', error));
  }, []);

  const columnas = [
    { field: '_id', headerName: 'ID', width: 90 },
    { field: 'nombre', headerName: 'Nombre', flex: 1, minWidth: 220 },
    { field: 'asignaciones', headerName: 'Asignaciones', width: 140, type: 'number' },
    { field: 'disponible', headerName: 'Disponible', width: 120, valueGetter: (_v, r) => (r.disponible ? 'Sí' : 'No') },
    { field: 'orden', headerName: 'Orden', width: 100, type: 'number' },
    { field: 'ubicacion', headerName: 'Ubicación', width: 160 },
  ];

  return (
    <Tarjeta titulo="Abogados registrados" Icono={BadgeIcon}>
      <div className="rcl-tabla">
        <DataGrid
          autoHeight density="compact" rows={abogados} columns={columnas} getRowId={(r) => r._id} disableRowSelectionOnClick
          pageSizeOptions={[10, 15]} initialState={{ pagination: { paginationModel: { pageSize: 10 } } }}
        />
      </div>
    </Tarjeta>
  );
};

export default AbogadosTable;
