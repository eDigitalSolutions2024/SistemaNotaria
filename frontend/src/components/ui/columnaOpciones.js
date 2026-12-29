// Primera columna de las tablas cuyo renglón abre opciones: que se vea que se
// puede tocar. El clic lo atiende el renglón (onRowClick), por eso no es <button>.
import React from 'react';

const columnaOpciones = {
  field: 'opciones', headerName: '', width: 44, minWidth: 44, sortable: false, filterable: false, disableColumnMenu: true,
  renderCell: () => <span className="ui-abre" title="Toque el renglón para ver sus opciones">›</span>,
};

// línea de ayuda sobre la tabla: qué hace la flecha
export function AyudaOpciones({ que = 'recibo, editar y más' }) {
  return <p className="ui-ayuda-abre"><span className="ui-abre" aria-hidden="true">›</span> <span><b>Haga clic en la flecha</b> para abrir las opciones: {que}.</span></p>;
}

export default columnaOpciones;
