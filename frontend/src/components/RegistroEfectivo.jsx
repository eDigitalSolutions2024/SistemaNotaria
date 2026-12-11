// src/components/RegistroEfectivo.jsx
// Registro de pagos en efectivo y metales preciosos (Fracc. VI): los de la
// operación y los hechos a la notaría.
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Button, Chip, LinearProgress, TextField } from '@mui/material';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/efectivo`;
const celda = { border: '1px solid #e5e7eb', padding: '6px 8px', textAlign: 'left', fontSize: 13 };
const FORMAS = { EFECTIVO: 'Efectivo', METALES: 'Metales preciosos' };
const pesos = (n) => (n || n === 0 ? `$${Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'sin monto');
const dia = (v) => (v ? v.split('-').reverse().join('/') : '—');

export default function RegistroEfectivo() {
  const [rango, setRango] = useState({ desde: '', hasta: '' });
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
      const { data } = await axios.get(`${BASE}/registro.xlsx`, { params: rango, responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'efectivo-y-metales.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('No se pudo exportar.');
    }
  };

  const fecha = (campo, label) => (
    <TextField size="small" type="date" label={label} InputLabelProps={{ shrink: true }} value={rango[campo]}
      onChange={(e) => setRango((r) => ({ ...r, [campo]: e.target.value }))} />
  );

  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        {fecha('desde', 'Desde')}
        {fecha('hasta', 'Hasta')}
        <Button variant="outlined" size="small" disabled={!datos?.filas.length} onClick={exportar}>Exportar a Excel</Button>
      </div>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {!datos && !error && <LinearProgress />}
      {datos && (
        <>
          <p style={{ marginTop: 0 }}>
            En operaciones: <strong>{pesos(datos.totales.operacion)}</strong> · Pagado a la notaría: <strong>{pesos(datos.totales.notaria)}</strong>
          </p>
          {datos.filas.length === 0 && <p>No hay pagos en efectivo ni metales preciosos capturados en estas fechas.</p>}
          {datos.filas.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff' }}>
                <thead>
                  <tr>{['Fecha', 'Origen', 'Referencia', 'Cliente', 'Concepto', 'Abogado', 'Forma', 'Monto'].map((t) => <th key={t} style={celda}>{t}</th>)}</tr>
                </thead>
                <tbody>
                  {datos.filas.map((f, i) => (
                    <tr key={i}>
                      <td style={celda}>{dia(f.fecha)}</td>
                      <td style={celda}>{f.origen}</td>
                      <td style={celda}>{f.referencia}{f.prohibido && <div><Chip size="small" color="error" label="Prohibido (art. 32)" /></div>}</td>
                      <td style={celda}>{f.quien}</td>
                      <td style={celda}>{f.concepto}</td>
                      <td style={celda}>{f.abogado}</td>
                      <td style={celda}>{FORMAS[f.forma]}</td>
                      <td style={celda}>{pesos(f.monto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
