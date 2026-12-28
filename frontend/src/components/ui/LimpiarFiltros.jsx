// components/ui/LimpiarFiltros.jsx — botón para quitar los filtros; va al final de la barra
// y se ve siempre (apagado cuando no hay nada que limpiar).
import React from 'react';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import Boton from './Boton';

export default function LimpiarFiltros({ activo, onClick }) {
  return <Boton tipo="borde" grande disabled={!activo} onClick={onClick} startIcon={<FilterAltOffIcon />}>Limpiar filtros</Boton>;
}
