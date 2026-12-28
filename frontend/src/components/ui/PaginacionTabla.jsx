// components/ui/PaginacionTabla.jsx — pone la Paginacion del sistema en el pie de todas
// las tablas (DataGrid). Se conecta una sola vez, en el tema (App.js).
import React from 'react';
import {
  useGridApiContext, useGridRootProps, useGridSelector,
  gridPageCountSelector, gridPaginationModelSelector, gridPaginationRowCountSelector,
} from '@mui/x-data-grid';
import Paginacion from './Paginacion';

export default function PaginacionTabla() {
  const api = useGridApiContext();
  const { pageSizeOptions = [] } = useGridRootProps();
  const { page, pageSize } = useGridSelector(api, gridPaginationModelSelector);
  const total = useGridSelector(api, gridPaginationRowCountSelector);
  const paginas = useGridSelector(api, gridPageCountSelector);
  const tamanos = pageSizeOptions.map((o) => (typeof o === 'number' ? o : o.value));

  return (
    <Paginacion
      total={total} pagina={total ? page + 1 : 1} paginas={paginas} porPagina={pageSize} tamanos={tamanos}
      onPagina={(n) => api.current.setPage(n - 1)}
      onPorPagina={tamanos.length > 1 ? (n) => api.current.setPageSize(n) : undefined}
    />
  );
}
