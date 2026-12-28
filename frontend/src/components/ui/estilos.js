// components/ui/estilos.js — apariencia compartida de los controles.
export const AZUL = '#2563eb';
export const BORDE = '#e2e8f0';

export const campoSx = {
  // todos los campos de un renglón miden lo mismo que el botón grande
  '& .MuiOutlinedInput-root:not(.MuiInputBase-multiline)': { height: 38 },
  '& .MuiOutlinedInput-root': {
    borderRadius: '10px',
    background: '#fff',
    fontSize: 14,
    transition: 'box-shadow .15s',
    '& fieldset': { borderColor: BORDE, top: 0, '& legend': { display: 'none' } },
    '&:hover fieldset': { borderColor: '#94a3b8' },
    '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(37, 99, 235, .14)' },
    '&.Mui-focused fieldset': { borderColor: AZUL, borderWidth: '1.5px' },
  },
  // evita que los estilos globales de "input" dibujen un segundo borde
  '& .MuiOutlinedInput-input': { border: 'none', boxShadow: 'none', background: 'transparent', margin: 0 },
};
