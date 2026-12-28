// src/components/ListasOficiales.jsx
// Listas oficialmente reconocidas (Fracc. V): vigencia de cada una, carga de las
// que no se descargan solas y búsqueda por nombre, RFC o CURP.
import React, { useCallback, useEffect, useState } from 'react';
import { Flotante } from './ui/flotantes';
import axios from 'axios';
import { LinearProgress } from '@mui/material';
import Boton from './ui/Boton';
import Buscador from './ui/Buscador';
import Nota from './ui/Nota';
import Selector from './ui/Selector';
import Tarjeta from './ui/Tarjeta';
import TarjetaRevision from './ui/TarjetaRevision';
import Ventana from './ui/Ventana';
import ManageSearchIcon from '@mui/icons-material/ManageSearch';
import { confirmar } from './ui/dialogos';
import './ui/base.css';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/listas`;

const fecha = (v) => (v ? new Date(v).toLocaleDateString('es-MX', { dateStyle: 'medium' }) : '—');
// cada lista publica su fecha a su manera (2026-12-23, "30 de noviembre de 2026"): se muestran igual
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLista = (v) => {
  if (!v) return '—';
  const texto = String(v).match(/^(\d{1,2}) de (\w+) de (\d{4})/i);
  const iso = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = iso ? new Date(+iso[1], +iso[2] - 1, +iso[3])
    : texto && MESES.includes(texto[2].toLowerCase()) ? new Date(+texto[3], MESES.indexOf(texto[2].toLowerCase()), +texto[1]) : null;
  return d ? fecha(d) : v;
};
const mensajeError = (e, otro) => e?.response?.data?.message || otro;

function BusquedaEnListas() {
  const [q, setQ] = useState('');
  const [deLista, setDeLista] = useState('');
  const [r, setR] = useState(null);
  const [viendo, setViendo] = useState(false); // los resultados se ven en una ventana: la pantalla no crece
  const [error, setError] = useState('');
  const [buscando, setBuscando] = useState(false);

  const buscar = async () => {
    if (q.trim().length < 3 || buscando) return;
    setError('');
    setR(null);
    setDeLista('');
    setBuscando(true);
    try {
      const { data } = await axios.get(`${BASE}/buscar`, { params: { q } });
      setR({ ...data, q });
      setViendo(true);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo buscar.'));
    }
    setBuscando(false);
  };

  const limpiar = () => { setViendo(false); setQ(''); setR(null); setError(''); setDeLista(''); };
  const resultados = (r?.resultados || []).filter((x) => !deLista || x.lista === deLista);

  return (
    <Tarjeta titulo="Buscar en las listas">
      <div className="ui-fila" style={{ alignItems: 'flex-end' }}>
        <Buscador label="Nombre, razón social, RFC o CURP" placeholder="Mínimo 3 letras y Enter…" value={q} onChange={setQ} onKeyDown={(e) => e.key === 'Enter' && buscar()} sx={{ flex: 1, minWidth: 260 }} />
        <Boton tipo="primario" grande ocupado={buscando} disabled={q.trim().length < 3} onClick={buscar}>Buscar</Boton>
        <Boton tipo="suave" grande disabled={!r} onClick={() => setViendo(true)} sx={{ '&.MuiButton-root': { width: 170, height: 38 } }}>Ver resultados{r ? ` (${r.total})` : ''}</Boton>
        <button type="button" className="ui-limpiar" disabled={!q && !r} onClick={limpiar}>Limpiar</button>
      </div>
      {error && <Nota tono="error">{error}</Nota>}
      <Ventana abierta={viendo && !!r} onCerrar={() => setViendo(false)} ancho="md" Icono={ManageSearchIcon}
        tono={r?.total ? 'rojo' : 'verde'}
        titulo={r?.total ? `${r.total} coincidencia(s) para «${r.q}»` : `Sin coincidencias para «${r?.q}»`}
        subtitulo="En las listas cargadas">
        {r && (
          <div className="ui-pila">
            {r.sinCargar.length > 0 && <Nota tono="alerta">No se buscó en: {r.sinCargar.join(', ')} (sin cargar).</Nota>}
            {r.total === 0 && <Nota tono="exito">El nombre no aparece en las listas cargadas.</Nota>}
            {r.total > r.resultados.length && <span className="ui-conteo">Se muestran {r.resultados.length} de {r.total}. Escriba más del nombre.</span>}
            {new Set(r.resultados.map((x) => x.lista)).size > 1 && (
              <Selector label="Lista" textoVacio="Todas las listas" value={deLista} onChange={setDeLista} sx={{ width: 260 }} opciones={[...new Set(r.resultados.map((x) => x.lista))].map((l) => ({ valor: l, texto: l }))} />
            )}
            {resultados.map((x, i) => (
              <TarjetaRevision key={i} tono="naranja"
                etiquetas={[{ texto: x.lista }, x.situacion && { texto: x.situacion, clase: 'ui-estado' }]}
                motivo={x.motivo}
                datos={[['RFC', x.rfc?.join(', ')], ['También conocido como', x.alias?.join('; ')], ['Detalle', x.detalle], ...(x.datos || []).map((d) => [d.nombre, d.valor])]}>
                <p><strong>{x.nombre}</strong></p>
              </TarjetaRevision>
            ))}
          </div>
        )}
      </Ventana>
    </Tarjeta>
  );
}

export default function ListasOficiales({ esAdmin }) {
  const [listas, setListas] = useState(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(() => {
    axios.get(BASE)
      .then(({ data }) => setListas(data))
      .catch((e) => setError(mensajeError(e, 'No se pudieron consultar las listas.')));
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const ejecutar = async (peticion, otro) => {
    setOcupado(true);
    setError('');
    setAviso('');
    try {
      setAviso(await peticion());
    } catch (e) {
      setError(mensajeError(e, otro));
    }
    setOcupado(false);
    cargar();
    window.dispatchEvent(new Event('alertas-actualizadas'));
  };

  const actualizar = () => ejecutar(async () => {
    const { data } = await axios.post(`${BASE}/actualizar`);
    const fallos = data.filter((x) => x.error).length;
    return fallos ? `Se revisaron las listas; ${fallos} no se pudo actualizar (vea la tabla).` : 'Listas públicas revisadas y clientes comparados.';
  }, 'No se pudo actualizar.');

  const subir = async (lista, ev) => {
    const archivo = ev.target.files?.[0];
    ev.target.value = '';
    if (!archivo) return;
    if (lista.total && !await confirmar(`El archivo reemplaza por completo la lista «${lista.nombre}» (${lista.total} nombres). ¿Continuar?`)) return;
    const fd = new FormData();
    fd.append('archivo', archivo);
    ejecutar(async () => {
      const { data } = await axios.post(`${BASE}/${lista.clave}/archivo`, fd);
      return `${lista.nombre}: ${data.total} nombres cargados y clientes comparados.`;
    }, 'No se pudo cargar el archivo.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <BusquedaEnListas />
      {error && <Nota tono="error">{error}</Nota>}
      <Flotante mensaje={aviso} />
      <Tarjeta titulo="Listas cargadas" accion={esAdmin && <Boton tipo="borde" ocupado={ocupado} disabled={ocupado} onClick={actualizar}>Actualizar listas públicas ahora</Boton>}>
        {(ocupado || !listas) && <LinearProgress />}
        {listas && (
          <div className="ui-table-wrap">
            <table className="ui-table ui-centrada" style={{ minWidth: 800 }}>
              <colgroup>{['26%', '12%', '15%', '15%', '13%', '19%'].map((width, i) => <col key={i} style={{ width }} />)}</colgroup>
              <thead>
                <tr>{['Lista', 'Nombres', 'Fecha de la lista', 'Cargada', 'Última revisión', 'Archivo'].map((t) => <th key={t}>{t}</th>)}</tr>
              </thead>
              <tbody>
                {listas.map((l) => (
                  <tr key={l.clave}>
                    <td>
                      <strong>{l.nombre}</strong>
                      {l.error && <div style={{ color: '#b91c1c' }}>{l.error}</div>}
                    </td>
                    <td>{l.total ? l.total.toLocaleString('es-MX') : <span className="ui-accion alerta">Sin cargar</span>}</td>
                    <td>{fechaLista(l.publicada)}</td>
                    <td>{fecha(l.cargada)}{l.archivo && <div className="ui-conteo">{l.archivo} · {l.usuario}</div>}</td>
                    <td>{l.porArchivo ? '—' : fecha(l.revisada)}</td>
                    <td>
                      {l.porArchivo && esAdmin && (
                        <Boton tipo="suave" component="label" disabled={ocupado}>
                          Cargar archivo
                          <input type="file" hidden accept=".xlsx,.csv,.txt" onChange={(e) => subir(l, e)} />
                        </Boton>
                      )}
                      {l.porArchivo && !esAdmin && 'La carga el administrador'}
                      {!l.porArchivo && <span className="ui-conteo">Automática</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <span className="ui-conteo">
          Las listas del SAT, OFAC y Naciones Unidas se revisan cada día. Las de Personas Bloqueadas y PEP no se pueden
          descargar: se cargan en Excel o CSV con una columna «Nombre» y, si las hay, «RFC», «CURP» y «Detalle».
          Los países de riesgo y regímenes fiscales preferentes se capturan en Metodología de riesgos → Modelo por cliente.
        </span>
      </Tarjeta>
    </div>
  );
}
