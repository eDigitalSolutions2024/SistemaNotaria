// Ventana para que el administrador corrija a un cliente mal registrado.
import React, { useState } from 'react';
import axios from 'axios';
import { Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import API_URL from '../api';
import Boton from './ui/Boton';
import Entrada from './ui/Entrada';
import Nota from './ui/Nota';

export default function EditarCliente({ cliente, onCerrar, onGuardado }) {
  // con el nombre ya separado se editan sus partes; los registros antiguos, completo
  const separado = !!(cliente.nombres || cliente.primer_apellido);
  const [datos, setDatos] = useState({
    nombre: cliente.nombre || '', nombres: cliente.nombres || '', primer_apellido: cliente.primer_apellido || '',
    segundo_apellido: cliente.segundo_apellido || '', numero_telefono: cliente.numero_telefono || '',
  });
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const campo = (clave, label, extra) => (
    <Entrada label={label} value={datos[clave]} onChange={(e) => setDatos((d) => ({ ...d, [clave]: e.target.value }))} {...extra} />
  );

  const guardar = async () => {
    if (guardando) return;
    setError('');
    setGuardando(true);
    try {
      await axios.put(`${API_URL}/clientes/${cliente.id}`, datos, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
      onGuardado();
    } catch (err) {
      setError(err.response?.data?.mensaje || 'No se pudo guardar.');
      setGuardando(false);
    }
  };

  return (
    <Dialog open onClose={onCerrar} maxWidth="xs" fullWidth>
      {/* sin <form>: estilos.css pinta los formularios como las pantallas antiguas */}
      <div onKeyDown={(e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); guardar(); } }}>
        <DialogTitle>Editar cliente #{cliente.id}</DialogTitle>
        <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {separado ? (
            <>
              {campo('nombres', 'Nombre(s)', { required: true, autoFocus: true })}
              {campo('primer_apellido', 'Apellido paterno', { required: true })}
              {campo('segundo_apellido', 'Apellido materno')}
            </>
          ) : campo('nombre', 'Nombre completo', { required: true, autoFocus: true })}
          {campo('numero_telefono', 'Teléfono')}
          {error && <Nota tono="error">{error}</Nota>}
        </DialogContent>
        <DialogActions>
          <Boton tipo="borde" grande onClick={onCerrar}>Cancelar</Boton>
          <Boton tipo="primario" grande onClick={guardar} ocupado={guardando}>Guardar cambios</Boton>
        </DialogActions>
      </div>
    </Dialog>
  );
}
