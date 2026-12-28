// frontend/src/components/SolicitanteInstrumento.jsx
// "¿Quién solicita el instrumento?" (art. 13 de las Reglas LFPIORPI). Parte del
// "Complemento del abogado". Va fuera de cualquier <form>: tiene su propio botón
// de guardar.
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Box, Button, Paper, Typography } from '@mui/material';
import API_URL from '../api';
import Selector from './ui/Selector';
import CampoTexto from './ui/CampoTexto';
import Calendario from './ui/Calendario';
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
const MAX_MB = 30;
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.tif,.tiff,application/pdf,image/*';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

export default function SolicitanteInstrumento({ clienteId, version = 0, onGuardado }) {
  const [info, setInfo] = useState(null);
  const [form, setForm] = useState(VACIO);
  const [motivo, setMotivo] = useState(MOTIVO_VACIO);
  const [mensaje, setMensaje] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [verHistorial, setVerHistorial] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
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

  // La copia de la identificación del solicitante se sube aquí mismo: va al expediente
  // del cliente con categoría "Identificación" y ligada a este solicitante (documentosId),
  // que es justo lo que el sistema revisa para dar el paso por completo.
  const faltaCopiaId = existe && !!info?.datos?.documentosId && (info.pendientes || []).includes('Copia de su identificación');

  const subirIdentificacion = async (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    if (archivo.size > MAX_MB * 1048576) return setMensaje({ severidad: 'error', texto: `"${archivo.name}" excede ${MAX_MB} MB.` });
    setSubiendo(true);
    setMensaje(null);
    try {
      const fd = new FormData();
      fd.append('archivos', archivo);
      fd.append('categorias', JSON.stringify(['Identificación']));
      fd.append('tramites', JSON.stringify(['']));
      fd.append('personas', JSON.stringify([info.datos.documentosId]));
      fd.append('nota', 'Identificación del solicitante');
      await axios.post(`${API_URL}/expediente-digital/cliente/${clienteId}`, fd, auth());
      await cargar();
      setMensaje({ severidad: 'success', texto: 'Identificación subida y ligada al solicitante.' });
      onGuardado?.();
    } catch (err) {
      setMensaje({ severidad: 'error', texto: err?.response?.data?.msg || err?.response?.data?.message || 'No se pudo subir el archivo' });
    } finally {
      setSubiendo(false);
    }
    return undefined;
  };

  const campo = (name, label, { maxLength, mayus } = {}) => (
    <CampoTexto
      label={label} value={form[name]} disabled={!puede} inputProps={{ 'aria-label': label, maxLength }}
      onChange={(v) => setForm((f) => ({ ...f, [name]: mayus ? v.toUpperCase() : v }))}
    />
  );

  return (
    <Paper variant="outlined" sx={{ p: 2, my: 2, textAlign: 'left' }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>¿Quién solicita el instrumento?</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        La persona que viene a pedirlo, aunque no sea el cliente (por ejemplo, un gestor o empleado).
      </Typography>

      <Selector
        label="Solicitante" placeholder="Elija…" value={info ? form.eleccion : ''} disabled={!puede} sx={{ width: 380, maxWidth: '100%' }}
        onChange={(v) => setForm((f) => ({ ...f, eleccion: v }))}
        opciones={[...(info?.personas || []).map((p) => ({ valor: p.id, texto: p.etiqueta })), { valor: OTRA, texto: 'Otra persona (capturar sus datos)' }]}
      />

      {form.eleccion === OTRA && (
        <div className="ui-rejilla">
          {campo('nombres', 'Nombre(s)')}
          {campo('primer_apellido', 'Primer apellido')}
          {campo('segundo_apellido', 'Segundo apellido')}
          <Calendario label="Fecha de nacimiento" escribir value={form.fecha_nacimiento} disabled={!puede} sx={{ width: 'auto' }}
            onChange={(v) => setForm((f) => ({ ...f, fecha_nacimiento: v }))} />
          {campo('curp', 'CURP (si cuenta con ella)', { maxLength: 18, mayus: true })}
          {campo('rfc', 'RFC (si cuenta con él)', { maxLength: 13, mayus: true })}
          <Selector
            label="Identificación" value={form.identificacion_nombre} disabled={!puede} sx={{ width: 'auto' }}
            opciones={Object.keys(AUTORIDADES).map((n) => ({ valor: n, texto: n }))}
            onChange={(v) => setForm((f) => ({ ...f, identificacion_nombre: v, identificacion_autoridad: AUTORIDADES[v] || '', identificacion_numero: '' }))}
          />
          {campo('identificacion_autoridad', 'Autoridad que la emite')}
          {campo('identificacion_numero', 'Número de la identificación')}
        </div>
      )}

      {info?.pendientes?.length > 0 && (
        <Alert severity="warning" sx={{ mt: 1.5 }}>
          Falta: {info.pendientes.join(', ')}.{!faltaCopiaId && ' La identificación se sube en este expediente, con "Agregar documentos".'}
        </Alert>
      )}

      {faltaCopiaId && (
        <Box sx={{ mt: 1.5, display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button component="label" variant="outlined" disabled={subiendo}>
            {subiendo ? 'Subiendo…' : 'Subir copia de la identificación'}
            <input type="file" hidden accept={ACCEPT} onChange={subirIdentificacion} />
          </Button>
          <Typography variant="caption" color="text.secondary">
            PDF o imagen, máx. {MAX_MB} MB. Se liga automáticamente a este solicitante.
          </Typography>
        </Box>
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
