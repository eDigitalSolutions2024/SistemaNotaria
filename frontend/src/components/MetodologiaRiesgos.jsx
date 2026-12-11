// src/components/MetodologiaRiesgos.jsx
// Fracc. III: metodología de evaluación de riesgos de la notaría (admin).
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Button, Chip, LinearProgress, Tab, Tabs, TextField } from '@mui/material';
import ModeloClientes from './ModeloClientes';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/metodologia`;
const card = { padding: 12, border: '1px solid #eee', borderRadius: 10, background: '#fff', marginBottom: 12 };
const celda = { border: '1px solid #e5e7eb', padding: '4px 8px', textAlign: 'left', fontSize: 13 };
const COLOR = { BAJO: 'success', MEDIO: 'warning', ALTO: 'error' };
const fecha = (v) => (v ? new Date(v).toLocaleDateString('es-MX') : '—');
const pesos = (n) => `$${Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })}`;
const mensajeError = (e, otro) => e?.response?.data?.message || otro;

const Nivel = ({ valor, nivel }) => (nivel
  ? <Chip size="small" color={COLOR[nivel]} label={`${nivel} (${valor})`} />
  : <Chip size="small" label="Sin datos" />);

export default function MetodologiaRiesgos() {
  const [pestana, setPestana] = useState('notaria');
  return (
    <div style={{ padding: 16 }}>
      <h2 style={{ marginTop: 0 }}>Metodología de riesgos</h2>
      <Tabs value={pestana} onChange={(_, v) => setPestana(v)} sx={{ mb: 2 }}>
        <Tab value="notaria" label="Riesgo de la notaría" />
        <Tab value="clientes" label="Modelo por cliente" />
      </Tabs>
      {pestana === 'notaria' ? <RiesgoNotaria /> : <ModeloClientes />}
    </div>
  );
}

function RiesgoNotaria() {
  const [d, setD] = useState(null);
  const [p, setP] = useState(null);
  const [obs, setObs] = useState('');
  const [cambios, setCambios] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const { data } = await axios.get(BASE);
      setD(data);
      setP(data.borrador.parametros);
      setObs(data.borrador.observaciones || '');
      setCambios(false);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo consultar.'));
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const editar = (nuevo) => { setP(nuevo); setCambios(true); setAviso(''); };
  const elemento = (id, c) => editar({ ...p, elementos: p.elementos.map((e) => (e.id === id ? { ...e, ...c } : e)) });
  const mitigante = (i, c) => editar({ ...p, mitigantes: p.mitigantes.map((m, j) => (j === i ? { ...m, ...c } : m)) });

  const ejecutar = async (accion, listo) => {
    setOcupado(true);
    setError('');
    try {
      await accion();
      await cargar();
      setAviso(listo);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo completar.'));
    } finally {
      setOcupado(false);
    }
  };
  const guardar = () => ejecutar(() => axios.put(`${BASE}/borrador`, { parametros: p, observaciones: obs }), 'Borrador guardado.');
  const aprobar = () => {
    if (!window.confirm('La versión quedará aprobada a su nombre y ya no podrá modificarse. ¿Continuar?')) return;
    ejecutar(() => axios.post(`${BASE}/borrador/aprobar`), 'Versión aprobada.');
  };
  const descargar = async (version) => {
    try {
      const res = await axios.get(`${BASE}/pdf/${version}`, { responseType: 'blob' });
      const link = document.createElement('a');
      link.href = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      link.download = `metodologia-riesgos-v${version}.pdf`;
      link.click();
      window.URL.revokeObjectURL(link.href);
    } catch {
      setError('No se pudo generar el PDF.');
    }
  };

  if (!d || !p) return error ? <Alert severity="error">{error}</Alert> : <LinearProgress />;
  const r = d.resultado;
  const total = p.elementos.reduce((s, e) => s + Number(e.peso || 0), 0);

  return (
    <div>
      <Alert severity="info" sx={{ mb: 1 }}>
        Los valores y pesos iniciales son una propuesta. Deben ser revisados y aprobados por la notaría y describirse en su Manual de Políticas Internas.
      </Alert>
      {d.revisionVencida && <Alert severity="error" sx={{ mb: 1 }}>La metodología tiene más de 12 meses: toca revisarla y aprobar una nueva versión.</Alert>}
      {!r.historiaCompleta && <Alert severity="warning" sx={{ mb: 1 }}>Todavía no hay 12 meses completos de operaciones: es una metodología inicial.</Alert>}
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {aviso && <Alert severity="success" sx={{ mb: 1 }}>{aviso}</Alert>}

      <div style={{ ...card, display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
        <div>Riesgo inherente<br /><Nivel valor={r.inherente} nivel={r.nivelInherente} /></div>
        <div>Mitigación<br /><strong>{r.mitigacion} %</strong></div>
        <div>Riesgo residual<br /><Nivel valor={r.residual} nivel={r.nivelResidual} /></div>
        <div style={{ fontSize: 13, color: '#555' }}>
          Últimos 12 meses: {r.totales.actos} actos vulnerables · {r.totales.clientes} clientes · {pesos(r.totales.monto)}
          {r.totales.sinClasificar > 0 && ` · ${r.totales.sinClasificar} actos no vulnerables, fuera del cálculo`}
        </div>
      </div>
      {cambios && <Alert severity="warning" sx={{ mb: 1 }}>Hay cambios sin guardar; las cifras corresponden a lo último guardado.</Alert>}

      <h3>Versión {d.borrador.version} (borrador)</h3>
      {p.elementos.map((e) => {
        const calc = r.elementos.find((x) => x.id === e.id);
        return (
          <div key={e.id} style={card}>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <strong style={{ flex: 1, minWidth: 200 }}>{e.nombre}</strong>
              <TextField size="small" type="number" label="Peso %" value={e.peso} sx={{ width: 100 }}
                onChange={(ev) => elemento(e.id, { peso: ev.target.value })} />
              <Nivel valor={calc.valor} nivel={calc.nivel} />
            </div>
            {calc.total > 0 && calc.sinDato > 0 && (
              <p style={{ color: '#b45309', fontSize: 13, margin: '6px 0' }}>{calc.sinDato} de {calc.total} actos sin este dato capturado.</p>
            )}
            <TextField size="small" fullWidth multiline label="Cómo se relaciona con lavado de dinero o financiamiento al terrorismo"
              value={e.relacion} onChange={(ev) => elemento(e.id, { relacion: ev.target.value })} sx={{ mt: 1, mb: 1 }} />
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['Indicador', 'Valor', 'Actos'].map((t) => <th key={t} style={celda}>{t}</th>)}</tr></thead>
              <tbody>
                {e.indicadores.map((i) => (
                  <tr key={i.id}>
                    <td style={celda}>{i.nombre}</td>
                    <td style={celda}>
                      <select value={i.valor} onChange={(ev) => elemento(e.id, { indicadores: e.indicadores.map((x) => (x.id === i.id ? { ...x, valor: Number(ev.target.value) } : x)) })}>
                        <option value={1}>1 · Bajo</option><option value={2}>2 · Medio</option><option value={3}>3 · Alto</option>
                      </select>
                    </td>
                    <td style={celda}>{calc.indicadores.find((x) => x.id === i.id)?.actos || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
      {Math.abs(total - 100) > 0.01 && <Alert severity="warning" sx={{ mb: 1 }}>Los pesos suman {total}; deben sumar 100 para aprobar.</Alert>}

      <div style={card}>
        <strong>Mitigantes</strong>
        <p style={{ fontSize: 13, color: '#555', margin: '4px 0' }}>Marque solo los que la notaría realmente aplica. La reducción máxima es 50 %.</p>
        {p.mitigantes.map((m, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
            <input type="checkbox" checked={m.aplicado} onChange={(ev) => mitigante(i, { aplicado: ev.target.checked })} aria-label={`Se aplica: ${m.nombre}`} />
            <TextField size="small" value={m.nombre} onChange={(ev) => mitigante(i, { nombre: ev.target.value })} sx={{ flex: 1, minWidth: 220 }} />
            <TextField size="small" type="number" label="Reduce %" value={m.efecto} sx={{ width: 110 }} onChange={(ev) => mitigante(i, { efecto: ev.target.value })} />
          </div>
        ))}
        <Button size="small" onClick={() => editar({ ...p, mitigantes: [...p.mitigantes, { nombre: 'Nuevo mitigante', efecto: 0, aplicado: false }] })}>+ Agregar mitigante</Button>
      </div>

      <TextField fullWidth multiline minRows={3} label="Observaciones y medidas a tomar" value={obs}
        onChange={(e) => { setObs(e.target.value); setCambios(true); }} sx={{ mb: 2, background: '#fff' }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button variant="contained" onClick={guardar} disabled={ocupado}>Guardar borrador</Button>
        <Button variant="outlined" onClick={aprobar} disabled={ocupado || cambios || !d.borrador.guardado}>Aprobar versión</Button>
        <Button onClick={() => descargar(d.borrador.version)} disabled={cambios}>PDF del borrador</Button>
      </div>

      <h3>Versiones aprobadas</h3>
      {d.revisarAntesDe && <p style={{ fontSize: 13 }}>Revisar a más tardar el {fecha(d.revisarAntesDe)}.</p>}
      {!d.versiones.length && <p>Todavía no hay versiones aprobadas.</p>}
      {d.versiones.map((v) => (
        <div key={v.version} style={{ ...card, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <strong>Versión {v.version}</strong>
          <span style={{ flex: 1 }}>Aprobada por {v.aprobadoPor} el {fecha(v.fechaAprobacion)}</span>
          <Nivel valor={v.resultado?.residual} nivel={v.resultado?.nivelResidual} />
          <Button size="small" onClick={() => descargar(v.version)}>PDF</Button>
        </div>
      ))}
    </div>
  );
}
