// components/ui/Calendario.jsx — campo de fecha con calendario en español.
// El valor es 'AAAA-MM-DD' (igual que <input type="date">); '' = sin fecha.
import React, { useState } from 'react';
import { Box, Button, IconButton, InputAdornment, Popover, TextField } from '@mui/material';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import { AZUL, campoSx } from './estilos';
import Campo from './Campo';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DIAS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
const dos = (n) => String(n).padStart(2, '0');
const aISO = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const deISO = (s) => (s ? new Date(`${s}T00:00:00`) : null);

export default function Calendario({ value, onChange, label, min, max, sx, escribir = false, required = false, disabled = false, nombre }) {
  // escribir: además del calendario, se puede teclear dd/mm/aaaa (formularios)
  const [texto, setTexto] = useState(null);
  const [vista, setVista] = useState('dias'); // 'anios' y 'meses' para saltar a fechas lejanas
  const [ancla, setAncla] = useState(null);
  const [mes, setMes] = useState(new Date());
  const elegida = deISO(value);
  const hoy = aISO(new Date());

  const abrir = (e) => {
    const base = elegida || new Date();
    setMes(new Date(base.getFullYear(), base.getMonth(), 1));
    setVista('dias');
    setTexto(null);
    setAncla(e.currentTarget.closest('.MuiInputBase-root') || e.currentTarget);
  };
  const elegir = (iso) => { onChange(iso); setAncla(null); };
  const teclear = (v) => {
    const d = v.replace(/\D/g, '').slice(0, 8);
    setTexto([d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/'));
    if (!d) return onChange('');
    if (d.length < 8) return undefined;
    const iso = `${d.slice(4)}-${d.slice(2, 4)}-${d.slice(0, 2)}`;
    const f = deISO(iso);
    const valida = !Number.isNaN(f.getTime()) && aISO(f) === iso && !(min && iso < min) && !(max && iso > max);
    return onChange(valida ? iso : '');
  };
  const ultimoAnio = max ? Number(max.slice(0, 4)) : new Date().getFullYear() + 10;
  const primerAnio = min ? Number(min.slice(0, 4)) : 1900;
  const mover = (n) => setMes(new Date(mes.getFullYear(), mes.getMonth() + n, 1));

  const huecos = (new Date(mes.getFullYear(), mes.getMonth(), 1).getDay() + 6) % 7; // semana inicia lunes
  const dias = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();

  return (
    <>
      <Campo nombre={label} sx={{ width: 170, ...sx }}>
      <TextField
        size="small" fullWidth placeholder="dd/mm/aaaa" disabled={disabled}
        value={texto ?? (elegida ? `${dos(elegida.getDate())}/${dos(elegida.getMonth() + 1)}/${elegida.getFullYear()}` : '')}
        onClick={escribir ? undefined : abrir}
        onChange={escribir ? (e) => teclear(e.target.value) : undefined}
        onBlur={() => setTexto(null)}
        onKeyDown={escribir ? undefined : (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrir(e); } }}
        sx={{ ...campoSx, ...(escribir ? {} : { '& input': { cursor: 'pointer', caretColor: 'transparent', userSelect: 'none' } }) }}
        slotProps={{
          htmlInput: { required, inputMode: 'numeric', 'aria-label': nombre || label },
          input: {
            readOnly: !escribir,
            startAdornment: (
              <InputAdornment position="start">
                {escribir ? (
                  <IconButton size="small" aria-label="Abrir calendario" disabled={disabled} onClick={abrir} sx={{ width: 'auto', p: 0.25 }}>
                    <CalendarMonthIcon sx={{ fontSize: 18, color: 'var(--t10)' }} />
                  </IconButton>
                ) : <CalendarMonthIcon sx={{ fontSize: 18, color: 'var(--t13)' }} />}
              </InputAdornment>
            ),
            endAdornment: value && !disabled ? (
              <InputAdornment position="end">
                <IconButton size="small" aria-label="Quitar fecha" onClick={(e) => { e.stopPropagation(); setTexto(null); onChange(''); }} sx={{ width: 'auto' }}><CloseIcon sx={{ fontSize: 16 }} /></IconButton>
              </InputAdornment>
            ) : null,
          },
        }}
      />
      </Campo>
      <Popover
        open={!!ancla} anchorEl={ancla} onClose={() => setAncla(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { sx: { mt: 0.5, p: 1.5, width: 280, borderRadius: '12px', boxShadow: '0 12px 32px var(--t66)' } } }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
          <IconButton size="small" aria-label="Mes anterior" onClick={() => mover(-1)}><ChevronLeftIcon fontSize="small" /></IconButton>
          <Button size="small" title="Elegir año y mes" onClick={() => setVista(vista === 'dias' ? 'anios' : 'dias')} sx={{ fontWeight: 700, fontSize: 14, color: 'var(--t11)', textTransform: 'none' }}>
            {MESES[mes.getMonth()]} {mes.getFullYear()} <ArrowDropDownIcon fontSize="inherit" />
          </Button>
          <IconButton size="small" aria-label="Mes siguiente" onClick={() => mover(1)}><ChevronRightIcon fontSize="small" /></IconButton>
        </Box>
        {vista !== 'dias' && (
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px', maxHeight: 232, overflowY: 'auto', alignContent: 'start' }}>
            {(vista === 'anios' ? Array.from({ length: ultimoAnio - primerAnio + 1 }, (_, i) => ultimoAnio - i) : MESES).map((x, i) => (
              <Button
                key={x} size="small" sx={{ textTransform: 'none' }}
                variant={(vista === 'anios' ? x === mes.getFullYear() : i === mes.getMonth()) ? 'contained' : 'text'}
                onClick={() => {
                  if (vista === 'anios') { setMes(new Date(x, mes.getMonth(), 1)); setVista('meses'); } else { setMes(new Date(mes.getFullYear(), i, 1)); setVista('dias'); }
                }}
              >
                {x}
              </Button>
            ))}
          </Box>
        )}
        <Box sx={{ display: vista === 'dias' ? 'grid' : 'none', gridTemplateColumns: 'repeat(7, 1fr)', gap: '2px', textAlign: 'center' }}>
          {DIAS.map((d) => <Box key={d} sx={{ fontSize: 11, fontWeight: 700, color: 'var(--t13)', py: 0.5 }}>{d}</Box>)}
          {Array.from({ length: huecos }, (_, i) => <span key={`h${i}`} />)}
          {Array.from({ length: dias }, (_, i) => {
            const iso = aISO(new Date(mes.getFullYear(), mes.getMonth(), i + 1));
            const activa = iso === value;
            const fuera = (min && iso < min) || (max && iso > max);
            return (
              <Box
                key={iso} component="button" type="button" disabled={fuera} onClick={() => elegir(iso)}
                sx={{
                  border: iso === hoy && !activa ? `1px solid ${AZUL}` : '1px solid transparent', borderRadius: '8px', p: 0, height: 32,
                  cursor: fuera ? 'default' : 'pointer', font: 'inherit', fontSize: 13,
                  background: activa ? AZUL : 'transparent', color: activa ? 'var(--t3)' : fuera ? 'var(--t70)' : 'var(--t6)',
                  '&:hover': { background: activa ? AZUL : fuera ? 'transparent' : 'var(--t9)' },
                }}
              >
                {i + 1}
              </Box>
            );
          })}
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
          <Button size="small" onClick={() => elegir('')}>Borrar</Button>
          <Button size="small" onClick={() => elegir(hoy)} disabled={(min && hoy < min) || (max && hoy > max)}>Hoy</Button>
        </Box>
      </Popover>
    </>
  );
}
