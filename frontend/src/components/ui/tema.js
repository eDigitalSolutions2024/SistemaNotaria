// components/ui/tema.js — apariencia común de TODAS las ventanas emergentes (Dialog).
import Grow from '@mui/material/Grow';

export const ventanas = {
  // los globos de MUI con el mismo aspecto que Globos.jsx
  MuiTooltip: {
    defaultProps: { arrow: true },
    styleOverrides: {
      tooltip: { backgroundColor: 'var(--t96)', borderRadius: 10, padding: '8px 12px', fontSize: '.8rem', fontWeight: 500, lineHeight: 1.4, boxShadow: '0 10px 28px var(--t97)' },
      arrow: { color: 'var(--t96)' },
    },
  },
  MuiDialog: {
    defaultProps: { slots: { transition: Grow }, transitionDuration: { enter: 260, exit: 200 } },
    styleOverrides: {
      paper: { borderRadius: 16, boxShadow: '0 24px 60px var(--t98)' },
      paperFullScreen: { borderRadius: 0 },
      root: {
        '& .MuiBackdrop-root': { backgroundColor: 'var(--t99)' },
      },
    },
  },
  MuiDialogTitle: { styleOverrides: { root: { fontSize: '1.08rem', fontWeight: 700, color: 'var(--t96)' } } },
  MuiDialogActions: { styleOverrides: { root: { padding: '12px 20px 16px', gap: 4 } } },
};
