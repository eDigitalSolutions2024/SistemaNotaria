// components/ui/BotonExportar.jsx — descarga a Excel diciendo cuántos renglones y de qué.
import React, { useState } from 'react';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import Boton from './Boton';
import './base.css';

export default function BotonExportar({ cuantos, nombre, detalle, onClick }) {
  const [ocupado, setOcupado] = useState(false);
  const descargar = async () => {
    setOcupado(true);
    await onClick();
    setOcupado(false);
  };
  return (
    <div className="ui-exportar">
      <span><strong>{cuantos} {nombre} en el archivo</strong><small>{detalle}</small></span>
      <Boton tipo="exito" grande ocupado={ocupado} disabled={!cuantos} startIcon={<FileDownloadIcon />} onClick={descargar}>Descargar Excel</Boton>
    </div>
  );
}
