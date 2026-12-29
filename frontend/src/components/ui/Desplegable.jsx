// components/ui/Desplegable.jsx — base de Selector y SelectorMultiple: un campo que
// abre una lista con buscador (ignora acentos; se maneja con flechas, Enter y Esc).
import React, { useRef, useState } from 'react';
import { Autocomplete, Box, InputAdornment, Popover, TextField } from '@mui/material';
import { createFilterOptions } from '@mui/material/Autocomplete';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import SearchIcon from '@mui/icons-material/Search';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
import { AZUL, BORDE, campoSx } from './estilos';
import Campo from './Campo';

const filtrar = createFilterOptions({ ignoreAccents: true, stringify: (o) => o.texto });
const EnLinea = ({ children }) => <div>{typeof children === 'function' ? children({ TransitionProps: {} }) : children}</div>;
const Plano = (props) => <div {...props} />;

export default function Desplegable({
  opciones, marcada, onElegir, multiple = false, label, texto = '', adorno, sinBusqueda, deshabilitado = false, sx, pie,
  bloqueado = false, permitirOtro = false, placeholder, nombre, onLimpiar, maximo, mayusculas = false, validar,
}) {
  const [ancla, setAncla] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [abierto, setAbierto] = useState(false);
  const buscador = useRef(null);
  // dos formas del mismo selector: pocas opciones = lista directa; muchas = con buscador.
  // Si admite otro valor, la lista directa ofrece escribirlo.
  const [escribiendo, setEscribiendo] = useState(false);
  const simple = !escribiendo && (sinBusqueda ?? (!multiple && opciones.length <= 8));
  const escribir = () => { setEscribiendo(true); setTimeout(() => buscador.current?.focus(), 0); };
  // al cerrar se conserva el ancla: si no, la lista se encoge mientras se desvanece
  const cerrar = () => { setAbierto(false); setBusqueda(''); };
  const abrir = (e) => { if (bloqueado) return; setEscribiendo(false); setAncla(e.currentTarget); setAbierto(true); };
  // con permitirOtro, lo escrito que no está en la lista también se puede elegir
  const filtrarOpciones = (lista, estado) => {
    const todos = filtrar(lista, estado);
    const hallados = maximo ? todos.slice(0, maximo) : todos;
    const escrito = estado.inputValue.trim();
    if (permitirOtro && escrito && (!validar || validar(escrito)) && !lista.some((o) => o.texto.toLocaleUpperCase('es-MX') === escrito.toLocaleUpperCase('es-MX'))) {
      hallados.push({ valor: escrito, texto: `Usar "${escrito}"` });
    }
    return hallados;
  };

  return (
    <>
      <Campo nombre={label} sx={sx}>
      <TextField
        size="small" fullWidth value={texto} placeholder={placeholder} disabled={bloqueado} title={String(texto || '').length > 18 ? String(texto) : undefined} onClick={abrir}
        onKeyDown={(e) => { if (['Enter', ' ', 'ArrowDown'].includes(e.key)) { e.preventDefault(); abrir(e); } }}
        sx={{
          ...campoSx,
          '& .MuiOutlinedInput-root': { ...campoSx['& .MuiOutlinedInput-root'], cursor: 'pointer', height: 38, flexWrap: 'nowrap' },
          // es un botón, no un campo de texto: sin barrita de escritura ni texto seleccionable
          '& input': { cursor: 'pointer', textOverflow: 'ellipsis', caretColor: 'transparent', userSelect: 'none', ...(mayusculas && { textTransform: 'uppercase' }) },
          ...(mayusculas && { '& input::placeholder': { textTransform: 'none' } }),
        }}
        slotProps={{
          htmlInput: { readOnly: true, 'aria-label': nombre, 'aria-haspopup': 'listbox', 'aria-expanded': abierto, style: adorno ? { width: 0, minWidth: 0, padding: 0 } : undefined },
          input: {
            startAdornment: adorno,
            endAdornment: (
              <InputAdornment position="end" sx={{ ml: 'auto' }}>
                {onLimpiar && (
                  <Box
                    component="span" role="button" aria-label="Quitar" onClick={(e) => { e.stopPropagation(); onLimpiar(); }}
                    sx={{ display: 'flex', cursor: 'pointer', color: 'var(--t13)', mr: 0.5, '&:hover': { color: '#dc2626' } }}
                  >
                    <CloseIcon sx={{ fontSize: 16 }} />
                  </Box>
                )}
                <KeyboardArrowDownIcon sx={{ fontSize: 20, color: abierto ? AZUL : 'var(--t13)', transition: 'transform .18s', transform: abierto ? 'rotate(180deg)' : 'none' }} />
              </InputAdornment>
            ),
          },
        }}
      />
      </Campo>
      <Popover
        open={abierto} anchorEl={ancla} onClose={cerrar}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ transition: { onEntered: () => buscador.current?.focus() }, paper: { sx: { mt: 0.75, width: Math.max(ancla?.offsetWidth || 0, simple ? (mayusculas ? 300 : 180) : 360), borderRadius: '12px', border: `1px solid ${BORDE}`, boxShadow: '0 16px 40px var(--t86)', overflow: 'hidden' } } }}
      >
        <Autocomplete
          open autoHighlight={!!busqueda} disableCloseOnSelect={multiple} options={opciones} value={null} inputValue={busqueda}
          onInputChange={(_, v, razon) => { if (razon === 'input' || razon === 'clear') setBusqueda(v); }}
          onChange={(_, o) => { if (!o || deshabilitado) return; onElegir(o.valor); if (!multiple) cerrar(); }}
          onClose={(_, razon) => { if (razon === 'escape') cerrar(); }}
          filterOptions={filtrarOpciones} getOptionLabel={(o) => o.texto} getOptionDisabled={() => deshabilitado}
          noOptionsText={validar && escribiendo ? 'Escriba el nombre con letras, sin números' : 'Sin coincidencias'} forcePopupIcon={false}
          slots={{ popper: EnLinea, paper: Plano }}
          slotProps={{ listbox: { sx: { maxHeight: 280, p: 0.75 } } }}
          renderInput={(params) => (
            <TextField
              {...params} autoFocus inputRef={buscador} size="small" placeholder={escribiendo ? 'Escríbalo aquí y presione Enter…' : 'Buscar…'}
              sx={{ ...campoSx, p: simple ? 0 : 1, ...(simple ? { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', opacity: 0, pointerEvents: 'none' } : { borderBottom: '1px solid var(--t15)' }) }}
              slotProps={{
                htmlInput: { ...params.inputProps, readOnly: simple },
                input: { ...params.InputProps, startAdornment: <InputAdornment position="start"><SearchIcon sx={{ fontSize: 18, color: 'var(--t13)' }} /></InputAdornment> },
              }}
            />
          )}
          renderOption={({ key, ...props }, o) => {
            const si = marcada(o.valor);
            const Casilla = si ? CheckBoxIcon : CheckBoxOutlineBlankIcon;
            return (
              <Box
                component="li" key={o.valor} {...props}
                sx={{ gap: 1, borderRadius: '8px', fontSize: 14, minHeight: '36px !important', mb: '2px', color: 'var(--t6)', ...(si ? { background: 'var(--t9)', fontWeight: 600, color: 'var(--t2)' } : {}) }}
              >
                {multiple && <Casilla sx={{ fontSize: 19, color: si ? AZUL : 'var(--t70)' }} />}
                {o.color && <span style={{ width: 10, height: 10, borderRadius: '50%', background: o.color, flex: 'none' }} />}
                <span style={{ flex: 1, textTransform: mayusculas ? 'uppercase' : undefined }}>{o.texto}</span>
                {!multiple && si && <CheckIcon sx={{ fontSize: 18, color: AZUL }} />}
              </Box>
            );
          }}
        />
        {permitirOtro && !escribiendo && (
          <Box component="button" type="button" onClick={escribir} sx={{ display: 'block', width: '100%', textAlign: 'left', px: 1.75, py: 1, border: 0, borderTop: '1px solid var(--t15)', background: 'var(--t3)', color: AZUL, fontSize: 13, fontWeight: 600, cursor: 'pointer', '&:hover': { background: 'var(--t9)' } }}>
            Otro (escribirlo)…
          </Box>
        )}
        {pie && <Box sx={{ px: 1.75, py: 0.75, borderTop: '1px solid var(--t15)', fontSize: 12, color: 'var(--t10)' }}>{pie}</Box>}
      </Popover>
    </>
  );
}
