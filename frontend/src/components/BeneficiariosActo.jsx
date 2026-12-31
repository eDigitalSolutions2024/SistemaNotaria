// frontend/src/components/BeneficiariosActo.jsx
// Beneficiarios designados en el acto (art. 15 de las Reglas LFPIORPI). Primero
// se anotan; cuando se presentan se integra su expediente. Va fuera de los
// <form> de la página.
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Box, Button, Chip, Paper, Typography } from '@mui/material';
import Entrada from './ui/Entrada';
import API_URL from '../api';
import PersonaForm, { crearPersonaVacia, personaDesdeRegistro } from './PersonaForm';
import { MotivoCambio, MOTIVO_VACIO, motivoCompleto, textoUltimoCambio, HistorialExpediente } from './HistorialExpediente';
import { pedirTexto } from './ui/dialogos';
import Selector from './ui/Selector';
import Boton from './ui/Boton';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

const TIPOS = { HEREDERO: 'Heredero', LEGATARIO: 'Legatario', FIDEICOMISARIO: 'Fideicomisario', OTRO: 'Otro' };
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

export default function BeneficiariosActo({ clienteId, version = 0 }) {
  const [lista, setLista] = useState([]);
  const [puedeEditar, setPuedeEditar] = useState(false);
  const [nuevo, setNuevo] = useState({ nombre: '', tipo_beneficiario: '' });
  const [edicion, setEdicion] = useState(null); // { id, persona }
  const [motivo, setMotivo] = useState(MOTIVO_VACIO);
  const [historialDe, setHistorialDe] = useState(null);
  const [mensaje, setMensaje] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API_URL}/beneficiarios/cliente/${clienteId}`, auth());
      setLista(data.beneficiarios || []);
      setPuedeEditar(!!data.puedeEditar);
    } catch (e) {
      setLista([]);
      setMensaje({ severidad: 'error', texto: e?.response?.data?.message || 'No se pudieron cargar los beneficiarios' });
    }
  }, [clienteId]);

  useEffect(() => { setLista([]); setEdicion(null); setMensaje(null); setNuevo({ nombre: '', tipo_beneficiario: '' }); }, [clienteId]);
  useEffect(() => { if (clienteId) cargar(); }, [clienteId, version, cargar]);

  if (!clienteId) return null;

  const enviar = async (peticion, exito) => {
    setGuardando(true);
    setMensaje(null);
    try {
      await peticion();
      await cargar();
      setMensaje({ severidad: 'success', texto: exito });
      return true;
    } catch (e) {
      setMensaje({ severidad: 'error', texto: e?.response?.data?.message || 'No se pudo guardar' });
      return false;
    } finally {
      setGuardando(false);
    }
  };

  const agregar = async () => {
    if (!nuevo.nombre.trim() || !nuevo.tipo_beneficiario) {
      setMensaje({ severidad: 'warning', texto: 'Escriba el nombre y elija el tipo.' });
      return;
    }
    const ok = await enviar(() => axios.post(`${API_URL}/beneficiarios/cliente/${clienteId}`, nuevo, auth()), 'Beneficiario anotado.');
    if (ok) setNuevo({ nombre: '', tipo_beneficiario: '' });
  };

  const abrir = (b) => {
    setMensaje(null);
    setMotivo({ ...MOTIVO_VACIO, motivo_cambio: b.presentado ? '' : 'Completar expediente' });
    // si aún no se presentaba, el nombre anotado se deja para separar nombre y apellidos
    const persona = b.datos ? personaDesdeRegistro(b.datos) : { ...crearPersonaVacia(), nombres: b.nombre };
    setEdicion({ id: b._id, nombre: b.nombre, persona });
  };

  const guardarDatos = async () => {
    if (!motivoCompleto(motivo)) {
      setMensaje({ severidad: 'warning', texto: 'Indique el motivo de la actualización.' });
      return;
    }
    const ok = await enviar(
      () => axios.put(`${API_URL}/beneficiarios/${edicion.id}`, { datos: edicion.persona, ...motivo }, auth()),
      'Expediente del beneficiario guardado.',
    );
    if (ok) setEdicion(null);
  };

  const cambiarBaja = async (b) => {
    const texto = await pedirTexto(`Motivo para ${b.dado_de_baja ? 'reactivar' : 'dar de baja'} a "${b.nombre}":`);
    if (!texto || !texto.trim()) return;
    await enviar(
      () => axios.post(`${API_URL}/beneficiarios/${b._id}/baja`, { motivo: texto.trim(), reactivar: !!b.dado_de_baja }, auth()),
      'Cambio registrado.',
    );
  };

  return (
    <Paper variant="outlined" sx={{ p: 2, my: 2, textAlign: 'left' }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Beneficiarios</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Solo si en el acto se designan (herederos, legatarios, fideicomisarios…). Se anotan al celebrarlo; sus datos y documentos se piden cuando se presentan a ejercer sus derechos.
      </Typography>

      {lista.map((b) => (
        <Box key={b._id} sx={{ borderTop: '1px solid var(--t16)', py: 1, opacity: b.dado_de_baja ? 0.55 : 1 }}>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
            <Typography variant="body2"><b>{b.nombre}</b> · {TIPOS[b.tipo_beneficiario]}</Typography>
            <Chip
              size="small"
              color={b.dado_de_baja ? 'default' : b.presentado ? 'success' : 'warning'}
              label={b.dado_de_baja ? 'Dado de baja' : b.presentado ? 'Se presentó' : 'Pendiente de presentarse'}
            />
            {puedeEditar && !b.dado_de_baja && (
              <Button size="small" variant="outlined" onClick={() => abrir(b)}>{b.presentado ? 'Editar datos' : 'Se presentó'}</Button>
            )}
            {puedeEditar && <Button size="small" onClick={() => setHistorialDe({ _id: b._id, nombre_completo: b.nombre, url: `${API_URL}/beneficiarios/${b._id}/historial` })}>Ver historial</Button>}
            {puedeEditar && <Button size="small" color="error" onClick={() => cambiarBaja(b)}>{b.dado_de_baja ? 'Reactivar' : 'Dar de baja'}</Button>}
          </Box>
          {b.ultima_actualizacion?.fecha && <Typography variant="caption" color="text.secondary">{textoUltimoCambio(b.ultima_actualizacion)}</Typography>}
          {b.presentado && !b.dado_de_baja && (b.faltantes.length > 0 || b.documentos.some((d) => !d.ok)) && (
            <Typography variant="body2" sx={{ color: '#b45309' }}>
              <WarningAmberIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />Falta: {[...b.faltantes, ...b.documentos.filter((d) => !d.ok).map((d) => d.etiqueta)].join(', ')}
            </Typography>
          )}
        </Box>
      ))}

      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'flex-end', mt: 1.5 }}>
        <Entrada size="small" label="Nombre del beneficiario" value={nuevo.nombre} onChange={(e) => setNuevo((n) => ({ ...n, nombre: e.target.value }))} sx={{ flex: '1 1 260px' }} />
        <Selector label="Tipo" placeholder="Elija…" value={nuevo.tipo_beneficiario} onChange={(v) => setNuevo((x) => ({ ...x, tipo_beneficiario: v }))} sx={{ width: 200 }}
          opciones={Object.entries(TIPOS).map(([valor, texto]) => ({ valor, texto }))} />
        <Boton tipo="primario" grande onClick={agregar} disabled={guardando}>Anotar beneficiario</Boton>
      </Box>

      {mensaje && <Alert severity={mensaje.severidad} sx={{ mt: 1.5 }}>{mensaje.texto}</Alert>}

      {edicion && (
        <div className="registrar-generales-container benef-expediente">
          <h3>Datos de {edicion.nombre}</h3>
          <PersonaForm sinFideicomiso id={`benef-${edicion.id}`} persona={edicion.persona} onChange={(persona) => setEdicion((x) => ({ ...x, persona }))} />
          <MotivoCambio value={motivo} onChange={setMotivo} />
          <Box sx={{ display: 'flex', gap: 1.5 }}>
            <Button variant="contained" onClick={guardarDatos} disabled={guardando}>Guardar expediente</Button>
            <Button onClick={() => setEdicion(null)}>Cancelar</Button>
          </Box>
        </div>
      )}

      <HistorialExpediente persona={historialDe} onClose={() => setHistorialDe(null)} />
    </Paper>
  );
}
