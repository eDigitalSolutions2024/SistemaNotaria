// src/components/RegistroEfectivo.jsx
// Registro de pagos en efectivo y metales preciosos (Fracc. VI): los de la
// operación y los hechos a la notaría.
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { LinearProgress } from '@mui/material';
import BotonExportar from './ui/BotonExportar';
import Buscador from './ui/Buscador';
import Calendario from './ui/Calendario';
import Cifra from './ui/Cifra';
import coincide from './ui/coincide';
import PaidIcon from '@mui/icons-material/Paid';
import Ventana, { Datos } from './ui/Ventana';
import LimpiarFiltros from './ui/LimpiarFiltros';
import Nota from './ui/Nota';
import Paginacion from './ui/Paginacion';
import Selector from './ui/Selector';
import { Articulo } from './ui/TextoLegal';
import './ui/base.css';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/efectivo`;
const FORMAS = { EFECTIVO: 'Efectivo', METALES: 'Metales preciosos' };
const pesos = (n) => (n || n === 0 ? `$${Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'sin monto');
const dia = (v) => (v ? v.split('-').reverse().join('/') : '—');

const SIN_FILTROS = { q: '', origen: '', forma: '', abogado: '' };
const unicos = (filas, campo) => [...new Set(filas.map((f) => f[campo]).filter(Boolean))].map((v) => ({ valor: v, texto: campo === 'forma' ? FORMAS[v] : v }));

