// components/ui/SelectorMultiple.jsx — varias opciones con casillas y buscador; lo
// elegido se resume en un solo renglón (primera etiqueta y "+N") para no cambiar el
// tamaño. onToggle(valor) avisa de la opción que se marcó o quitó.
import React from 'react';
import { Box, Chip } from '@mui/material';
import Desplegable from './Desplegable';

const etiqueta = { background: 'var(--t9)', color: 'var(--t2)', fontWeight: 600, fontSize: 12 };

export default function SelectorMultiple({ values, onToggle, opciones, textoVacio = 'Ninguno', cargando = false, label, sx, acciones }) {
  const elegidas = opciones.filter((o) => values.includes(o.valor));
  const adorno = elegidas.length ? (
    <Box title={elegidas.map((o) => o.texto).join(', ')} sx={{ display: 'flex', gap: 0.5, minWidth: 0, overflow: 'hidden' }}>
      {elegidas.length === opciones.length && opciones.length > 1
        ? <Chip size="small" label={`Todos (${opciones.length})`} sx={etiqueta} />
        : <Chip size="small" label={elegidas[0].texto} sx={{ ...etiqueta, minWidth: 0 }} />}
      {elegidas.length > 1 && elegidas.length < opciones.length && <Chip size="small" label={`+${elegidas.length - 1}`} sx={etiqueta} />}
    </Box>
  ) : <Box sx={{ color: 'var(--t13)', whiteSpace: 'nowrap', fontSize: 14 }}>{textoVacio}</Box>;

  return (
    <Desplegable
      multiple label={label} opciones={opciones} adorno={adorno} deshabilitado={cargando}
      sx={{ minWidth: 260, width: '100%', ...sx }}
      marcada={(v) => values.includes(v)} onElegir={onToggle}
      pie={acciones ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <span style={{ marginRight: 'auto' }}>{elegidas.length} de {opciones.length}</span>
          {acciones}
        </Box>
      ) : `${elegidas.length} de ${opciones.length} seleccionados`}
    />
  );
}
