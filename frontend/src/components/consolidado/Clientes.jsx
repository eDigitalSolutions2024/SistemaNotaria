// Pestaña "Clientes": todos sus actos, grado de riesgo y acumulado.
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import Buscador from '../ui/Buscador';
import LimpiarFiltros from '../ui/LimpiarFiltros';
import Nivel from '../ui/Nivel';
import Nota from '../ui/Nota';
import Paginacion from '../ui/Paginacion';
import Selector from '../ui/Selector';
import siluetas from '../ui/Siluetas';
import usePreferencia from '../ui/usePreferencia';
import { BASE, avisarMenu, fecha, mensajeError, pesos } from './comun';

const SIN_FILTROS = { q: '', grado: '', alertas: '', identificado: '', acumulado: '', orden: '' };
const GRADOS = [
  { valor: 'ALTO', texto: 'Alto' }, { valor: 'MEDIO', texto: 'Medio' }, { valor: 'BAJO', texto: 'Bajo' }, { valor: 'SIN', texto: 'Sin determinar' },
];
const ORDENES = [{ valor: 'nombre', texto: 'Nombre (A–Z)' }, { valor: 'puntaje', texto: 'Mayor puntaje' }, { valor: 'monto', texto: 'Mayor monto' }, { valor: 'reciente', texto: 'Cambio más reciente' }];

export default function Clientes({ filtros, onFiltros, onVer }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = usePreferencia('consolidado.porPagina', 10, [10, 15]);
  const f = { ...SIN_FILTROS, ...filtros };
  const poner = (campo) => (valor) => { onFiltros({ ...f, [campo]: valor }); setPage(1); };
  const clave = JSON.stringify(f);

  useEffect(() => {
    let vivo = true;
    const t = setTimeout(async () => {
      try {
        const params = Object.fromEntries(Object.entries(JSON.parse(clave)).filter(([, v]) => v));
        const { data } = await axios.get(BASE, { params });
        if (vivo) { setDatos(data); setError(''); avisarMenu(); }
      } catch (e) {
        if (vivo) setError(mensajeError(e, 'No se pudo consultar.'));
      }
    }, 300);
    return () => { vivo = false; clearTimeout(t); };
  }, [clave]);

  const personas = datos?.personas || [];
  const paginas = Math.max(1, Math.ceil(personas.length / limit));
  const actual = Math.min(page, paginas);
  const pagina = personas.slice((actual - 1) * limit, actual * limit);
  const hayFiltros = Object.values(f).some(Boolean);

  return (
    <>
      <div className="ui-toolbar ui-filtros ui-una-fila">
        <Buscador principal label="Buscar" placeholder="Ej. Juan Pérez, RFC, escritura 48…" value={f.q} onChange={poner('q')} sx={{ flex: 1, minWidth: 180 }} />
        <Selector label="Grado de riesgo" textoVacio="Todos" sinBusqueda value={f.grado} onChange={poner('grado')} sx={{ width: 165 }} opciones={GRADOS.map((g) => ({ valor: g.valor, texto: `${g.texto} (${datos?.grados?.[g.valor] || 0})` }))} />
        <Selector label="Alertas" textoVacio="Todas" sinBusqueda value={f.alertas} onChange={poner('alertas')} sx={{ width: 145 }} opciones={[{ valor: 'si', texto: 'Con alertas' }, { valor: 'no', texto: 'Sin alertas' }]} />
        <Selector label="Identificación" textoVacio="Todos" sinBusqueda value={f.identificado} onChange={poner('identificado')} sx={{ width: 170 }} opciones={[{ valor: 'si', texto: 'Con RFC o CURP' }, { valor: 'no', texto: 'Solo por nombre' }]} />
        <Selector label="Acumulado" textoVacio="Todos" sinBusqueda value={f.acumulado} onChange={poner('acumulado')} sx={{ width: 160 }} opciones={[{ valor: 'si', texto: 'Alcanzó el aviso' }]} />
        <Selector label="Ordenar por" textoVacio="Alertas primero" sinBusqueda value={f.orden} onChange={poner('orden')} sx={{ width: 170 }} opciones={ORDENES} />
        <LimpiarFiltros activo={hayFiltros} onClick={() => { onFiltros(SIN_FILTROS); setPage(1); }} />
      </div>

      {error && <Nota tono="error">{error}</Nota>}
      <div className="ui-table-wrap">
        <table className="ui-table ui-compacta ui-clientes" style={{ height: personas.length || !datos ? `${(datos ? pagina.length / limit : 1) * 100}%` : 'auto' }}>
          <colgroup>{['21%', '12%', '21%', '7%', '12%', '12%', '8%', '7%'].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
          <thead><tr>{['Cliente', 'Grado', 'Por qué', 'Actos', 'Monto 12 meses', 'Acumulado 6 meses', 'Cambios de grado', 'Alertas'].map((t) => <th key={t}>{t}</th>)}</tr></thead>
          <tbody key={`${actual}-${clave}`} className="ui-renglones">
            {!datos && !error && siluetas(limit, 8)}
            {pagina.map((p) => (
              <tr key={p.clave} className="clic" tabIndex={0} title="Ver cliente" onClick={() => onVer(p.clave)} onKeyDown={(e) => e.key === 'Enter' && onVer(p.clave)}>
                <td><strong className="ui-may">{p.nombre}</strong><small>{p.rfc || p.curp || 'sin RFC/CURP'}</small></td>
                <td><Nivel nivel={p.grado} valor={p.puntaje ?? undefined} /></td>
                <td title={p.motivo}>{p.motivo || '—'}</td>
                <td>{p.actos}{p.actosOtros ? ` (+${p.actosOtros})` : ''}</td>
                <td>{p.monto12 ? pesos(p.monto12) : '—'}</td>
                <td>
                  {p.acumulado ? pesos(p.acumulado.total) : '—'}
                  {p.acumulado && <small style={p.acumulado.alcanzado ? { color: '#b91c1c', fontWeight: 700 } : undefined}>{p.acumulado.alcanzado ? 'alcanzó el aviso' : `de ${pesos(p.acumulado.umbral)}`}</small>}
                </td>
                <td>{p.cambios}<small>{p.ultimoCambio ? fecha(p.ultimoCambio) : ''}</small></td>
                <td>{p.alertas > 0 ? <span className="ui-accion alerta">{p.alertas}</span> : <span className="ui-conteo">0</span>}</td>
              </tr>
            ))}
            {datos && !personas.length && <tr className="vacio"><td colSpan={8}>{hayFiltros ? 'Ningún cliente coincide con los filtros.' : 'No hay clientes.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {datos && datos.total > personas.length && <span className="ui-conteo">Se muestran {personas.length} de {datos.total}. Use los filtros para acotar.</span>}
      <Paginacion total={personas.length} nombre="clientes" pagina={actual} paginas={paginas} onPagina={setPage} porPagina={limit} onPorPagina={(n) => { setLimit(n); setPage(1); }} />
    </>
  );
}
