// src/components/pld/ContextoExpediente.jsx
// Encabezado del expediente: advertencias del cliente, precio y forma de pago
// de la escritura, clasificación a mano y personas del expediente.
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Box, Button, Collapse, MenuItem, Paper, Typography } from '@mui/material';
import Entrada from '../ui/Entrada';
import AvisoRiesgoCliente from '../AvisoRiesgoCliente';
import { MotivoCambio, MOTIVO_VACIO, motivoCompleto } from '../HistorialExpediente';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const pesos = (n) => `$${Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const mensajeError = (e, otro) => e?.response?.data?.mensaje || otro;

export default function ContextoExpediente({ aviso, puedeEditar, onCambio }) {
  const [d, setD] = useState(null);
  const [panel, setPanel] = useState(''); // '' | 'clasificar' | 'personas'
  const [inciso, setInciso] = useState('');
  const [motivo, setMotivo] = useState('');
  const [cambio, setCambio] = useState(MOTIVO_VACIO);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    axios.get(`${API}/pld/avisos/${aviso._id}/contexto`)
      .then(({ data }) => {
        if (!vivo) return;
        setD(data);
        setInciso(data.clasificacion.actual);
        // sin clasificar: se abre de una vez para elegir
        if (!data.clasificacion.actual && data.clasificacion.editable) setPanel('clasificar');
      })
      .catch((e) => { if (vivo) setError(mensajeError(e, 'No se pudo consultar la información de la escritura.')); });
    return () => { vivo = false; };
  }, [aviso]);

  if (!d) return error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null;
  const { clasificacion: c, pago } = d;

  const enviar = async (peticion, otro) => {
    setOcupado(true);
    setError('');
    try {
      const { data } = await peticion();
      window.dispatchEvent(new Event('alertas-actualizadas'));
      setPanel('');
      setMotivo('');
      setCambio(MOTIVO_VACIO);
      onCambio(data);
    } catch (e) {
      setError(mensajeError(e, otro));
    }
    setOcupado(false);
  };

  const clasificar = () => enviar(() => axios.put(`${API}/pld/avisos/${aviso._id}/clasificacion`, { inciso, motivo }), 'No se pudo clasificar.');
  const traer = () => enviar(() => axios.post(`${API}/pld/avisos/${aviso._id}/personas`, { ...cambio }), 'No se pudieron traer las personas.');

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
      <AvisoRiesgoCliente clienteId={d.clienteId} nombre={d.nombre} />
      {pago.prohibido && <Alert severity="error" sx={{ mb: 1 }}><strong>Pago en efectivo prohibido.</strong> {pago.prohibido}</Alert>}

      <Typography variant="body2">
        <strong>Escritura:</strong> {d.tramite || '—'} · <strong>Cliente:</strong> {d.nombre || '—'}
      </Typography>
      <Typography variant="body2">
        <strong>Precio:</strong> {pago.precio ? pesos(pago.precio) : 'sin capturar'}
        {pago.valor ? <> · <strong>Valor considerado:</strong> {pesos(pago.valor)}</> : null}
        {' · '}<strong>Forma de pago:</strong> {pago.formas || 'sin capturar'}
      </Typography>
      {pago.faltan.length > 0 && (
        <Typography variant="body2" color="warning.main">Falta {pago.faltan.join(' y ')}. Se captura en la ventana Estatus de la escritura.</Typography>
      )}
      {c.manual && (
        <Typography variant="body2" color="text.secondary">Clasificado a mano por {c.manual.usuario}: {c.manual.motivo}</Typography>
      )}

      {!d.clienteId && <Alert severity="warning" sx={{ mt: 1 }}>La escritura no está ligada a un cliente registrado; no hay personas que traer.</Alert>}

      {puedeEditar && c.editable && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
          <Button size="small" variant="outlined" onClick={() => setPanel(panel === 'clasificar' ? '' : 'clasificar')}>
            {c.actual ? 'Cambiar clasificación' : 'Clasificar actividad'}
          </Button>
          {d.clienteId && <Button size="small" onClick={() => setPanel(panel === 'personas' ? '' : 'personas')}>Traer personas del expediente</Button>}
        </Box>
      )}

      <Collapse in={panel === 'clasificar'} unmountOnExit>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'flex-end', mt: 1.5 }}>
          <Entrada select size="small" label="Actividad" value={inciso} onChange={(e) => setInciso(e.target.value)} sx={{ minWidth: 280, flex: 1 }}>
            {c.opciones.map((o) => <MenuItem key={o.id} value={o.id}>{o.nombre}</MenuItem>)}
            {c.puedeNoAplica && <MenuItem value="NO_APLICA">No es actividad vulnerable (no aplica)</MenuItem>}
          </Entrada>
          <Entrada size="small" label="Motivo (obligatorio)" value={motivo} onChange={(e) => setMotivo(e.target.value)} sx={{ minWidth: 240, flex: 1 }} />
          <Button size="small" variant="contained" disabled={ocupado || !inciso || !motivo.trim()} onClick={clasificar}>Guardar clasificación</Button>
        </Box>
      </Collapse>

      <Collapse in={panel === 'personas'} unmountOnExit>
        <Box sx={{ mt: 1.5 }}>
          <MotivoCambio value={cambio} onChange={setCambio} />
          <Button size="small" variant="contained" disabled={ocupado || !motivoCompleto(cambio)} onClick={traer}>Agregar las que falten</Button>
        </Box>
      </Collapse>
      {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
    </Paper>
  );
}
