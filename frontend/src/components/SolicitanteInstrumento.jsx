// frontend/src/components/SolicitanteInstrumento.jsx
// "¿Quién solicita el instrumento?" (art. 13 de las Reglas LFPIORPI). Parte del
// "Complemento del abogado". Va fuera de cualquier <form>: tiene su propio botón
// de guardar.
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Box, Button, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import API_URL from '../api';
import { MotivoCambio, MOTIVO_VACIO, motivoCompleto, textoUltimoCambio, HistorialExpediente } from './HistorialExpediente';

const AUTORIDADES = {
  'Credencial para votar (INE)': 'Instituto Nacional Electoral',
  'Pasaporte mexicano': 'Secretaría de Relaciones Exteriores',
  'Pasaporte extranjero': '',
  'Licencia de conducir': '',
  'Tarjeta de residente (INM)': 'Instituto Nacional de Migración',
  'Cartilla militar': 'Secretaría de la Defensa Nacional',
};

const VACIO = {
  eleccion: '', nombres: '', primer_apellido: '', segundo_apellido: '', fecha_nacimiento: '', curp: '', rfc: '',
  identificacion_nombre: 'Credencial para votar (INE)', identificacion_autoridad: 'Instituto Nacional Electoral', identificacion_numero: '',
};
const OTRA = 'OTRA';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

export default function SolicitanteInstrumento({ clienteId, version = 0, onGuardado }) {
  const [info, setInfo] = useState(null);
  const [form, setForm] = useState(VACIO);
  const [motivo, setMotivo] = useState(MOTIVO_VACIO);
  const [mensaje, setMensaje] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [verHistorial, setVerHistorial] = useState(false);
  const url = `${API_URL}/clientes-generales/compareciente/${clienteId}`;

  const cargar = useCallback(async () => {
    try {
      const { data } = await axios.get(url, auth());
      setInfo(data);
      const c = data.compareciente;
      if (!c) setForm(VACIO);
      else if (c.origen === 'PERSONA') setForm({ ...VACIO, eleccion: c.personaId });
      else {
        const datos = Object.fromEntries(Object.keys(VACIO).filter((k) => k !== 'eleccion').map((k) => [k, c[k] || '']));
        setForm({ ...datos, eleccion: OTRA, fecha_nacimiento: String(c.fecha_nacimiento || '').slice(0, 10) });
      }
    } catch (e) {
      setInfo(null);
      setMensaje({ severidad: 'error', texto: e?.response?.data?.message || 'No se pudo cargar el solicitante' });
    }
  }, [url]);

  useEffect(() => { setInfo(null); setMensaje(null); setMotivo(MOTIVO_VACIO); }, [clienteId]);
  useEffect(() => { if (clienteId) cargar(); }, [clienteId, version, cargar]);

  if (!clienteId) return null;

  const existe = !!info?.compareciente;
  const puede = !!info && (existe ? info.puedeEditar : true);
  const set = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));
  const setMayus = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value.toUpperCase() }));

  const guardar = async () => {
    if (!form.eleccion) return setMensaje({ severidad: 'warning', texto: 'Elija quién solicita el instrumento.' });
    if (existe && !motivoCompleto(motivo)) return setMensaje({ severidad: 'warning', texto: 'Indique el motivo de la actualización.' });
    setGuardando(true);
    setMensaje(null);
    try {
      const { eleccion, ...datos } = form;
      const cuerpo = eleccion === OTRA ? { origen: 'OTRA', ...datos } : { origen: 'PERSONA', personaId: eleccion };
      await axios.put(url, { ...cuerpo, ...(existe ? motivo : {}) }, auth());
      setMotivo(MOTIVO_VACIO);
      await cargar();
      setMensaje({ severidad: 'success', texto: 'Solicitante guardado.' });
      onGuardado?.();
    } catch (e) {
      setMensaje({ severidad: 'error', texto: e?.response?.data?.message || 'No se pudo guardar' });
    } finally {
      setGuardando(false);
    }
    return undefined;
  };

  const campo = (name, label, extra = {}) => (
    <TextField size="small" label={label} value={form[name]} onChange={set(name)} disabled={!puede} sx={{ flex: '1 1 200px' }} {...extra} />
  );

  return (
    <Paper variant="outlined" sx={{ p: 2, my: 2, textAlign: 'left' }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>¿Quién solicita el instrumento?</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        La persona que viene a pedirlo, aunque no sea el cliente (por ejemplo, un gestor o empleado).
      </Typography>

      <TextField select size="small" label="Solicitante" value={info ? form.eleccion : ''} onChange={set('eleccion')} disabled={!puede} sx={{ minWidth: 340 }}>
        {(info?.personas || []).map((p) => <MenuItem key={p.id} value={p.id}>{p.etiqueta}</MenuItem>)}
        <MenuItem value={OTRA}>Otra persona (capturar sus datos)</MenuItem>
      </TextField>

      {form.eleccion === OTRA && (
        <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }}>
          {campo('nombres', 'Nombre(s)')}
          {campo('primer_apellido', 'Primer apellido')}
          {campo('segundo_apellido', 'Segundo apellido')}
          {campo('fecha_nacimiento', 'Fecha de nacimiento', { type: 'date', InputLabelProps: { shrink: true } })}
          {campo('curp', 'CURP (si cuenta con ella)', { onChange: setMayus('curp'), inputProps: { maxLength: 18 } })}
          {campo('rfc', 'RFC (si cuenta con él)', { onChange: setMayus('rfc'), inputProps: { maxLength: 13 } })}
          {campo('identificacion_nombre', 'Identificación', {
            select: true,
            onChange: (e) => setForm((f) => ({ ...f, identificacion_nombre: e.target.value, identificacion_autoridad: AUTORIDADES[e.target.value] || '', identificacion_numero: '' })),
            children: Object.keys(AUTORIDADES).map((n) => <MenuItem key={n} value={n}>{n}</MenuItem>),
          })}
          {campo('identificacion_autoridad', 'Autoridad que la emite')}
          {campo('identificacion_numero', 'Número de la identificación')}
        </Stack>
      )}

      {info?.pendientes?.length > 0 && (
        <Alert severity="warning" sx={{ mt: 1.5 }}>Falta: {info.pendientes.join(', ')}. La identificación se sube en este expediente, con "Agregar documentos".</Alert>
      )}
      {existe && puede && <MotivoCambio value={motivo} onChange={setMotivo} />}
      {existe && !puede && <Typography variant="body2" sx={{ mt: 1 }}>Solo el abogado asignado, sus asistentes o el administrador pueden modificarlo.</Typography>}
      {mensaje && <Alert severity={mensaje.severidad} sx={{ mt: 1.5 }}>{mensaje.texto}</Alert>}

      <Box sx={{ mt: 1.5, display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
        <Button variant="contained" onClick={guardar} disabled={!puede || guardando}>{guardando ? 'Guardando…' : 'Guardar solicitante'}</Button>
        {existe && info.puedeEditar && <Button onClick={() => setVerHistorial(true)}>Ver historial</Button>}
        {existe && <Typography variant="caption" color="text.secondary">{textoUltimoCambio(info.compareciente.ultima_actualizacion)}</Typography>}
      </Box>
      <HistorialExpediente
        persona={verHistorial ? { _id: info?.compareciente?._id, nombre_completo: 'Solicitante del instrumento', url: `${url}/historial` } : null}
        onClose={() => setVerHistorial(false)}
      />
    </Paper>
  );
}
