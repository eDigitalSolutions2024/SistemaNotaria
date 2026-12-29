// src/components/PagoOperacion.jsx
// Cómo se pagó el acto de la escritura: formas y montos, aviso de efectivo
// prohibido (art. 32) y declaración para firma (art. 33). Fracc. VI.
// Se guarda con su propio botón, aparte del resto de la ventana.
import React, { useCallback, useEffect, useState } from 'react';
import { Flotante } from './ui/flotantes';
import TextoLegal from './ui/TextoLegal';
import Selector from './ui/Selector';
import Boton from './ui/Boton';
import Calendario from './ui/Calendario';
import axios from 'axios';
import { Alert, LinearProgress } from '@mui/material';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/efectivo/escritura`;
const FORMAS = [['EFECTIVO', 'Efectivo'], ['TRANSFERENCIA', 'Transferencia'], ['CHEQUE', 'Cheque'], ['TARJETA', 'Tarjeta'], ['METALES', 'Metales preciosos'], ['OTRO', 'Otro']];
const campo = { height: 38, padding: '0 10px', border: '1px solid var(--t52)', borderRadius: 9, fontSize: 14, boxSizing: 'border-box' };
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
          {r.prohibido && <Alert severity="error" sx={{ mb: 1 }}><strong>Pago en efectivo prohibido.</strong> <TextoLegal texto={r.mensajeProhibido} /> No celebre el acto sin revisarlo.</Alert>}
          {r.faltan.length > 0 && <Alert severity="warning" sx={{ mb: 1 }}>Falta capturar {r.faltan.join(' y ')}.</Alert>}
          {r.identificarEnInstrumento && <Alert severity="info" sx={{ mb: 1 }}><TextoLegal texto="Por su valor, el instrumento debe identificar la forma de pago (art. 33)." /></Alert>}

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 8 }}>
            <Selector
              label="Qué se transmite"
              value={form.categoria}
              disabled={!datos.puedeCambiarCategoria}
              opciones={[
                { valor: '', texto: `Según el trámite (${datos.categorias[r.categoria]})` },
                ...Object.entries(datos.categorias).map(([valor, texto]) => ({ valor, texto })),
              ]}
              onChange={(v) => cambiar({ categoria: v })}
              sx={{ minWidth: 340 }}
            />
            <label style={{ fontSize: 14 }}>
              Precio de la operación{' '}
              <input style={{ ...campo, width: 160 }} type="number" min="0" step="0.01" value={form.valor} onChange={(e) => cambiar({ valor: e.target.value })} />
            </label>
          </div>

          {form.pagos.map((p, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 6 }}>
              <Selector
                label="Forma de pago"
                placeholder="Forma de pago"
                value={p.forma}
                opciones={FORMAS.map(([valor, texto]) => ({ valor, texto }))}
                onChange={(v) => cambiarPago(i, { forma: v })}
              />
              <input aria-label="Monto" placeholder="Monto" style={{ ...campo, width: 160 }} type="number" min="0" step="0.01" value={p.monto} onChange={(e) => cambiarPago(i, { monto: e.target.value })} />
              <Calendario nombre="Fecha del pago" label="Fecha del pago" escribir value={p.fecha || ''} onChange={(v) => cambiarPago(i, { fecha: v })} sx={{ width: 170 }} />
              <Boton tipo="peligro" grande onClick={() => cambiar({ pagos: form.pagos.filter((_, n) => n !== i) })}>Quitar</Boton>
            </div>
          ))}
          <div><Boton onClick={() => cambiar({ pagos: [...form.pagos, { forma: '', monto: '', fecha: '' }] })}>+ Agregar pago</Boton></div>

          <label style={{ display: 'flex', gap: 6, margin: '8px 0', fontSize: 14 }}>
            <input type="checkbox" checked={form.anticipado} onChange={(e) => cambiar({ anticipado: e.target.checked })} />
            Se pagó, total o parcialmente, antes de la firma
          </label>
          {form.pagos.length > 0 && <div style={{ fontSize: 13, color: 'var(--t53)', marginBottom: 8 }}>Suma de los pagos: {pesos(form.pagos.reduce((s, p) => s + (Number(p.monto) || 0), 0))}</div>}

          {yaCapturado && cambiado && (
            <input style={{ ...campo, width: '100%', marginBottom: 8 }} placeholder="Motivo del cambio (obligatorio)" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <Boton tipo="primario" disabled={!cambiado || ocupado} onClick={guardar}>Guardar pago</Boton>
            <Boton tipo="borde" disabled={cambiado || !yaCapturado || r.prohibido} onClick={declaracion}>Declaración para firma (PDF)</Boton>
            <Flotante mensaje={aviso} />
            {cambiado && <span style={{ fontSize: 13, color: '#b45309' }}>Sin guardar</span>}
          </div>
        </>
      )}
    </div>
  );
}
