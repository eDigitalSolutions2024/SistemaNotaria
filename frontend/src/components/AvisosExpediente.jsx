// src/components/AvisosExpediente.jsx
// Avisos PLD del cliente (XML, acuse e historial) y avisos de 24 horas (estos, solo administrador).
// Sin clienteId muestra todos los avisos de 24 horas.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flotante } from './ui/flotantes';
import axios from 'axios';
import { LinearProgress } from '@mui/material';
import PresentacionAviso from './pld/PresentacionAviso';
import Boton from './ui/Boton';
import Buscador from './ui/Buscador';
import LimpiarFiltros from './ui/LimpiarFiltros';
import coincide from './ui/coincide';
import CampoTexto from './ui/CampoTexto';
import Nota from './ui/Nota';
import Segmentos from './ui/Segmentos';
import Selector from './ui/Selector';
import Tarjeta from './ui/Tarjeta';
import TarjetaRevision from './ui/TarjetaRevision';
import './ui/base.css';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/avisos-expediente`;
const ESTADOS = { PENDIENTE: 'Pendiente', PENDIENTE_DECLARANOT: 'Pendiente DeclaraNOT', LISTO: 'Listo', XML_GENERADO: 'XML generado', RECHAZADO_SPPLD: 'Rechazado', PRESENTADO: 'Presentado', CANCELADO: 'Cancelado', DESCARTADO: 'Descartado' };
const fecha = (v) => (v ? new Date(v).toLocaleDateString('es-MX', { timeZone: 'UTC' }) : '—');
const fechaHora = (v) => (v ? new Date(v).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const mensajeError = async (e) => {
  let data = e?.response?.data;
  if (data instanceof Blob) { try { data = JSON.parse(await data.text()); } catch { data = null; } }
  return data?.message || 'No se pudo completar.';
};

export default function AvisosExpediente({ clienteId }) {
  const [datos, setDatos] = useState(null);
  const enviandoRef = useRef(false); // evita guardar dos veces
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [abierto, setAbierto] = useState(null); // aviso cuyo XML/acuse/historial se está viendo
  const [estado, setEstado] = useState('');
  const [q, setQ] = useState('');

  const cargar = useCallback(() => {
    axios.get(clienteId ? `${BASE}/cliente/${clienteId}` : `${BASE}/urgentes`)
      .then(({ data }) => setDatos(data))
      .catch(async (e) => setError(await mensajeError(e)));
  }, [clienteId]);
  useEffect(() => { setDatos(null); setError(''); cargar(); }, [cargar]);

  const descargar = async (ruta, nombre) => {
    setError('');
    try {
      const { data } = await axios.get(`${BASE}${ruta}`, { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(await mensajeError(e));
    }
  };

  const enviar = async (ruta, cuerpo, listo) => {
    if (enviandoRef.current) return false;
    enviandoRef.current = true;
    setError('');
    setAviso('');
    try {
      await axios.post(`${BASE}${ruta}`, cuerpo);
      setAviso(listo);
      cargar();
      return true;
    } catch (e) {
      setError(await mensajeError(e));
      return false;
    } finally {
      enviandoRef.current = false;
    }
  };

  if (!datos) return error ? <Nota tono="error">{error}</Nota> : <LinearProgress />;

  const urgentes = datos.urgentes || [];
  const visibles = urgentes.filter((u) => (!estado || u.estado === estado)
    && (!q || coincide(q, u.clienteNombre, u.motivo, u.descripcion, u.numeroControl ?? '', u.folio, ESTADOS[u.estado], fechaHora(u.conocidoEn), fechaHora(u.venceEn))));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {error && <Nota tono="error">{error}</Nota>}
      <Flotante mensaje={aviso} />
      <Nota>Información reservada: no la comente con el cliente. El sistema guarda los archivos, pero el envío se hace en el portal del SAT.</Nota>

      {clienteId && (
        <Tarjeta titulo="Avisos de las escrituras del cliente">
          {!datos.avisos.length && <span className="ui-conteo">Este cliente no tiene avisos.</span>}
          {!!datos.avisos.length && (
            <div className="ui-table-wrap">
              <table className="ui-table ui-libre" style={{ minWidth: 700 }}>
                <thead><tr>{['Escritura', 'Acto', 'Estado', 'Vence', 'XML', 'Acuse', 'Folio'].map((t) => <th key={t}>{t}</th>)}</tr></thead>
                <tbody>
                  {datos.avisos.map((a) => (
                    <tr key={a._id}>
                      <td><strong>{a.numeroControl}</strong>{a.tipoAviso === 'MODIFICATORIO' ? ' (modificatorio)' : ''}</td>
                      <td>{a.actividad || '—'}</td>
                      <td><span className="ui-accion">{ESTADOS[a.estado] || a.estado}</span></td>
                      <td>{fecha(a.fechaVencimiento)}</td>
                      <td>
                        {a.portal === 'DECLARANOT' && 'No aplica'}
                        {a.portal === 'SPPLD' && <Boton tipo="suave" onClick={() => setAbierto(a)}>{a.versiones.length ? 'Abrir' : 'Generar XML'}</Boton>}
                        {a.versiones.map((v) => <Boton key={v.version} tipo="borde" onClick={() => descargar(`/xml/${a._id}/${v.version}`, `escritura-${a.numeroControl}-v${v.version}.xml`)}>v{v.version}</Boton>)}
                      </td>
                      <td>
                        {a.tieneAcuse && <Boton tipo="borde" onClick={() => descargar(`/acuse/${a._id}`, `acuse-${a.numeroControl}.pdf`)}>Descargar</Boton>}
                        {!a.tieneAcuse && a.estado === 'PENDIENTE_DECLARANOT' && datos.puede24h && (
                          <Acuse onEnviar={(fd) => enviar(`/acuse/${a._id}`, fd, 'Acuse guardado.')} />
                        )}
                        {!a.portal && 'Sin clasificar'}
                        {!a.tieneAcuse && a.portal === 'SPPLD' && <Boton tipo="suave" onClick={() => setAbierto({ ...a, paso: 'acuse' })}>Registrar</Boton>}
                      </td>
                      <td>{a.folio || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Tarjeta>
      )}

      {datos.puede24h !== false && (
      <Tarjeta titulo="Avisos de 24 horas">
        {!!urgentes.length && (
          <div className="ui-fila" style={{ alignItems: 'center' }}>
            <Buscador placeholder="Ej. Juan Pérez, escritura 48, folio…" value={q} onChange={setQ} sx={{ flex: 1, minWidth: 220 }} />
            <Segmentos label="Estado del aviso" value={estado} onChange={setEstado} opciones={[['', 'Todos'], ['PENDIENTE', 'Pendientes'], ['PRESENTADO', 'Presentados'], ['DESCARTADO', 'Descartados']]
              .map(([valor, texto]) => ({ valor, texto, conteo: urgentes.filter((u) => !valor || u.estado === valor).length }))} />
            <LimpiarFiltros activo={!!(estado || q)} onClick={() => { setEstado(''); setQ(''); }} />
          </div>
        )}
        {!urgentes.length && <span className="ui-conteo">No hay avisos de 24 horas.{!clienteId && ' Se registran desde el expediente del cliente, pestaña «Avisos PLD».'}</span>}
        {!!urgentes.length && !visibles.length && <span className="ui-conteo">Ningún aviso coincide con los filtros.</span>}
        {visibles.map((a) => <Urgente key={a._id} a={a} conCliente={!clienteId} descargar={descargar} enviar={enviar} />)}
        {clienteId && <Nuevo datos={datos} onCrear={(x) => enviar('/urgentes', { ...x, clienteId }, 'Aviso de 24 horas registrado.')} />}
      </Tarjeta>
      )}
      {abierto && (
        <PresentacionAviso
          avisoId={abierto._id}
          titulo={`Aviso de la escritura ${abierto.numeroControl}`}
          pasoInicial={abierto.paso}
          onClose={() => { setAbierto(null); cargar(); }}
        />
      )}
    </div>
  );
}

// Folio + PDF (y XML opcional) para dejar constancia de lo presentado.
function Acuse({ onEnviar, conXML }) {
  const [folio, setFolio] = useState('');
  const [pdf, setPdf] = useState(null);
  const [xml, setXml] = useState(null);
  const guardar = () => {
    const fd = new FormData();
    fd.append('folio', folio);
    if (pdf) fd.append('acuse', pdf);
    if (xml) fd.append('xml', xml);
    onEnviar(fd);
  };
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <CampoTexto label="Folio del acuse" value={folio} onChange={setFolio} />
      <label style={{ fontSize: 12 }}>Acuse (PDF) <input type="file" accept="application/pdf" onChange={(e) => setPdf(e.target.files?.[0] || null)} /></label>
      {conXML && <label style={{ fontSize: 12 }}>XML enviado (opcional) <input type="file" accept=".xml" onChange={(e) => setXml(e.target.files?.[0] || null)} /></label>}
      <Boton disabled={!folio || !pdf} onClick={guardar}>Guardar acuse</Boton>
    </div>
  );
}

function Urgente({ a, conCliente, descargar, enviar }) {
  const [nota, setNota] = useState('');
  const horas = (new Date(a.venceEn) - Date.now()) / 3600000;
  const pendiente = a.estado === 'PENDIENTE';
  const tarde = a.presentadoEn && new Date(a.presentadoEn) > new Date(a.venceEn);
  return (
    <TarjetaRevision
      tono={pendiente ? 'rojo' : ''}
      etiquetas={[
        { texto: ESTADOS[a.estado], clase: `ui-estado${a.estado === 'PRESENTADO' ? ' si' : ''}` },
        pendiente && { texto: horas > 0 ? `Quedan ${Math.floor(horas)} h` : 'PLAZO VENCIDO', clase: 'ui-accion alerta' },
        tarde && { texto: 'Presentado fuera de plazo', clase: 'ui-accion alerta' },
      ]}
      datos={[['Conocido', fechaHora(a.conocidoEn)], ['Vence', fechaHora(a.venceEn)], ['Folio', a.folio]]}
      acciones={(
        <>
          <div className="ui-fila">
            {(a.tieneXML || pendiente) && <Boton tipo="borde" onClick={() => descargar(`/urgentes/${a._id}/xml`, 'aviso-24h.xml')}>{a.tieneXML ? 'Descargar XML' : 'Generar XML'}</Boton>}
            {a.tieneAcuse && <Boton tipo="borde" onClick={() => descargar(`/urgentes/${a._id}/acuse`, 'acuse-24h.pdf')}>Descargar acuse</Boton>}
          </div>
          {pendiente && (
            <>
              <Acuse conXML onEnviar={(fd) => enviar(`/urgentes/${a._id}/presentar`, fd, 'Aviso marcado como presentado.')} />
              <div className="ui-fila" style={{ alignItems: 'flex-end' }}>
                <CampoTexto label="Si no procede, escriba por qué" value={nota} onChange={setNota} sx={{ flex: 1, minWidth: 240 }} />
                <Boton tipo="borde" grande disabled={!nota.trim()} onClick={() => enviar(`/urgentes/${a._id}/descartar`, { nota }, 'Aviso descartado; queda en el historial.')}>Descartar</Boton>
              </div>
            </>
          )}
        </>
      )}
    >
      <p>
        {conCliente && <strong className="ui-may">{a.clienteNombre} · </strong>}
        {a.motivo}{a.numeroControl != null ? ` · Escritura ${a.numeroControl}` : ''}
      </p>
      <p className="ui-conteo">{a.descripcion}</p>
    </TarjetaRevision>
  );
}

const VACIO = { motivo: '', numeroControl: '', conocidoEn: '', descripcion: '' };

function Nuevo({ datos, onCrear }) {
  const [abierto, setAbierto] = useState(false);
  const [x, setX] = useState(VACIO);
  const cambiar = (c) => setX((v) => ({ ...v, ...c }));
  if (!abierto) return <div className="ui-acciones"><Boton tipo="peligro" onClick={() => setAbierto(true)}>Nuevo aviso de 24 horas</Boton></div>;
  const guardar = async () => {
    // datetime-local está en la hora de la computadora
    if (await onCrear({ ...x, conocidoEn: new Date(x.conocidoEn).toISOString() })) { setX(VACIO); setAbierto(false); }
  };
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <Selector label="Motivo" placeholder="Elija…" value={x.motivo} onChange={(v) => cambiar({ motivo: v })}
        opciones={Object.entries(datos.motivos).map(([valor, texto]) => ({ valor, texto }))} />
      <Selector label="Escritura relacionada (si la hay)" textoVacio="Ninguna" value={x.numeroControl} onChange={(v) => cambiar({ numeroControl: v })}
        opciones={datos.escrituras.map((e) => ({ valor: e.numeroControl, texto: `${e.numeroControl} · ${e.tramite}` }))} />
      <CampoTexto label="¿Cuándo se conoció?" type="datetime-local" value={x.conocidoEn} onChange={(v) => cambiar({ conocidoEn: v })} />
      <CampoTexto label="Qué se detectó" renglones={3} value={x.descripcion} onChange={(v) => cambiar({ descripcion: v })} inputProps={{ maxLength: 3000, 'aria-label': 'Qué se detectó' }} />
      <div className="ui-fila">
        <Boton tipo="peligro" disabled={!x.motivo || !x.conocidoEn || !x.descripcion.trim()} onClick={guardar}>Registrar</Boton>
        <Boton tipo="borde" onClick={() => setAbierto(false)}>Cancelar</Boton>
      </div>
    </div>
  );
}
