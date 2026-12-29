// Pestaña "Movimientos" del expediente: quién hizo qué, con fecha y hora.
// Un renglón por movimiento, 10 o 15 por página; el renglón abre el detalle completo.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import RefreshIcon from '@mui/icons-material/Refresh';
import HistoryIcon from '@mui/icons-material/History';

import Boton from './ui/Boton';
import Buscador from './ui/Buscador';
import Paginacion from './ui/Paginacion';
import Selector from './ui/Selector';
import Tabla from './ui/Tabla';
import Ventana, { Datos, Seccion } from './ui/Ventana';
import usePreferencia from './ui/usePreferencia';

const fmt = (v) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
};
// fecha arriba y hora abajo, para que la columna no se corte
const fechaCorta = (v) => {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return <>{d.toLocaleDateString('es-MX', { dateStyle: 'medium' })}<small>{d.toLocaleTimeString('es-MX', { timeStyle: 'short' })}</small></>;
};
const valor = (v) => {
  if (v === undefined || v === null || v === '') return '—';
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
};
const sinAcentos = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const etiquetaTipo = (c) => <span className={`ui-accion${c === 'Alertas' || c === 'Riesgo' ? ' alerta' : ''}`}>{c}</span>;

const COLUMNAS = [
  { titulo: 'Fecha', ancho: '128px' }, { titulo: 'Tipo', ancho: '116px' }, { titulo: 'Movimiento' },
];

export default function MovimientosExpediente({ url, params }) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [categoria, setCategoria] = useState('');
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = usePreferencia('movimientos.porPagina', 10, [10, 15]);
  const [detalle, setDetalle] = useState(null);

  const cargar = useCallback(async () => {
    setError('');
    setLista(null);
    try {
      const { data } = await axios.get(url, { params });
      setLista(data.movimientos || []);
    } catch (e) {
      setError(e?.response?.data?.msg || 'No se pudieron cargar los movimientos');
      setLista([]);
    }
  }, [url, params]);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => setPagina(1), [q, categoria, porPagina]);

  const categorias = useMemo(() => [...new Set((lista || []).map((m) => m.categoria))].sort(), [lista]);
  const visibles = useMemo(() => {
    const palabras = sinAcentos(q).split(/\s+/).filter(Boolean);
    return (lista || []).filter((m) => {
      if (categoria && m.categoria !== categoria) return false;
      const texto = sinAcentos(`${m.usuario} ${m.movimiento} ${m.detalle} ${fmt(m.fecha)}`);
      return palabras.every((p) => texto.includes(p));
    });
  }, [lista, q, categoria]);

  const paginas = Math.max(1, Math.ceil(visibles.length / porPagina));
  const actual = Math.min(pagina, paginas);
  const enPagina = visibles.slice((actual - 1) * porPagina, actual * porPagina);
  const resumen = (m) => m.detalle || (m.cambios?.length ? `${m.cambios.length} dato(s) cambiados` : '');

  return (
    <div>
      <div className="ui-toolbar ui-filtros ui-movimientos-filtros">
        <Buscador label="Buscar" placeholder="Usuario, movimiento o fecha…" value={q} onChange={setQ} sx={{ flex: 1, minWidth: 240 }} />
        <Selector label="Tipo" textoVacio="Todos" sinBusqueda value={categoria} onChange={setCategoria} sx={{ width: 200 }} opciones={categorias.map((c) => ({ valor: c, texto: c }))} />
        <Boton tipo="borde" grande startIcon={<RefreshIcon />} ocupado={!lista} onClick={cargar}>Actualizar</Boton>
      </div>

      {error && <div style={{ color: '#b91c1c', fontSize: 13, marginBottom: 8 }}>{error}</div>}

      <div className="ui-movimientos">
        <Tabla columnas={COLUMNAS} renglones={porPagina} clave={`${actual}-${porPagina}-${categoria}`} cargando={!lista} vacio="Sin movimientos.">
          {enPagina.map((m, i) => (
            <tr key={`${m.fecha}-${i}`} className="clic" tabIndex={0} title="Ver detalle" onClick={() => setDetalle(m)} onKeyDown={(e) => e.key === 'Enter' && setDetalle(m)}>
              <td>{fechaCorta(m.fecha)}</td>
              <td>{etiquetaTipo(m.categoria)}</td>
              <td>
                <strong>{m.movimiento}</strong>
                <small>{m.usuario}{resumen(m) && ` · ${resumen(m)}`}</small>
              </td>
            </tr>
          ))}
        </Tabla>
      </div>

      <Paginacion total={visibles.length} nombre="movimientos" pagina={actual} paginas={paginas} onPagina={setPagina} porPagina={porPagina} onPorPagina={setPorPagina} />

      <Ventana abierta={!!detalle} onCerrar={() => setDetalle(null)} Icono={HistoryIcon} titulo={detalle?.movimiento} subtitulo={detalle && fmt(detalle.fecha)}>
        {detalle && (
          <>
            <Datos filas={[['Usuario', detalle.usuario], ['Tipo', detalle.categoria]]} />
            {detalle.detalle && <Seccion titulo="Detalle"><div style={{ fontSize: 14, color: 'var(--t6)', overflowWrap: 'anywhere' }}>{detalle.detalle}</div></Seccion>}
            {!!detalle.cambios?.length && (
              <Seccion titulo="Cambios">
                {detalle.cambios.map((c, j) => (
                  <div key={j} style={{ fontSize: 13, padding: '3px 0', overflowWrap: 'anywhere' }}>
                    <b>{c.etiqueta || c.campo}:</b> {valor(c.antes)} → {valor(c.despues)}
                  </div>
                ))}
              </Seccion>
            )}
          </>
        )}
      </Ventana>
    </div>
  );
}
