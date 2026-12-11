// frontend/src/components/HistorialExpediente.jsx
// Motivo obligatorio al actualizar un expediente y consulta de su historial.
// La lista de motivos debe coincidir con Backend/utils/historialExpediente.js.
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, MenuItem, Stack, Typography, Box } from '@mui/material';
import API_URL from '../api';

export const MOTIVOS = [
  'Corrección de captura',
  'Completar expediente',
  'Actualización de domicilio',
  'Nueva identificación',
  'Cambio de estado civil',
  'Actualización de contacto',
  'Revisión anual',
  'Otro',
];

export const MOTIVO_VACIO = { motivo_cambio: '', detalle_cambio: '' };
export const motivoCompleto = (m) => !!m.motivo_cambio && (m.motivo_cambio !== 'Otro' || !!m.detalle_cambio.trim());

const fecha = (v) => new Date(v).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

export const textoUltimoCambio = (u) =>
  (u?.fecha ? `Últ. cambio: ${fecha(u.fecha)} · ${u.usuario || '—'} · Motivo: ${u.motivo}` : 'Sin actualizaciones desde el alta');

export function MotivoCambio({ value, onChange }) {
  const otro = value.motivo_cambio === 'Otro';
  return (
    <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap sx={{ my: 1.5 }}>
      <TextField
        select size="small" label="Motivo de la actualización *" value={value.motivo_cambio} sx={{ minWidth: 280 }}
        onChange={(e) => onChange({ ...value, motivo_cambio: e.target.value })}
      >
        {MOTIVOS.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
      </TextField>
      <TextField
        size="small" label={otro ? 'Detalle *' : 'Detalle (opcional)'} value={value.detalle_cambio} sx={{ flex: '1 1 280px' }}
        inputProps={{ maxLength: 500 }} onChange={(e) => onChange({ ...value, detalle_cambio: e.target.value })}
      />
    </Stack>
  );
}

export function HistorialExpediente({ persona, onClose }) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState('');
  const id = persona?._id;
  const url = persona?.url;

  useEffect(() => {
    if (!id) return undefined;
    let vivo = true;
    setLista(null);
    setError('');
    axios.get(url || `${API_URL}/clientes-generales/${id}/historial`)
      .then((r) => { if (vivo) setLista(r.data || []); })
      .catch((e) => { if (vivo) setError(e?.response?.data?.message || 'No se pudo cargar el historial'); });
    return () => { vivo = false; };
  }, [id, url]);

  return (
    <Dialog open={!!persona} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Historial del expediente · {persona?.nombre_completo}</DialogTitle>
      <DialogContent dividers>
        {error && <Typography color="error">{error}</Typography>}
        {!error && !lista && <Typography>Cargando…</Typography>}
        {lista && !lista.length && <Typography>Sin movimientos registrados (expediente anterior a este historial).</Typography>}
        {(lista || []).map((h) => (
          <Box key={h._id} sx={{ border: '1px solid #e5e7eb', borderRadius: 1, p: 1.5, mb: 1.5 }}>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>{h.motivo}{h.detalle ? ` — ${h.detalle}` : ''}</Typography>
            <Typography variant="caption" color="text.secondary">{fecha(h.createdAt)} · {h.usuarioNombre || '—'}</Typography>
            {(h.cambios || []).map((c) => (
              <Typography key={c.campo} variant="body2">
                {c.etiqueta}: <span style={{ color: '#b91c1c' }}>{c.antes || '(vacío)'}</span> → <span style={{ color: '#15803d' }}>{c.despues || '(vacío)'}</span>
              </Typography>
            ))}
          </Box>
        ))}
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Cerrar</Button></DialogActions>
    </Dialog>
  );
}
