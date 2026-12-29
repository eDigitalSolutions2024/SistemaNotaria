// components/ui/CalendarioMensual.jsx — mes completo con los eventos de cada día.
// eventos: [{ id, fecha (Date), texto, tono: 'azul' | 'rojo' | 'gris' }]
import React, { useState } from 'react';
import { Box, IconButton } from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { AZUL, BORDE } from './estilos';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const TONOS = { azul: ['var(--t45)', 'var(--t2)'], rojo: ['#fee2e2', '#b91c1c'], gris: ['var(--t48)', 'var(--t10)'] };
const dos = (n) => String(n).padStart(2, '0');
export const diaISO = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

export default function CalendarioMensual({ eventos = [], elegido, onElegir }) {
  const [mes, setMes] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const hoy = diaISO(new Date());
  const porDia = new Map();
  for (const e of eventos) porDia.set(diaISO(e.fecha), [...(porDia.get(diaISO(e.fecha)) || []), e]);
  const huecos = (mes.getDay() + 6) % 7;
  const dias = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const semanas = Math.ceil((huecos + dias) / 7);
  const mover = (n) => setMes(new Date(mes.getFullYear(), mes.getMonth() + n, 1));

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
        <IconButton size="small" aria-label="Mes anterior" onClick={() => mover(-1)}><ChevronLeftIcon /></IconButton>
        <Box sx={{ fontWeight: 700, color: 'var(--t11)' }}>{MESES[mes.getMonth()]} {mes.getFullYear()}</Box>
        <IconButton size="small" aria-label="Mes siguiente" onClick={() => mover(1)}><ChevronRightIcon /></IconButton>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gridTemplateRows: `auto repeat(${semanas}, minmax(0, 1fr))`, gap: '4px', flex: 1, minHeight: 0 }}>
        {DIAS.map((d) => <Box key={d} sx={{ fontSize: 11, fontWeight: 700, color: 'var(--t13)', textAlign: 'center' }}>{d}</Box>)}
        {Array.from({ length: huecos }, (_, i) => <span key={`h${i}`} />)}
        {Array.from({ length: dias }, (_, i) => {
          const iso = diaISO(new Date(mes.getFullYear(), mes.getMonth(), i + 1));
          const suyos = porDia.get(iso) || [];
          const activo = iso === elegido;
          return (
            <Box
              key={iso} component="div" role="button" tabIndex={0} onClick={() => onElegir(iso)} onKeyDown={(e) => e.key === 'Enter' && onElegir(iso)}
              sx={{
                border: `1.5px solid ${activo ? AZUL : BORDE}`, background: activo ? 'var(--t9)' : iso < hoy ? 'var(--t5)' : 'var(--t3)', borderRadius: '10px',
                p: '4px 6px', cursor: 'pointer', overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: '2px', transition: 'border-color .15s',
                '&:hover': { borderColor: AZUL },
              }}
            >
              <Box sx={{ fontSize: 12, fontWeight: 700, color: iso === hoy ? AZUL : 'var(--t12)' }}>{i + 1}{iso === hoy ? ' · hoy' : ''}</Box>
              {suyos.slice(0, 2).map((e) => (
                <Box key={e.id} title={e.texto} sx={{ fontSize: 11, fontWeight: 600, borderRadius: '6px', px: 0.75, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', background: TONOS[e.tono || 'azul'][0], color: TONOS[e.tono || 'azul'][1] }}>{e.texto}</Box>
              ))}
              {suyos.length > 2 && <Box sx={{ fontSize: 11, color: 'var(--t10)' }}>+{suyos.length - 2} más</Box>}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
