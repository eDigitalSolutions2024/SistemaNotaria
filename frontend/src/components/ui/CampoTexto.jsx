// components/ui/CampoTexto.jsx — texto de un renglón o, con `renglones`, de varios.
import React from 'react';
import { TextField } from '@mui/material';
import Campo from './Campo';
import { campoSx } from './estilos';

export default function CampoTexto({ label, value, onChange, renglones, sx, ...resto }) {
  return (
    <Campo nombre={label} sx={sx}>
      <TextField
        size="small" fullWidth value={value} onChange={(e) => onChange(e.target.value)}
        multiline={!!renglones} rows={renglones}
        inputProps={{ 'aria-label': label }} sx={campoSx} {...resto}
      />
    </Campo>
  );
}
