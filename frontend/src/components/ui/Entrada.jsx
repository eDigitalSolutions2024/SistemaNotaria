// components/ui/Entrada.jsx — campo para escribir (o elegir, con `select`) de todo el sistema.
// Recibe lo mismo que TextField de MUI, pero pone el nombre ARRIBA y mide igual que los
// demás controles, para que los renglones queden cuadrados.
import React, { useId } from 'react';
import { Box, TextField } from '@mui/material';
import { campoSx } from './estilos';
import './base.css';

const sx = { ...campoSx, '& .MuiOutlinedInput-root.Mui-error fieldset': { borderColor: '#d32f2f' } };

export default function Entrada({ label, required, sx: caja, className = '', id, inputProps, SelectProps, ...resto }) {
  const propio = useId();
  const clave = id || propio;
  return (
    <Box className={`ui-campo ${className}`} sx={caja}>
      {label && <label className="ui-campo-nombre" id={`${clave}-nombre`} htmlFor={clave}>{label}{required ? ' *' : ''}</label>}
      <TextField
        size="small" fullWidth id={clave} required={required} sx={sx}
        inputProps={{ 'aria-label': typeof label === 'string' ? label : undefined, ...inputProps }}
        SelectProps={resto.select ? { displayEmpty: false, SelectDisplayProps: { 'aria-labelledby': `${clave}-nombre` }, ...SelectProps } : SelectProps}
        {...resto}
      />
    </Box>
  );
}
