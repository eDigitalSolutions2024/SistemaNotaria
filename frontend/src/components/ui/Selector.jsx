// components/ui/Selector.jsx — lista desplegable de una sola opción. Con 8 opciones o
// menos es una lista directa; con más, trae buscador (sinBusqueda lo fuerza).
// opciones: [{ valor, texto }]. textoVacio agrega la opción "todos".
import React from 'react';
import Desplegable from './Desplegable';

export default function Selector({ value, onChange, opciones, label, textoVacio, sinBusqueda, disabled, placeholder, sx, maximo, pie }) {
  const lista = textoVacio !== undefined ? [{ valor: '', texto: textoVacio }, ...opciones] : opciones;
  return (
    <Desplegable
      opciones={lista} label={label} placeholder={placeholder} sinBusqueda={sinBusqueda} maximo={maximo} pie={pie} bloqueado={disabled} deshabilitado={disabled} nombre={label} sx={{ minWidth: 180, ...sx }}
      texto={lista.find((o) => o.valor === value)?.texto ?? ''}
      marcada={(v) => v === value} onElegir={onChange}
    />
  );
}
