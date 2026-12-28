// src/components/MetodologiaRiesgos.jsx
// Fracc. III: metodología de evaluación de riesgos de la notaría (admin).
import React, { useCallback, useEffect, useState } from 'react';
import AssessmentIcon from '@mui/icons-material/Assessment';
import axios from 'axios';
import { LinearProgress, Switch } from '@mui/material';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import GroupsIcon from '@mui/icons-material/Groups';
import AddIcon from '@mui/icons-material/Add';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import SaveIcon from '@mui/icons-material/Save';
import ModeloClientes from './ModeloClientes';
import Boton from './ui/Boton';
import CampoTexto from './ui/CampoTexto';
import Cifra from './ui/Cifra';
import ArticuloLegal from './ui/ArticuloLegal';
import BarraNivel from './ui/BarraNivel';
import { Flotante } from './ui/flotantes';
import Encabezado from './ui/Encabezado';
import Nivel from './ui/Nivel';
import Nota from './ui/Nota';
import Segmentos from './ui/Segmentos';
import SelectorMultiple from './ui/SelectorMultiple';
import Tarjeta from './ui/Tarjeta';
import useAltoDisponible from './ui/useAltoDisponible';
import usePreferencia from './ui/usePreferencia';
import useDireccion from './ui/useDireccion';
import { confirmar } from './ui/dialogos';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/metodologia`;
const fecha = (v) => (v ? new Date(v).toLocaleDateString('es-MX') : '—');
const pesos = (n) => `$${Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })}`;
const mensajeError = (e, otro) => e?.response?.data?.message || otro;
const tono = (nivel) => (nivel || '').toLowerCase();
const VALORES = [
  { valor: 1, texto: '1 Bajo', tono: 'bajo' },
  { valor: 2, texto: '2 Medio', tono: 'medio' },
  { valor: 3, texto: '3 Alto', tono: 'alto' },
];

const SECCIONES = ['resumen', 'elementos', 'mitigantes', 'documento', 'versiones'];
const PESTANAS = [
  { id: 'notaria', texto: 'Riesgo de la notaría', Icono: AccountBalanceIcon },
  { id: 'clientes', texto: 'Modelo por cliente', Icono: GroupsIcon },
];
const DETALLE = {
  notaria: 'Qué tan expuesta está la notaría al lavado de dinero y qué hace para reducirlo.',
  clientes: 'Cómo califica el sistema el riesgo de cada cliente.',
};

export default function MetodologiaRiesgos() {
  const [pestana, setPestana] = usePreferencia('metodologia.pestana', 'notaria', ['notaria', 'clientes']);
  const [refPantalla, alto] = useAltoDisponible(18, 560);
  const anim = useDireccion(pestana === 'notaria' ? 0 : 1);
  return (
    <div ref={refPantalla} className="ui-pantalla ui-llena" style={{ height: alto }}>
      <Encabezado titulo="Metodología de riesgos" Icono={AssessmentIcon} detalle={DETALLE[pestana]} pestanas={PESTANAS} activa={pestana} onCambiar={setPestana} />
      <div key={pestana} className={`ui-cuerpo ${anim}`}>
        {pestana === 'notaria' ? <RiesgoNotaria /> : <ModeloClientes />}
      </div>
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
  const [seccion, setSeccion] = usePreferencia('metodologia.seccion', 'resumen', SECCIONES);
  const anim = useDireccion(SECCIONES.indexOf(seccion));
  const [elegido, setElegido] = useState(null);
  const [iMit, setIMit] = useState(0);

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
    setAviso('');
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
  const aprobar = async () => {
    if (!await confirmar('La versión quedará aprobada a su nombre y ya no podrá modificarse. ¿Continuar?')) return;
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

  if (!d || !p) return error ? <Nota tono="error">{error}</Nota> : <LinearProgress />;
  const r = d.resultado;
  const total = p.elementos.reduce((s, e) => s + Number(e.peso || 0), 0);
  const pesosMal = Math.abs(total - 100) > 0.01;
  const calculo = (id) => r.elementos.find((x) => x.id === id);
  const actual = p.elementos.find((e) => e.id === elegido) || p.elementos[0];
  const calc = actual && calculo(actual.id);
  const mit = p.mitigantes[iMit];
  const todos = p.elementos.map((x) => x.id);
  const aplicados = p.mitigantes.filter((m) => m.aplicado).length;

  const agregarMitigante = () => {
    setIMit(p.mitigantes.length);
    editar({ ...p, mitigantes: [...p.mitigantes, { nombre: 'Nuevo mitigante', efecto: 0, aplicado: false, elementos: [], evidencia: '' }] });
  };

  return (
    <div className="ui-bloque">
      <Flotante mensaje={aviso} />
      <Segmentos label="Sección" value={seccion} onChange={setSeccion} opciones={[
        { valor: 'resumen', texto: 'Resumen' },
        { valor: 'elementos', texto: 'Elementos de riesgo', conteo: p.elementos.length },
        { valor: 'mitigantes', texto: 'Mitigantes', conteo: `${aplicados}/${p.mitigantes.length}` },
        { valor: 'documento', texto: 'Procedimiento y observaciones' },
        { valor: 'versiones', texto: 'Versiones aprobadas', conteo: d.versiones.length },
      ]} />

      <div key={seccion} className={`ui-interior ${anim}`}>
        {error && <Nota tono="error">{error}</Nota>}
        

        {seccion === 'resumen' && (
          <>
            {d.revisionVencida && <Nota tono="error">La metodología tiene más de 12 meses: toca revisarla y aprobar una nueva versión.</Nota>}
            {!r.historiaCompleta && <Nota tono="alerta">Todavía no hay 12 meses completos de operaciones: es una metodología inicial.</Nota>}
            <div className="ui-cifras">
              <Cifra nombre="1. Riesgo inherente" tono={tono(r.nivelInherente)} valor={r.nivelInherente || 'Sin datos'} barra={{ valor: r.inherente, nivel: r.nivelInherente }} detalle={`${r.inherente ?? '—'} de 3 · el riesgo antes de aplicar controles`} />
              <Cifra nombre="2. Mitigación" tono="azul" valor={`${r.mitigacion} %`} detalle={`Lo que reducen los ${aplicados} mitigantes aplicados`} />
              <Cifra nombre="3. Riesgo residual" tono={tono(r.nivelResidual)} valor={r.nivelResidual || 'Sin datos'} barra={{ valor: r.residual, nivel: r.nivelResidual }} detalle={`${r.residual ?? '—'} de 3 · el riesgo que queda`} />
            </div>
            <Nota>
              Últimos 12 meses: {r.totales.actos} actos vulnerables · {r.totales.clientes} clientes · {pesos(r.totales.monto)}
              {r.totales.sinClasificar > 0 && ` · ${r.totales.sinClasificar} actos no vulnerables, fuera del cálculo`}
            </Nota>
            <div className="ui-table-wrap">
              <table className="ui-table ui-holgada">
                <colgroup><col /><col style={{ width: 90 }} /><col style={{ width: 170 }} /><col style={{ width: 120 }} /><col style={{ width: 170 }} /></colgroup>
                <thead><tr><th>Elemento</th><th>Peso</th><th>Inherente</th><th>Mitigación</th><th>Residual</th></tr></thead>
                <tbody>
                  {p.elementos.map((e) => {
                    const c = calculo(e.id);
                    const abrir = () => { setElegido(e.id); setSeccion('elementos'); };
                    return (
                      <tr key={e.id} className="clic" tabIndex={0} title="Ver detalle" onClick={abrir} onKeyDown={(ev) => ev.key === 'Enter' && abrir()}>
                        <td><strong>{e.nombre}</strong></td>
                        <td>{e.peso} %</td>
                        <td><span className="ui-con-barra"><Nivel nivel={c.nivel} valor={c.valor} /><BarraNivel nivel={c.nivel} valor={c.valor} /></span></td>
                        <td>{c.mitigacion} %</td>
                        <td><span className="ui-con-barra"><Nivel nivel={c.nivelResidual} valor={c.residual} /><BarraNivel nivel={c.nivelResidual} valor={c.residual} /></span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Nota>Los valores y pesos iniciales son una propuesta. Deben ser revisados y aprobados por la notaría y describirse en su Manual de Políticas Internas.</Nota>
          </>
        )}

        {seccion === 'elementos' && actual && (
          <div className="ui-maestro">
            <div className="ui-lista">
              {p.elementos.map((e) => (
                <button key={e.id} type="button" className={`ui-item${e.id === actual.id ? ' activa' : ''}`} onClick={() => setElegido(e.id)}>
                  <strong>{e.nombre}</strong>
                  <span>Peso {e.peso} % <Nivel nivel={calculo(e.id).nivelResidual} /></span>
                </button>
              ))}
            </div>
            <Tarjeta key={actual.id} className="anim-subseccion" data-sin-mayusculas>
              <div className="ui-fila">
                <CampoTexto label="Peso %" type="number" value={actual.peso} onChange={(v) => elemento(actual.id, { peso: v })} sx={{ width: 110 }} />
                <span className="ui-conteo">Inherente</span><span className="ui-con-barra"><Nivel nivel={calc.nivel} valor={calc.valor} /><BarraNivel nivel={calc.nivel} valor={calc.valor} /></span>
                <span className="ui-conteo">Con mitigantes ({calc.mitigacion} %)</span><span className="ui-con-barra"><Nivel nivel={calc.nivelResidual} valor={calc.residual} /><BarraNivel nivel={calc.nivelResidual} valor={calc.residual} /></span>
              </div>
              {calc.total > 0 && calc.sinDato > 0 && <Nota tono="alerta">{calc.sinDato} de {calc.total} actos sin este dato capturado.</Nota>}
              <div className="ui-table-wrap" style={{ flex: '0 0 auto' }}>
                <table className="ui-table" style={{ minWidth: 520 }}>
                  <colgroup><col /><col style={{ width: 300 }} /><col style={{ width: 80 }} /></colgroup>
                  <thead><tr><th>Indicador</th><th>Valor de riesgo</th><th>Actos</th></tr></thead>
                  <tbody>
                    {actual.indicadores.map((i) => (
                      <tr key={i.id}>
                        <td>{i.nombre} {i.delito && <ArticuloLegal numero={i.delito} indicador={i.id} />}</td>
                        <td>
                          <Segmentos label={`Valor de ${i.nombre}`} value={i.valor} opciones={VALORES}
                            onChange={(v) => elemento(actual.id, { indicadores: actual.indicadores.map((x) => (x.id === i.id ? { ...x, valor: v } : x)) })} />
                        </td>
                        <td>{calc.indicadores.find((x) => x.id === i.id)?.actos || 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <CampoTexto label="Cómo se relaciona con lavado de dinero o financiamiento al terrorismo" renglones={3}
                value={actual.relacion} onChange={(v) => elemento(actual.id, { relacion: v })} />
              <CampoTexto label="Por qué este peso y estos valores" renglones={3}
                value={actual.justificacion || ''} onChange={(v) => elemento(actual.id, { justificacion: v })} />
            </Tarjeta>
          </div>
        )}

        {seccion === 'mitigantes' && (
          <>
            <Nota>Active solo los que la notaría realmente aplica y describa cómo. Cada uno reduce los elementos señalados, máximo 50 % por elemento.</Nota>
            <div className="ui-maestro">
              <div className="ui-lista">
                {p.mitigantes.map((m, i) => (
                  <button key={i} type="button" className={`ui-item${i === iMit ? ' activa' : ''}`} onClick={() => setIMit(i)}>
                    <strong>{m.nombre}</strong>
                    <span><span key={String(m.aplicado)} className={`ui-estado ui-cambia${m.aplicado ? ' si' : ''}`}>{m.aplicado ? 'Se aplica' : 'No se aplica'}</span> Reduce {m.efecto} %</span>
                  </button>
                ))}
                <Boton tipo="borde" startIcon={<AddIcon />} onClick={agregarMitigante}>Agregar mitigante</Boton>
              </div>
              {mit && (
                <Tarjeta key={iMit} className="anim-subseccion" data-sin-mayusculas>
                  <label className="ui-fila" style={{ alignItems: 'center', gap: 4, fontWeight: 600, cursor: 'pointer' }}>
                    <Switch checked={mit.aplicado} onChange={(ev) => mitigante(iMit, { aplicado: ev.target.checked })} />
                    La notaría aplica este mitigante
                  </label>
                  <div className="ui-fila">
                    <CampoTexto label="Nombre" value={mit.nombre} onChange={(v) => mitigante(iMit, { nombre: v })} sx={{ flex: 1, minWidth: 220 }} />
                    <CampoTexto label="Reduce %" type="number" value={mit.efecto} onChange={(v) => mitigante(iMit, { efecto: v })} sx={{ width: 110 }} />
                  </div>
                  <SelectorMultiple
                    label="Actúa sobre" textoVacio="Ningún elemento" values={mit.elementos || todos}
                    opciones={p.elementos.map((e) => ({ valor: e.id, texto: e.nombre }))}
                    onToggle={(id) => {
                      const lista = mit.elementos || todos;
                      mitigante(iMit, { elementos: lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id] });
                    }}
                  />
                  <CampoTexto label="Cómo se aplica y con qué se comprueba" renglones={4} value={mit.evidencia || ''} onChange={(v) => mitigante(iMit, { evidencia: v })} />
                </Tarjeta>
              )}
            </div>
          </>
        )}

        {seccion === 'documento' && (
          <Tarjeta>
            <CampoTexto label="Procedimiento: cómo se identifica, mide, mitiga y revisa el riesgo" data-sin-mayusculas renglones={8}
              value={p.procedimiento || ''} onChange={(v) => editar({ ...p, procedimiento: v })} />
            <CampoTexto label="Observaciones y medidas a tomar" renglones={5} value={obs} onChange={(v) => { setObs(v); setCambios(true); }} />
          </Tarjeta>
        )}

        {seccion === 'versiones' && (
          <>
            {d.revisarAntesDe && <Nota>Revisar a más tardar el {fecha(d.revisarAntesDe)}.</Nota>}
            <div className="ui-table-wrap">
              <table className="ui-table ui-bitacora">
                <colgroup><col style={{ width: 130 }} /><col /><col style={{ width: 160 }} /><col style={{ width: 180 }} /><col style={{ width: 120 }} /></colgroup>
                <thead><tr><th>Versión</th><th>Aprobada por</th><th>Fecha</th><th>Riesgo residual</th><th></th></tr></thead>
                <tbody>
                  {d.versiones.map((v) => (
                    <tr key={v.version}>
                      <td><strong>Versión {v.version}</strong></td>
                      <td>{v.aprobadoPor}</td>
                      <td>{fecha(v.fechaAprobacion)}</td>
                      <td><Nivel nivel={v.resultado?.nivelResidual} valor={v.resultado?.residual} /></td>
                      <td><Boton tipo="borde" startIcon={<PictureAsPdfIcon />} onClick={() => descargar(v.version)}>PDF</Boton></td>
                    </tr>
                  ))}
                  {!d.versiones.length && <tr className="vacio"><td colSpan={5}>Todavía no hay versiones aprobadas.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {pesosMal && <Nota tono="alerta">Los pesos suman {total}; deben sumar 100 para aprobar.</Nota>}
      <div className="ui-acciones">
        <span className="ui-conteo">
          <strong>Versión {d.borrador.version} (borrador)</strong>
          {cambios ? ' · Hay cambios sin guardar; las cifras corresponden a lo último guardado.' : d.borrador.guardado ? ' · Guardado.' : ' · Guarde el borrador para poder aprobarlo.'}
        </span>
        <Boton tipo="borde" startIcon={<PictureAsPdfIcon />} onClick={() => descargar(d.borrador.version)} disabled={cambios}>PDF del borrador</Boton>
        <Boton tipo="primario" startIcon={<SaveIcon />} onClick={guardar} ocupado={ocupado} listo={aviso === 'Borrador guardado.'}>Guardar borrador</Boton>
        <Boton tipo="exito" startIcon={<CheckCircleIcon />} onClick={aprobar} listo={aviso === 'Versión aprobada.'} disabled={ocupado || cambios || !d.borrador.guardado}>Aprobar versión</Boton>
      </div>
    </div>
  );
}
