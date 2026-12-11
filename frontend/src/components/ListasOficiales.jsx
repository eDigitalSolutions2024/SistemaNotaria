// src/components/ListasOficiales.jsx
// Listas oficialmente reconocidas (Fracc. V): vigencia de cada una, carga de las
// que no se descargan solas y búsqueda por nombre, RFC o CURP.
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Button, Chip, LinearProgress, TextField } from '@mui/material';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/listas`;
const card = { padding: 12, border: '1px solid #eee', borderRadius: 10, background: '#fff', marginBottom: 10 };
const celda = { border: '1px solid #e5e7eb', padding: '6px 8px', textAlign: 'left', fontSize: 13, verticalAlign: 'top' };

const fecha = (v) => (v ? new Date(v).toLocaleDateString('es-MX', { dateStyle: 'medium' }) : '—');
const mensajeError = (e, otro) => e?.response?.data?.message || otro;

function Buscador() {
  const [q, setQ] = useState('');
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const [buscando, setBuscando] = useState(false);

  const buscar = async () => {
    if (q.trim().length < 3 || buscando) return;
    setError('');
    setR(null);
    setBuscando(true);
    try {
      const { data } = await axios.get(`${BASE}/buscar`, { params: { q } });
      setR({ ...data, q });
    } catch (e) {
      setError(mensajeError(e, 'No se pudo buscar.'));
    }
    setBuscando(false);
  };

  return (
    <div style={card}>
      <strong>Buscar en las listas</strong>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <TextField size="small" fullWidth label="Nombre, razón social, RFC o CURP" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && buscar()} />
        <Button variant="contained" onClick={buscar} disabled={buscando || q.trim().length < 3}>Buscar</Button>
      </div>
      {buscando && <LinearProgress sx={{ mt: 1 }} />}
      {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
      {r && (
        <>
          {r.sinCargar.length > 0 && <Alert severity="warning" sx={{ mt: 1 }}>No se buscó en: {r.sinCargar.join(', ')} (sin cargar).</Alert>}
          {r.total === 0 && <Alert severity="info" sx={{ mt: 1 }}>Sin coincidencias para «{r.q}» en las listas cargadas.</Alert>}
          {r.total > r.resultados.length && <p style={{ color: '#555' }}>Se muestran {r.resultados.length} de {r.total}. Escriba más del nombre.</p>}
          {r.resultados.map((x, i) => (
            <div key={i} style={{ ...card, borderLeft: '4px solid #b45309', marginTop: 8, marginBottom: 0 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <Chip size="small" label={x.lista} />
                <strong>{x.nombre}</strong>
                {x.situacion && <Chip size="small" variant="outlined" label={x.situacion} />}
              </div>
              <div style={{ fontSize: 13, color: '#555' }}>
                {x.rfc.length > 0 && <div>RFC: {x.rfc.join(', ')}</div>}
                {x.alias.length > 0 && <div>También: {x.alias.join('; ')}</div>}
                <div>{x.detalle}</div>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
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

  const subir = (lista, ev) => {
    const archivo = ev.target.files?.[0];
    ev.target.value = '';
    if (!archivo) return;
    if (lista.total && !window.confirm(`El archivo reemplaza por completo la lista «${lista.nombre}» (${lista.total} nombres). ¿Continuar?`)) return;
    const fd = new FormData();
    fd.append('archivo', archivo);
    ejecutar(async () => {
      const { data } = await axios.post(`${BASE}/${lista.clave}/archivo`, fd);
      return `${lista.nombre}: ${data.total} nombres cargados y clientes comparados.`;
    }, 'No se pudo cargar el archivo.');
  };

  return (
    <>
      <Buscador />
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {aviso && <Alert severity="success" sx={{ mb: 1 }}>{aviso}</Alert>}
      <div style={card}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <strong style={{ flex: 1 }}>Listas cargadas</strong>
          {esAdmin && <Button size="small" variant="outlined" disabled={ocupado} onClick={actualizar}>Actualizar listas públicas ahora</Button>}
        </div>
        {(ocupado || !listas) && <LinearProgress sx={{ mb: 1 }} />}
        {listas && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>{['Lista', 'Nombres', 'Fecha de la lista', 'Cargada', 'Última revisión', ''].map((t, i) => <th key={i} style={celda}>{t}</th>)}</tr>
              </thead>
              <tbody>
                {listas.map((l) => (
                  <tr key={l.clave}>
                    <td style={celda}>
                      {l.nombre}
                      {l.error && <div style={{ color: '#b91c1c' }}>{l.error}</div>}
                    </td>
                    <td style={celda}>{l.total || <Chip size="small" color="warning" label="Sin cargar" />}</td>
                    <td style={celda}>{l.publicada || '—'}</td>
                    <td style={celda}>{fecha(l.cargada)}{l.archivo && <div style={{ color: '#555' }}>{l.archivo} · {l.usuario}</div>}</td>
                    <td style={celda}>{l.porArchivo ? '—' : fecha(l.revisada)}</td>
                    <td style={celda}>
                      {l.porArchivo && esAdmin && (
                        <Button size="small" component="label" disabled={ocupado}>
                          Cargar archivo
                          <input type="file" hidden accept=".xlsx,.csv,.txt" onChange={(e) => subir(l, e)} />
                        </Button>
                      )}
                      {l.porArchivo && !esAdmin && 'La carga el administrador'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p style={{ fontSize: 12, color: '#555', marginBottom: 0 }}>
          Las listas del SAT, OFAC y Naciones Unidas se revisan cada día. Las de Personas Bloqueadas y PEP no se pueden
          descargar: se cargan en Excel o CSV con una columna «Nombre» y, si las hay, «RFC», «CURP» y «Detalle».
          Los países de riesgo y regímenes fiscales preferentes se capturan en Metodología de riesgos → Modelo por cliente.
        </p>
      </div>
    </>
  );
}
