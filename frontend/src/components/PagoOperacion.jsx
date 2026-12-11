// src/components/PagoOperacion.jsx
// Cómo se pagó el acto de la escritura: formas y montos, aviso de efectivo
// prohibido (art. 32) y declaración para firma (art. 33). Fracc. VI.
// Se guarda con su propio botón, aparte del resto de la ventana.
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Button, LinearProgress } from '@mui/material';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/efectivo/escritura`;
const FORMAS = [['EFECTIVO', 'Efectivo'], ['TRANSFERENCIA', 'Transferencia'], ['CHEQUE', 'Cheque'], ['TARJETA', 'Tarjeta'], ['METALES', 'Metales preciosos'], ['OTRO', 'Otro']];
const campo = { padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: 14 };
const pesos = (n) => `$${Number(n).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const mensajeError = (e, otro) => e?.response?.data?.message || otro;

const desde = (pago) => ({
  categoria: pago?.categoria || '',
  valor: pago?.valor ?? '',
  anticipado: !!pago?.anticipado,
  pagos: (pago?.pagos || []).map((p) => ({ ...p })),
});

export default function PagoOperacion({ escrituraId }) {
  const [datos, setDatos] = useState(null);
  const [form, setForm] = useState(desde(null));
  const [motivo, setMotivo] = useState('');
  const [cambiado, setCambiado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const recibir = useCallback((data) => {
    setDatos(data);
    setForm(desde(data.pago));
    setMotivo('');
    setCambiado(false);
  }, []);

  useEffect(() => {
    if (!escrituraId) return;
    setDatos(null);
    setError('');
    setAviso('');
    axios.get(`${BASE}/${escrituraId}`)
      .then(({ data }) => recibir(data))
      .catch((e) => setError(mensajeError(e, 'No se pudo consultar el pago.')));
  }, [escrituraId, recibir]);

  const cambiar = (x) => { setForm((f) => ({ ...f, ...x })); setCambiado(true); setAviso(''); };
  const cambiarPago = (i, x) => cambiar({ pagos: form.pagos.map((p, n) => (n === i ? { ...p, ...x } : p)) });
  const yaCapturado = !!datos?.pago?.pagos?.length;

  const guardar = async () => {
    setOcupado(true);
    setError('');
    try {
      const { data } = await axios.put(`${BASE}/${escrituraId}`, { ...form, motivo });
      recibir(data);
      setAviso('Pago guardado.');
      window.dispatchEvent(new Event('alertas-actualizadas'));
    } catch (e) {
      setError(mensajeError(e, 'No se pudo guardar el pago.'));
    }
    setOcupado(false);
  };

  const declaracion = async () => {
    setError('');
    try {
      const { data } = await axios.get(`${BASE}/${escrituraId}/declaracion`, { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'declaracion-forma-de-pago.pdf';
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      let mensaje = 'No se pudo generar la declaración.';
      try { mensaje = JSON.parse(await e.response.data.text()).message || mensaje; } catch { /* sin detalle */ }
      setError(mensaje);
    }
  };

  const r = datos?.evaluacion;
  return (
    <div style={{ marginBottom: 12 }}>
      {!datos && !error && <LinearProgress />}
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {datos && (
        <>
          {r.prohibido && <Alert severity="error" sx={{ mb: 1 }}><strong>Pago en efectivo prohibido.</strong> {r.mensajeProhibido} No celebre el acto sin revisarlo.</Alert>}
          {r.faltan.length > 0 && <Alert severity="warning" sx={{ mb: 1 }}>Falta capturar {r.faltan.join(' y ')}.</Alert>}
          {r.identificarEnInstrumento && <Alert severity="info" sx={{ mb: 1 }}>Por su valor, el instrumento debe identificar la forma de pago (art. 33).</Alert>}

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            <label style={{ fontSize: 14 }}>
              Qué se transmite{' '}
              <select style={campo} value={form.categoria} onChange={(e) => cambiar({ categoria: e.target.value })}>
                <option value="">Según el trámite ({datos.categorias[r.categoria]})</option>
                {Object.entries(datos.categorias).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            </label>
            <label style={{ fontSize: 14 }}>
              Precio de la operación{' '}
              <input style={{ ...campo, width: 160 }} type="number" min="0" step="0.01" value={form.valor} onChange={(e) => cambiar({ valor: e.target.value })} />
            </label>
          </div>

          {form.pagos.map((p, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
              <select aria-label="Forma de pago" style={campo} value={p.forma} onChange={(e) => cambiarPago(i, { forma: e.target.value })}>
                <option value="">Forma de pago…</option>
                {FORMAS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
              <input aria-label="Monto" placeholder="Monto" style={{ ...campo, width: 160 }} type="number" min="0" step="0.01" value={p.monto} onChange={(e) => cambiarPago(i, { monto: e.target.value })} />
              <input aria-label="Fecha del pago" title="Fecha del pago" style={campo} type="date" value={p.fecha || ''} onChange={(e) => cambiarPago(i, { fecha: e.target.value })} />
              <Button size="small" color="error" onClick={() => cambiar({ pagos: form.pagos.filter((_, n) => n !== i) })}>Quitar</Button>
            </div>
          ))}
          <Button size="small" onClick={() => cambiar({ pagos: [...form.pagos, { forma: '', monto: '', fecha: '' }] })}>+ Agregar pago</Button>

          <label style={{ display: 'flex', gap: 6, margin: '8px 0', fontSize: 14 }}>
            <input type="checkbox" checked={form.anticipado} onChange={(e) => cambiar({ anticipado: e.target.checked })} />
            Se pagó, total o parcialmente, antes de la firma
          </label>
          {form.pagos.length > 0 && <div style={{ fontSize: 13, color: '#555', marginBottom: 8 }}>Suma de los pagos: {pesos(form.pagos.reduce((s, p) => s + (Number(p.monto) || 0), 0))}</div>}

          {yaCapturado && cambiado && (
            <input style={{ ...campo, width: '100%', marginBottom: 8 }} placeholder="Motivo del cambio (obligatorio)" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <Button variant="contained" size="small" disabled={!cambiado || ocupado} onClick={guardar}>Guardar pago</Button>
            <Button variant="outlined" size="small" disabled={cambiado || !yaCapturado || r.prohibido} onClick={declaracion}>Declaración para firma (PDF)</Button>
            {aviso && <span style={{ fontSize: 13, color: '#15803d' }}>{aviso}</span>}
            {cambiado && <span style={{ fontSize: 13, color: '#b45309' }}>Sin guardar</span>}
          </div>
        </>
      )}
    </div>
  );
}
