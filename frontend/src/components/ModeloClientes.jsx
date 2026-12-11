// Configuración del modelo de riesgo por cliente (fracc. IV, solo admin).
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Button, LinearProgress, TextField } from '@mui/material';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/consolidado/modelo`;
const card = { padding: 12, border: '1px solid #eee', borderRadius: 10, background: '#fff', marginBottom: 12 };
const celda = { border: '1px solid #e5e7eb', padding: '4px 8px', textAlign: 'left', fontSize: 13 };
const lineas = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean);

export default function ModeloClientes() {
  const [d, setD] = useState(null);
  const [c, setC] = useState(null);
  const [paises, setPaises] = useState('');
  const [actividades, setActividades] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    try {
      const { data } = await axios.get(BASE);
      setD(data);
      setC(data.config);
      setPaises(data.config.paises.join('\n'));
      setActividades(data.config.actividades.join('\n'));
    } catch (e) {
      setError(e?.response?.data?.message || 'No se pudo consultar.');
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const guardar = async () => {
    setError('');
    setAviso('');
    try {
      await axios.put(BASE, { ...c, paises: lineas(paises), actividades: lineas(actividades) });
      await cargar();
      setAviso('Guardado como versión nueva. Los clientes se reclasificaron.');
    } catch (e) {
      setError(e?.response?.data?.message || 'No se pudo guardar.');
    }
  };

  if (!c) return error ? <Alert severity="error">{error}</Alert> : <LinearProgress />;
  return (
    <>
      <Alert severity="info" sx={{ mb: 1 }}>
        Los pesos y cortes son una propuesta que la notaría debe aprobar y describir en su Manual de Políticas Internas.
        Los valores por tipo de acto y forma de pago son los de la metodología.
      </Alert>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {aviso && <Alert severity="success" sx={{ mb: 1 }}>{aviso}</Alert>}
      <p style={{ fontSize: 13, color: '#555' }}>
        Versión vigente: {d.config.version || 'inicial'}{d.config.guardadoPor ? ` · guardada por ${d.config.guardadoPor}` : ''}.
        Clientes con expediente: {d.resumen.total} · Alto {d.resumen.ALTO} · Medio {d.resumen.MEDIO} · Bajo {d.resumen.BAJO} · Incompletos {d.resumen.incompletos}.
      </p>

      <div style={card}>
        <TextField fullWidth multiline minRows={4} label="Países y jurisdicciones de riesgo (uno por renglón, según la lista de la UIF)" value={paises} onChange={(e) => setPaises(e.target.value)} sx={{ mb: 2 }} />
        {!lineas(paises).length && <Alert severity="warning" sx={{ mb: 2 }}>La lista está vacía: no se detectará el riesgo alto obligatorio por país.</Alert>}
        <TextField fullWidth multiline minRows={3} label="Actividades u ocupaciones de riesgo (una por renglón)" value={actividades} onChange={(e) => setActividades(e.target.value)} />
      </div>

      <div style={card}>
        <strong>Peso de cada factor</strong> <span style={{ fontSize: 13, color: '#555' }}>(0 = no se toma en cuenta)</span>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}>
          <tbody>
            {Object.entries(d.factores).map(([id, [grupo, nombre]]) => (
              <tr key={id}>
                <td style={celda}>{grupo}</td>
                <td style={celda}>{nombre}</td>
                <td style={celda}>
                  <select value={c.pesos[id]} onChange={(e) => setC({ ...c, pesos: { ...c.pesos, [id]: Number(e.target.value) } })}>
                    {[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <TextField size="small" type="number" label="Bajo hasta" value={c.corteBajo} onChange={(e) => setC({ ...c, corteBajo: e.target.value })} />
          <TextField size="small" type="number" label="Medio hasta" value={c.corteMedio} onChange={(e) => setC({ ...c, corteMedio: e.target.value })} />
        </div>
        <p style={{ fontSize: 13, color: '#555' }}>
          Siempre en alto: PEP extranjera, no residente ligado a un país de la lista (Reglas) y coincidencia en listas (criterio propuesto).
          Mínimo medio: PEP mexicana y pago en efectivo o metales (criterio propuesto). Reevaluación: bajo cada 6 meses, medio cada 4, alto cada 3.
        </p>
      </div>
      <Button variant="contained" onClick={guardar}>Guardar versión</Button>
    </>
  );
}
