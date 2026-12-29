// components/ui/Buscador.jsx — barra de búsqueda con lupa y botón para limpiar.
import React from 'react';
import { IconButton, InputAdornment, TextField } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import CloseIcon from '@mui/icons-material/Close';
import { campoSx } from './estilos';
import Campo from './Campo';

export default function Buscador({ value, onChange, label, placeholder = 'Buscar…', sx, principal, ...resto }) {
  return (
    <Campo nombre={label} sx={sx} className={principal ? 'ui-buscar' : ''}>
    <TextField
      size="small" fullWidth placeholder={placeholder} value={value}
      inputProps={{ 'aria-label': label || placeholder, 'data-sin-mayusculas': true }}
      onChange={(e) => onChange(e.target.value)}
      sx={campoSx}
      slotProps={{
        input: {
          startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 19, color: 'var(--t13)' }} /></InputAdornment>,
          endAdornment: value ? (
            <InputAdornment position="end">
              <IconButton size="small" aria-label="Limpiar búsqueda" onClick={() => onChange('')}><CloseIcon sx={{ fontSize: 16 }} /></IconButton>
            </InputAdornment>
          ) : null,
        },
      }}
      {...resto}
    />
    </Campo>
  );
}