export default function RegistroEfectivo() {
  const [rango, setRango] = useState({ desde: '', hasta: '' });
  const [f, setF] = useState(SIN_FILTROS);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [viendo, setViendo] = useState(null); // pago abierto en la vista previa
  const poner = (campo) => (valor) => { setF((x) => ({ ...x, [campo]: valor })); setPage(1); };
  const ponerFecha = (campo) => (valor) => { setRango((r) => ({ ...r, [campo]: valor })); setPage(1); };
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    setError('');
    axios.get(`${BASE}/registro`, { params: rango })
      .then(({ data }) => { if (vivo) setDatos(data); })
      .catch((e) => { if (vivo) setError(e?.response?.data?.message || 'No se pudo consultar el registro.'); });
    return () => { vivo = false; };
  }, [rango]);

  const exportar = async () => {
    setError('');
    try {
      const { data } = await axios.get(`${BASE}/registro.xlsx`, { params: { ...rango, ...f }, responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'efectivo.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('No se pudo exportar.');
    }
  };

  const todas = datos?.filas || [];
  const filas = todas.filter((x) => (!f.origen || x.origen === f.origen) && (!f.forma || x.forma === f.forma) && (!f.abogado || x.abogado === f.abogado)
    && (!f.q || coincide(f.q, dia(x.fecha), x.origen, x.referencia, x.quien, x.concepto, x.abogado, FORMAS[x.forma], x.monto, x.prohibido ? 'prohibido' : '')));
  // las cantidades de arriba suman lo mismo que se ve en la tabla, con sus filtros
  const suma = (origen) => filas.reduce((s, x) => s + (x.origen === origen ? x.monto || 0 : 0), 0);
  const paginas = Math.max(1, Math.ceil(filas.length / limit));
  const actual = Math.min(page, paginas);
  const hayFiltros = Object.values({ ...f, ...rango }).some(Boolean);
  const limpiar = () => { setF(SIN_FILTROS); setRango({ desde: '', hasta: '' }); setPage(1); };

  const dias = rango.desde || rango.hasta ? `Del ${rango.desde ? dia(rango.desde) : 'inicio'} al ${rango.hasta ? dia(rango.hasta) : 'día de hoy'}` : 'Todas las fechas';
  const filtrado = Object.values(f).some(Boolean);
  const otros = filtrado ? ', con los filtros elegidos' : '';
  const deQue = filtrado ? 'Total de lo filtrado' : 'Total de las fechas elegidas';

  return (
    <div className="ui-registro">
      <div className="ui-toolbar ui-filtros ui-una-fila">
        <Calendario label="Desde" value={rango.desde} onChange={ponerFecha('desde')} max={rango.hasta || undefined} />
        <Calendario label="Hasta" value={rango.hasta} onChange={ponerFecha('hasta')} min={rango.desde || undefined} />
        <Selector label="Origen" textoVacio="Todos" sinBusqueda value={f.origen} onChange={poner('origen')} sx={{ width: 170 }} opciones={unicos(todas, 'origen')} />
        <Selector label="Forma" textoVacio="Todas" sinBusqueda value={f.forma} onChange={poner('forma')} sx={{ width: 180 }} opciones={unicos(todas, 'forma')} />
        <Selector label="Abogado" textoVacio="Todos" value={f.abogado} onChange={poner('abogado')} sx={{ width: 200 }} opciones={unicos(todas, 'abogado')} />
        <Buscador principal label="Buscar" placeholder="Ej. Ana, escritura 48, 45000…" value={f.q} onChange={poner('q')} sx={{ flex: 1, minWidth: 200 }} />
        <LimpiarFiltros activo={hayFiltros} onClick={limpiar} />
      </div>
      {error && <Nota tono="error">{error}</Nota>}
      {!datos && !error && <LinearProgress />}
      {datos && (
        <>
          <div className="ui-resumen">
            <Cifra nombre="En operaciones" valor={pesos(suma('Operación'))} detalle={deQue} tono="azul" />
            <Cifra nombre="Pagado a la notaría" valor={pesos(suma('Pago a la notaría'))} detalle={deQue} tono="azul" />
            <BotonExportar cuantos={filas.length} nombre="pagos" detalle={dias + otros} onClick={exportar} />
          </div>
          <div className="ui-table-wrap">
            <table className={`ui-table ui-densa${limit > 10 ? ' ui-muy-densa' : ''}`} style={{ minWidth: 900, height: filas.length ? `${(Math.min(limit, filas.length - (actual - 1) * limit) / limit) * 100}%` : 'auto' }}>
              <colgroup>{['8%', '7%', '10%', '21%', '23%', '13%', '7%', '11%'].map((width, i) => <col key={i} style={{ width }} />)}</colgroup>
              <thead>
                <tr>{['Fecha', 'Origen', 'Referencia', 'Cliente', 'Concepto', 'Abogado', 'Forma', 'Monto'].map((t) => <th key={t}>{t}</th>)}</tr>
              </thead>
              <tbody key={`${actual}-${JSON.stringify({ ...f, ...rango })}`} className="ui-renglones">
                {filas.slice((actual - 1) * limit, actual * limit).map((x, i) => (
                  <tr key={i} className="clic" tabIndex={0} title="Ver el detalle" onClick={() => setViendo(x)} onKeyDown={(e) => e.key === 'Enter' && setViendo(x)}>
                    <td>{dia(x.fecha)}</td>
                    <td>{x.origen === 'Operación' ? x.origen : 'Notaría'}</td>
                    <td>{x.referencia}{x.prohibido && <div><Articulo clave="32" nota={x.explicacion} className="ui-accion alerta">Prohibido (art. 32)</Articulo></div>}</td>
                    <td className="ui-may">{x.quien}</td>
                    <td title={x.concepto}>{x.concepto}</td>
                    <td className="ui-may">{x.abogado}</td>
                    <td>{FORMAS[x.forma]}</td>
                    <td><strong>{pesos(x.monto)}</strong></td>
                  </tr>
                ))}
                {!filas.length && <tr className="vacio"><td colSpan={8}>{todas.length ? 'Ningún pago coincide con los filtros.' : 'No hay pagos en efectivo capturados en estas fechas.'}</td></tr>}
              </tbody>
            </table>
          </div>
          <Paginacion total={filas.length} nombre="pagos" pagina={actual} paginas={paginas} onPagina={setPage} porPagina={limit} onPorPagina={(n) => { setLimit(n); setPage(1); }} />
        </>
      )}
      <Ventana abierta={!!viendo} onCerrar={() => setViendo(null)} Icono={PaidIcon} tono={viendo?.prohibido ? 'rojo' : 'verde'}
        titulo={viendo ? pesos(viendo.monto) : ''} subtitulo={viendo ? `${FORMAS[viendo.forma]} · ${dia(viendo.fecha)}` : ''}>
        {viendo && (
          <div className="ui-pila">
            {viendo.prohibido && <Nota tono="error">{viendo.explicacion || 'Pago en efectivo o metales preciosos prohibido (art. 32).'}</Nota>}
            <Datos filas={[['Origen', viendo.origen], ['Referencia', viendo.referencia], ['Cliente', viendo.quien], ['Concepto', viendo.concepto], ['Abogado', viendo.abogado], ['Forma de pago', FORMAS[viendo.forma]]]} />
          </div>
        )}
      </Ventana>
    </div>
  );
}
