// src/components/pld/tabs/DatosGeneralesTab.jsx
//
// Edición de comparecientes con guardado parcial real (PUT
// /avisos/:id/comparecientes, único endpoint de escritura además de
// generar-xml). Layout responsive, grupos visuales claros (un Paper por
// compareciente), indicadores de campo obligatorio y validación en tiempo
// real ya viven en ComparecienteEditor.
import React, { useState } from 'react';
import { MotivoCambio, MOTIVO_VACIO, motivoCompleto } from '../../HistorialExpediente';
import { Box, Typography, Button, Stack, Alert, Chip } from '@mui/material';
import ComparecienteEditor, { COMPARECIENTE_VACIO } from '../ComparecienteEditor';
import { guardarComparecientes, traerBeneficiarios } from '../pldApi';

export default function DatosGeneralesTab({ aviso, comparecientes, setComparecientes, rolesDisponibles, catalogoPais, disabled, onGuardado }) {
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState(null); // { severidad, texto }
  const [motivo, setMotivo] = useState(MOTIVO_VACIO);

  function actualizarCompareciente(idx, cambios) {
    setComparecientes((prev) => prev.map((c, i) => (i === idx ? { ...c, ...cambios } : c)));
    setMensaje(null);
  }
  function quitarCompareciente(idx) {
    setComparecientes((prev) => prev.filter((_, i) => i !== idx));
    setMensaje(null);
  }
  function agregarCompareciente() {
    setComparecientes((prev) => [...prev, { ...COMPARECIENTE_VACIO }]);
    setMensaje(null);
  }

  async function handleGuardar() {
    if (!motivoCompleto(motivo)) {
      setMensaje({ severidad: 'warning', texto: 'Indica el motivo de la actualización antes de guardar.' });
      return;
    }
    setGuardando(true);
    setMensaje(null);
    try {
      const { aviso: avisoActualizado } = await guardarComparecientes(aviso._id, comparecientes, motivo);
      onGuardado(avisoActualizado);
      setMotivo(MOTIVO_VACIO);
      setMensaje({ severidad: 'success', texto: 'Comparecientes guardados.' });
    } catch (err) {
      setMensaje({ severidad: 'error', texto: err?.response?.data?.mensaje || err.message });
    } finally {
      setGuardando(false);
    }
  }

  async function handleBeneficiarios() {
    if (!motivoCompleto(motivo)) {
      setMensaje({ severidad: 'warning', texto: 'Indica el motivo de la actualización antes de traer los datos del expediente.' });
      return;
    }
    setGuardando(true);
    setMensaje(null);
    try {
      const { aviso: avisoActualizado } = await traerBeneficiarios(aviso._id, motivo);
      onGuardado(avisoActualizado);
      setMotivo(MOTIVO_VACIO);
      setMensaje({ severidad: 'success', texto: 'Solicitante y beneficiarios actualizados desde el expediente.' });
    } catch (err) {
      setMensaje({ severidad: 'error', texto: err?.response?.data?.mensaje || err.message });
    } finally {
      setGuardando(false);
    }
  }

  const beneficiarios = aviso.beneficiariosControladores || [];

  const rolesFaltantes = rolesDisponibles.filter(
    (r) => !comparecientes.some((c) => c.rol === r.value)
  );

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" spacing={1} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="subtitle1">Comparecientes ({comparecientes.length})</Typography>
          {rolesDisponibles.length > 0 && (
            <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
              {rolesDisponibles.map((r) => (
                <Chip
                  key={r.value}
                  size="small"
                  label={r.label}
                  color={rolesFaltantes.includes(r) ? 'warning' : 'success'}
                  variant={rolesFaltantes.includes(r) ? 'outlined' : 'filled'}
                />
              ))}
            </Stack>
          )}
        </Box>
        <Button variant="contained" onClick={handleGuardar} disabled={disabled || guardando}>
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </Button>
      </Stack>

      {!disabled && <MotivoCambio value={motivo} onChange={setMotivo} />}

      {mensaje && (
        <Alert severity={mensaje.severidad} sx={{ mb: 2 }} onClose={() => setMensaje(null)}>
          {mensaje.texto}
        </Alert>
      )}

      {comparecientes.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Sin comparecientes registrados. Agrega al menos uno para cada rol requerido por esta actividad.
        </Typography>
      )}

      {comparecientes.map((c, idx) => (
        <ComparecienteEditor
          key={idx}
          index={idx}
          compareciente={c}
          rolesDisponibles={rolesDisponibles}
          catalogoPais={catalogoPais}
          disabled={disabled}
          onChange={actualizarCompareciente}
          onQuitar={quitarCompareciente}
        />
      ))}

      <Button variant="outlined" disabled={disabled} onClick={agregarCompareciente}>
        + Agregar compareciente
      </Button>

      <Box sx={{ mt: 3, pt: 2, borderTop: '1px solid', borderColor: 'divider' }}>
        <Typography variant="subtitle1">Quien solicita el instrumento</Typography>
        <Typography variant="body2" sx={{ mb: 2 }}>
          {aviso.solicitante?.nombreCompleto
            ? [aviso.solicitante.nombreCompleto, aviso.solicitante.fechaNacimiento, aviso.solicitante.identificacionNombre, aviso.solicitante.identificacionNumero].filter(Boolean).join(' · ')
            : 'Sin indicar'}
        </Typography>
        <Typography variant="subtitle1">Beneficiario Controlador ({beneficiarios.length})</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          Se captura en "Datos generales" del cliente. Guarde primero los cambios de comparecientes.
        </Typography>
        {beneficiarios.map((b) => (
          <Typography key={b._id} variant="body2">
            • {[b.nombre, b.apellidoPaterno, b.apellidoMaterno].filter(Boolean).join(' ')}
            {b.fechaNacimiento ? ` · nac. ${b.fechaNacimiento}` : ''}{b.rfc ? ` · RFC ${b.rfc}` : ''}
            {b.porcentajeParticipacion != null ? ` · ${b.porcentajeParticipacion} %` : ''}
          </Typography>
        ))}
        <Button variant="outlined" sx={{ mt: 1 }} disabled={disabled || guardando} onClick={handleBeneficiarios}>
          Traer del expediente
        </Button>
      </Box>
    </Box>
  );
}
