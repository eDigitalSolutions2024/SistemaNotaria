// components/ui/estilos.js — apariencia compartida de los controles.
export const AZUL = 'var(--t8)';
export const BORDE = 'var(--t7)';

export const campoSx = {
  // todos los campos de un renglón miden lo mismo que el botón grande
  '& .MuiOutlinedInput-root:not(.MuiInputBase-multiline)': { height: 38 },
  '& .MuiOutlinedInput-root': {
    borderRadius: '10px',
    background: 'var(--t3)',
    fontSize: 14,
    transition: 'box-shadow .15s',
    '& fieldset': { borderColor: BORDE, top: 0, '& legend': { display: 'none' } },
    '&:hover fieldset': { borderColor: 'var(--t63)' },
    '&.Mui-focused': { boxShadow: '0 0 0 3px var(--t87)' },
    '&.Mui-focused fieldset': { borderColor: AZUL, borderWidth: '1.5px' },
  },
  // evita que los estilos globales de "input" dibujen un segundo borde
  '& .MuiOutlinedInput-input': { border: 'none', boxShadow: 'none', background: 'transparent', margin: 0 },
};
