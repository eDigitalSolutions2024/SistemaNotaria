// src/components/ConsolidadoClientes.jsx
// Consolidado por cliente (todos sus actos), acumulación de 6 meses y alertas
// de perfil transaccional (Fracc. II).
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Button, Chip, LinearProgress, Tab, Tabs, TextField } from '@mui/material';
import { useAuth } from '../auth/AuthContext';
import ListasOficiales from './ListasOficiales';
import RegistroEfectivo from './RegistroEfectivo';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/consolidado`;
const card = { padding: 12, border: '1px solid #eee', borderRadius: 10, background: '#fff', marginBottom: 10 };
const celda = { border: '1px solid #e5e7eb', padding: '6px 8px', textAlign: 'left', fontSize: 13 };

const pesos = (n) => (n || n === 0 ? `$${Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 })}` : '—');
// Las fechas de los actos se guardan sin hora (UTC).
const fecha = (v) => (v ? new Date(v).toLocaleDateString('es-MX', { timeZone: 'UTC' }) : '—');
const fechaHora = (v) => new Date(v).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
const TIPOS = { ACUMULACION: 'Acumulación', PERFIL_EXCEDIDO: 'Monto fuera de perfil', FRECUENCIA_EXCEDIDA: 'Frecuencia fuera de perfil', SIN_PERFIL: 'Perfil incompleto', EVALUACION_PERFIL: 'Evaluación de perfil', EVALUACION_RIESGO: 'Reevaluar riesgo', COINCIDENCIA_LISTA: 'Coincidencia en lista', EFECTIVO_PROHIBIDO: 'Efectivo prohibido', SIN_FORMA_PAGO: 'Falta forma de pago' };
const COLOR_GRADO = { BAJO: 'success', MEDIO: 'warning', ALTO: 'error' };
const ChipGrado = ({ grado }) => <Chip size="small" color={COLOR_GRADO[grado] || 'default'} label={grado ? `Riesgo ${grado.toLowerCase()}` : 'Riesgo sin determinar'} />;
const MOTIVOS = { INICIAL: 'Evaluación inicial', CAMBIO: 'Cambio', REEVALUACION: 'Reevaluación' };

function Riesgo({ riesgo: r, historial }) {
  if (!r) return null;
  return (
    <div style={card}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <strong>Grado de riesgo</strong>
        <ChipGrado grado={r.grado} />
        {!r.completo && <Chip size="small" color="warning" variant="outlined" label={`Evaluación incompleta: falta ${r.faltan.join(', ')}`} />}
        {r.ajusteManual && <Chip size="small" variant="outlined" label={`Ajustado a mano (calculado: ${r.calculado || '—'})`} />}
      </div>
      {r.minimos.length > 0 && <p style={{ margin: '6px 0', fontSize: 13 }}>Grado mínimo por: {r.minimos.join('; ')}.</p>}
      <details style={{ fontSize: 13, marginTop: 6 }}>
        <summary>Factores que lo explican (puntaje {r.puntaje ?? '—'})</summary>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 6 }}>
          <tbody>
            {r.factores.map((f) => (
              <tr key={f.id}><td style={celda}>{f.grupo}</td><td style={celda}>{f.nombre}</td><td style={celda}>{f.detalle}</td><td style={celda}>{['', 'Bajo', 'Medio', 'Alto'][f.valor]}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
      <details style={{ fontSize: 13, marginTop: 6 }}>
        <summary>Historial de grado y perfil ({historial.length})</summary>
        {historial.map((h) => (
          <div key={h._id}>
            {fechaHora(h.createdAt)} · {MOTIVOS[h.motivo]} · {h.grado || 'sin determinar'} · monto mensual {h.perfil?.montoMensual ? pesos(h.perfil.montoMensual) : '—'} · actos al mes {h.perfil?.actosMensuales || '—'} · {h.usuario}{h.nota ? `: ${h.nota}` : ''}
          </div>
        ))}
      </details>
    </div>
  );
}
const ESTADOS = { ABIERTA: 'Abierta', ATENDIDA: 'Atendida', DESCARTADA: 'Descartada', SIN_EFECTO: 'Sin efecto' };
const mensajeError = (e, otro) => e?.response?.data?.message || otro;
// Para que el número del menú se actualice sin esperar.
const avisarMenu = () => window.dispatchEvent(new Event('alertas-actualizadas'));

function TarjetaAlerta({ alerta: a, onCambio, onVerCliente }) {
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const deLista = a.tipo === 'COINCIDENCIA_LISTA';

  const atender = async (accion) => {
    if (!nota.trim()) { setError('Escriba qué se revisó o por qué se descarta.'); return; }
    if (deLista && accion === 'ATENDIDA' && !window.confirm('¿Confirma que es la misma persona? Se anotará en su expediente y quedará como cliente de riesgo alto.')) return;
    setEnviando(true);
    setError('');
    try {
      await axios.post(`${BASE}/alertas/${a._id}/atender`, { accion, nota });
      onCambio();
    } catch (e) {
      setError(mensajeError(e, 'No se pudo guardar.'));
      setEnviando(false);
    }
  };

  const generarAvisos = async () => {
    const aviso = 'Las escrituras de esta alerta quedarán como avisos pendientes en el módulo PLD.'
      + (a.porConfirmar ? ' Atención: se agruparon solo por nombre; confirme que sea la misma persona.' : '') + ' ¿Continuar?';
    if (!window.confirm(aviso)) return;
    setEnviando(true);
    setError('');
    try {
      await axios.post(`${BASE}/alertas/${a._id}/generar-avisos`);
      onCambio();
    } catch (e) {
      setError(mensajeError(e, 'No se pudieron generar los avisos.'));
      setEnviando(false);
    }
  };

  return (
    <div style={{ ...card, borderLeft: `4px solid ${a.estado === 'ABIERTA' ? '#b91c1c' : '#9ca3af'}` }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Chip size="small" label={TIPOS[a.tipo] || a.tipo} />
        <strong>{a.nombre}</strong>
        <Chip size="small" variant="outlined" label={deLista && a.estado === 'ATENDIDA' ? 'Confirmada' : ESTADOS[a.estado] || a.estado} />
        {a.porConfirmar && <Chip size="small" color="warning" label="Agrupado solo por nombre: confirmar" />}
        {onVerCliente && <Button size="small" onClick={() => onVerCliente(a.persona)}>Ver cliente</Button>}
      </div>
      <p style={{ margin: '6px 0' }}>{a.mensaje}</p>
      {deLista && a.coincidencia && (
        <p style={{ margin: '6px 0', fontSize: 13, color: '#555' }}>
          {a.coincidencia.detalle}
          {a.coincidencia.rfc?.length > 0 && <><br />RFC en la lista: {a.coincidencia.rfc.join(', ')}</>}
        </p>
      )}
      <details style={{ fontSize: 12, color: '#555' }}>
        <summary>Historial</summary>
        {(a.historial || []).map((h, i) => (
          <div key={i}>{fechaHora(h.fecha)} · {h.usuario} · {ESTADOS[h.accion] || h.accion.toLowerCase().replace('_', ' ')}{h.accion !== 'GENERADA' && h.accion !== 'REABIERTA' ? `: ${h.nota}` : ''}</div>
        ))}
      </details>
      {a.estado === 'ABIERTA' && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          {a.tipo === 'ACUMULACION' && (
            <Button variant="contained" color="error" size="small" disabled={enviando} onClick={generarAvisos}>Generar avisos pendientes</Button>
          )}
          <TextField size="small" label="Qué se revisó / conclusión" value={nota} onChange={(e) => setNota(e.target.value)} sx={{ flex: 1, minWidth: 240 }} />
          <Button variant="contained" size="small" color={deLista ? 'error' : 'primary'} disabled={enviando} onClick={() => atender('ATENDIDA')}>{deLista ? 'Confirmar coincidencia' : 'Marcar atendida'}</Button>
          {a.tipo !== 'EVALUACION_RIESGO' && a.tipo !== 'EFECTIVO_PROHIBIDO' && <Button variant="outlined" size="small" disabled={enviando} onClick={() => atender('DESCARTADA')}>{deLista ? 'Descartar (es otra persona)' : 'Descartar'}</Button>}
        </div>
      )}
      {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
    </div>
  );
}

function TablaActos({ actos }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff' }}>
        <thead>
          <tr>{['Fecha', 'Tipo', 'Número', 'Acto', 'Rol', 'Abogado', 'Monto', 'Aviso PLD'].map((t) => <th key={t} style={celda}>{t}</th>)}</tr>
        </thead>
        <tbody>
          {actos.map((a) => (
            <tr key={a.key} style={a.cancelado ? { textDecoration: 'line-through', color: '#999' } : undefined}>
              <td style={celda}>{fecha(a.fecha)}</td>
              <td style={celda}>{a.tipo}</td>
              <td style={celda}>{a.control}</td>
              <td style={celda}>{a.tramite}</td>
              <td style={celda}>{a.rol || '—'}</td>
              <td style={celda}>{a.abogado}</td>
              <td style={celda}>{pesos(a.monto)}</td>
              <td style={celda}>{a.avisoEstado ? a.avisoEstado.replace(/_/g, ' ').toLowerCase() : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Detalle({ clave, onVolver }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const cargar = useCallback(() => {
    axios.get(`${BASE}/detalle`, { params: { clave } })
      .then(({ data }) => { setD(data); avisarMenu(); })
      .catch((e) => setError(mensajeError(e, 'No se pudo abrir el cliente.')));
  }, [clave]);
  useEffect(() => { cargar(); }, [cargar]);

  return (
    <>
      <Button size="small" onClick={onVolver} sx={{ ml: 7 }}>← Volver</Button>
      {error && <Alert severity="error">{error}</Alert>}
      {!d && !error && <LinearProgress />}
      {d && (
        <>
          <h3 style={{ marginBottom: 4 }}>{d.persona.nombre}</h3>
          <p style={{ marginTop: 0, color: '#555' }}>
            {d.persona.identificado ? [d.persona.rfc && `RFC ${d.persona.rfc}`, d.persona.curp && `CURP ${d.persona.curp}`].filter(Boolean).join(' · ') : 'Sin RFC ni CURP: agrupado por nombre, confirme que sea la misma persona.'}
          </p>
          <p style={{ ...card, fontSize: 13 }}>
            <strong>Perfil transaccional declarado</strong> (se captura en datos generales)<br />
            Monto máximo al mes: {d.persona.perfil ? pesos(d.persona.perfil) : 'sin declarar'} · Actos al mes: {d.persona.perfilActos || 'sin declarar'}<br />
            Origen de los recursos: {d.persona.origen || 'sin declarar'} · Destino: {d.persona.destino || 'sin declarar'}
          </p>

          <Riesgo riesgo={d.riesgo} historial={d.historialRiesgo || []} />

          {d.alertas.map((a) => <TarjetaAlerta key={`${a._id}-${a.estado}`} alerta={a} onCambio={cargar} />)}

          {d.acumulados.map((v) => (
            <div key={`${v.actividad}-${v.desde}`} style={card}>
              <strong>{v.actividad}</strong>: acumulado {pesos(v.total)} de {pesos(v.umbral)} en {v.actos} acto(s), periodo del {fecha(v.desde)} al {fecha(v.hasta)}.
              <LinearProgress variant="determinate" value={Math.min(100, (v.total / v.umbral) * 100)} sx={{ mt: 1 }} />
            </div>
          ))}

          <h4>Actos y operaciones ({d.actos.length})</h4>
          <TablaActos actos={d.actos} />
          {d.actosOtros > 0 && <Alert severity="info" sx={{ mt: 1 }}>Este cliente tiene además {d.actosOtros} acto(s) con otro abogado. Sí cuentan para la acumulación.</Alert>}

          {d.posibles.length > 0 && (
            <>
              <h4>Posibles actos del mismo cliente (coinciden solo por nombre, no se suman)</h4>
              <TablaActos actos={d.posibles} />
            </>
          )}
        </>
      )}
    </>
  );
}

export default function ConsolidadoClientes() {
  const { user } = useAuth();
  const [pestana, setPestana] = useState('clientes');
  const esAdmin = String(user?.role || '').toUpperCase() === 'ADMIN';
  const [clave, setClave] = useState('');
  const [q, setQ] = useState('');
  const [datos, setDatos] = useState(null);
  const [alertas, setAlertas] = useState(null);
  const [soloAbiertas, setSoloAbiertas] = useState(true);
  const [error, setError] = useState('');
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    if (clave || pestana === 'listas' || pestana === 'efectivo') return undefined;
    let vivo = true;
    const t = setTimeout(async () => {
      setError('');
      try {
        if (pestana === 'clientes') {
          const { data } = await axios.get(BASE, { params: { q } });
          if (vivo) setDatos(data);
          avisarMenu();
        } else {
          const { data } = await axios.get(`${BASE}/alertas`, { params: soloAbiertas ? { estado: 'ABIERTA' } : {} });
          if (vivo) setAlertas(data);
          avisarMenu();
        }
      } catch (e) {
        if (vivo) setError(mensajeError(e, 'No se pudo consultar.'));
      }
    }, 300);
    return () => { vivo = false; clearTimeout(t); };
  }, [pestana, q, soloAbiertas, clave, recarga]);

  if (clave) return <div style={{ padding: 16 }}><Detalle clave={clave} onVolver={() => setClave('')} /></div>;

  return (
    <div style={{ padding: 16 }}>
      <h2 style={{ marginTop: 0 }}>Consolidado y alertas</h2>
      <Tabs value={pestana} onChange={(_, v) => setPestana(v)} sx={{ mb: 2 }}>
        <Tab value="clientes" label="Clientes" />
        <Tab value="alertas" label="Alertas" />
        <Tab value="listas" label="Listas y búsqueda" />
        {esAdmin && <Tab value="efectivo" label="Efectivo y metales" />}
      </Tabs>
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}

      {pestana === 'clientes' && (
        <>
          <TextField size="small" fullWidth label="Buscar por nombre, RFC o CURP" value={q} onChange={(e) => setQ(e.target.value)} sx={{ mb: 2 }} />
          {!datos && !error && <LinearProgress />}
          {datos && datos.total === 0 && <p>No hay clientes.</p>}
          {datos && datos.total > datos.personas.length && <p style={{ color: '#555' }}>Se muestran {datos.personas.length} de {datos.total}. Use el buscador.</p>}
          {datos?.personas.map((p) => (
            <div key={p.clave} style={{ ...card, cursor: 'pointer', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
              role="button" tabIndex={0} onClick={() => setClave(p.clave)} onKeyDown={(e) => e.key === 'Enter' && setClave(p.clave)}>
              <strong style={{ flex: 1, minWidth: 200 }}>{p.nombre}</strong>
              <span style={{ color: '#555', fontSize: 13 }}>{p.rfc || p.curp || 'sin RFC/CURP'}</span>
              <ChipGrado grado={p.grado} />
              <Chip size="small" label={`${p.actos} acto(s)${p.actosOtros ? ` + ${p.actosOtros} de otro abogado` : ''}`} />
              <Chip size="small" variant="outlined" label={pesos(p.total)} />
              {p.alertas > 0 && <Chip size="small" color="error" label={`${p.alertas} alerta(s)`} />}
            </div>
          ))}
        </>
      )}

      {pestana === 'listas' && <ListasOficiales esAdmin={String(user?.role || '').toUpperCase() === 'ADMIN'} />}

      {pestana === 'efectivo' && esAdmin && <RegistroEfectivo />}

      {pestana === 'alertas' && (
        <>
          <label style={{ display: 'inline-flex', gap: 6, marginBottom: 10 }}>
            <input type="checkbox" checked={soloAbiertas} onChange={(e) => setSoloAbiertas(e.target.checked)} /> Solo abiertas
          </label>
          {!alertas && !error && <LinearProgress />}
          {alertas && alertas.length === 0 && <p>No hay alertas.</p>}
          {alertas?.map((a) => (
            <TarjetaAlerta key={`${a._id}-${a.estado}`} alerta={a} onCambio={() => setRecarga((n) => n + 1)} onVerCliente={setClave} />
          ))}
        </>
      )}
    </div>
  );
}
