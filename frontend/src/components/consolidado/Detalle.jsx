// Ficha de un cliente del consolidado.
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { LinearProgress } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import BarraNivel from '../ui/BarraNivel';
import Boton from '../ui/Boton';
import Buscador from '../ui/Buscador';
import TablaFija from '../ui/TablaFija';
import coincide from '../ui/coincide';
import DescriptionIcon from '@mui/icons-material/Description';
import HistorialGrado from './HistorialGrado';
import Nivel from '../ui/Nivel';
import Nota from '../ui/Nota';
import Segmentos from '../ui/Segmentos';
import Tarjeta from '../ui/Tarjeta';
import useDireccion from '../ui/useDireccion';
import TablaAlertas from './TablaAlertas';
import { BASE, avisarMenu, fecha, mensajeError, pesos } from './comun';

const SECCIONES = ['riesgo', 'perfil', 'tramites', 'alertas', 'actos', 'historial'];
const formas = (f) => (f?.length ? f.join(', ').toLowerCase() : '—');
function Tabla({ titulos, children, min = 700 }) {
  return (
    <div className="ui-table-wrap">
      <table className="ui-table ui-libre" style={{ minWidth: min }}>
        <thead><tr>{titulos.map((t) => <th key={t}>{t}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function TablaActos({ actos, nombre = 'actos' }) {
  const [q, setQ] = useState('');
  const visibles = actos.filter((a) => !q || coincide(q, fecha(a.fecha), a.tipo, a.control, a.tramite, a.rol, a.abogado, a.monto, a.avisoEstado, a.cancelado ? 'cancelado' : ''));
  const aviso = (a) => (a.avisoEstado ? a.avisoEstado.replace(/_/g, ' ').toLowerCase() : '—');
  return (
    <>
      <div className="ui-toolbar ui-filtros">
        <Buscador label="Buscar" placeholder="Ej. compraventa, 48, Alexa…" value={q} onChange={setQ} sx={{ flex: 1, minWidth: 260 }} />
      </div>
      <TablaFija key={q} filas={visibles} clave={(a) => a.key} nombre={nombre} Icono={DescriptionIcon} minimo={900}
        estilo={(a) => (a.cancelado ? { textDecoration: 'line-through', opacity: 0.55 } : undefined)}
        columnas={[
          { titulo: 'Fecha', ancho: '10%', valor: (a) => fecha(a.fecha) },
          { titulo: 'Tipo', ancho: '10%', valor: (a) => a.tipo },
          { titulo: 'Número', ancho: '8%', valor: (a) => <strong>{a.control}</strong> },
          { titulo: 'Acto', ancho: '24%', valor: (a) => a.tramite },
          { titulo: 'Rol', ancho: '12%', valor: (a) => a.rol || '—' },
          { titulo: 'Abogado', ancho: '16%', valor: (a) => a.abogado },
          { titulo: 'Monto', ancho: '10%', valor: (a) => pesos(a.monto) },
          { titulo: 'Aviso PLD', ancho: '10%', valor: aviso },
        ]}
        detalle={(a) => ({
          titulo: `${a.tipo} ${a.control}`, subtitulo: fecha(a.fecha),
          filas: [['Acto', a.tramite], ['Rol', a.rol], ['Abogado', a.abogado], ['Monto', pesos(a.monto)], ['Aviso PLD', aviso(a)], ['Cancelado', a.cancelado ? 'Sí' : '']],
        })}
      />
    </>
  );
}

// Lo declarado contra lo que realmente ha hecho.
function Perfil({ persona: p, real: r }) {
  if (!r) return <Nota>Sin datos para el perfil.</Nota>;
  const filas = [
    ['Monto máximo en un mes', p.perfil ? pesos(p.perfil) : 'sin declarar', r.maximoMes ? pesos(r.maximoMes) : '—'],
    ['Actos en un mes', p.perfilActos || 'sin declarar', r.actosMes || '—'],
    ['Promedio por acto', '—', r.promedio ? pesos(r.promedio) : '—'],
    ['Total en 12 meses', '—', r.total ? pesos(r.total) : '—'],
    ['Tipos de acto', '—', r.tipos.join(', ') || '—'],
    ['Formas de pago', '—', formas(r.formas)],
    ['Origen de los recursos', p.origen || 'sin declarar', '—'],
    ['Destino de los recursos', p.destino || 'sin declarar', '—'],
  ];
  return (
    <Tarjeta titulo="Perfil transaccional">
      <Tabla titulos={['Concepto', 'Declarado', `Real, últimos 12 meses (${r.actos} acto(s))`]} min={500}>
        {filas.map(([n, d, v]) => <tr key={n}><td><strong>{n}</strong></td><td>{d}</td><td>{v}</td></tr>)}
      </Tabla>
    </Tarjeta>
  );
}

// Los últimos trámites, aparte del perfil.
function Ultimos({ ultimos = [] }) {
  const pago = (a) => formas(a.formas);
  return (
    <>
      <TablaFija filas={ultimos} clave={(a) => a.key} nombre="trámites" vacio="Sin trámites." Icono={DescriptionIcon}
        columnas={[
          { titulo: 'Fecha', ancho: '12%', valor: (a) => fecha(a.fecha) },
          { titulo: 'Tipo', ancho: '12%', valor: (a) => a.tipo },
          { titulo: 'Número', ancho: '10%', valor: (a) => <strong>{a.control}</strong> },
          { titulo: 'Acto', ancho: '32%', valor: (a) => a.tramite },
          { titulo: 'Monto', ancho: '14%', valor: (a) => (a.monto ? pesos(a.monto) : 'sin monto') },
          { titulo: 'Forma de pago', ancho: '20%', valor: pago },
        ]}
        detalle={(a) => ({ titulo: `${a.tipo} ${a.control}`, subtitulo: fecha(a.fecha), filas: [['Acto', a.tramite], ['Monto', a.monto ? pesos(a.monto) : 'sin monto'], ['Forma de pago', pago(a)]] })}
      />
      <span className="ui-conteo">Con 2 o más actos anteriores, avisa si un monto supera 2 veces su promedio, si hace un tipo de acto nuevo o si paga en efectivo por primera vez.</span>
    </>
  );
}

function Riesgo({ riesgo: r }) {
  if (!r) return null;
  return (
    <Tarjeta titulo="Grado de riesgo">
      <div className="ui-fila">
        <span className="ui-con-barra"><Nivel nivel={r.grado} valor={r.puntaje ?? undefined} /><BarraNivel nivel={r.grado} valor={r.puntaje} /></span>
        {!r.completo && <span className="ui-accion alerta">Evaluación incompleta: falta {r.faltan.join(', ')}</span>}
        {r.ajusteManual && <span className="ui-accion">Ajustado a mano (calculado: {r.calculado || '—'})</span>}
      </div>
      {r.minimos.length > 0 && <Nota tono="alerta">Grado mínimo por: {r.minimos.join('; ')}.</Nota>}
      <Tabla titulos={['Grupo', 'Factor que lo explica', 'Detalle', 'Valor']} min={500}>
        {r.factores.map((f) => (
          <tr key={f.id}><td>{f.grupo}</td><td><strong>{f.nombre}</strong></td><td>{f.detalle}</td><td><Nivel nivel={['', 'BAJO', 'MEDIO', 'ALTO'][f.valor]} /></td></tr>
        ))}
      </Tabla>
    </Tarjeta>
  );
}

export default function Detalle({ clave, onVolver }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [seccion, setSeccion] = useState('riesgo');
  const anim = useDireccion(SECCIONES.indexOf(seccion));
  const cargar = useCallback(() => {
    axios.get(`${BASE}/detalle`, { params: { clave } })
      .then(({ data }) => { setD(data); avisarMenu(); })
      .catch((e) => setError(mensajeError(e, 'No se pudo abrir el cliente.')));
  }, [clave]);
  useEffect(() => { cargar(); }, [cargar]);

  const historial = d?.historialRiesgo || [];
  return (
    <div className="ui-bloque">
      <div className="ui-acciones">
        <Boton tipo="borde" startIcon={<ArrowBackIcon />} onClick={onVolver}>Volver</Boton>
        {d && (
          <span className="ui-conteo">
            <strong className="ui-may" style={{ fontSize: '1rem', color: 'var(--t11)' }}>{d.persona.nombre}</strong>{' · '}
            {d.persona.identificado ? [d.persona.rfc && `RFC ${d.persona.rfc}`, d.persona.curp && `CURP ${d.persona.curp}`].filter(Boolean).join(' · ') : 'Sin RFC ni CURP: agrupado por nombre, confirme que sea la misma persona.'}
          </span>
        )}
      </div>
      {error && <Nota tono="error">{error}</Nota>}
      {!d && !error && <LinearProgress />}
      {d && (
        <>
          <Segmentos label="Sección" value={seccion} onChange={setSeccion} opciones={[
            { valor: 'riesgo', texto: 'Riesgo' },
            { valor: 'perfil', texto: 'Perfil transaccional' },
            { valor: 'tramites', texto: 'Últimos trámites', conteo: (d.ultimos || []).length },
            { valor: 'alertas', texto: 'Alertas', conteo: d.alertas.filter((a) => a.estado === 'ABIERTA').length },
            { valor: 'actos', texto: 'Actos y operaciones', conteo: d.actos.length },
            { valor: 'historial', texto: 'Historial de grado y perfil', conteo: historial.length },
          ]} />
          <div key={seccion} className={`ui-interior ${anim}`}>
            {seccion === 'riesgo' && (d.riesgo ? <Riesgo riesgo={d.riesgo} /> : <Nota>Sin evaluación de riesgo.</Nota>)}
            {seccion === 'perfil' && (
              <>
                {d.acumulados.map((v) => (
                  <Tarjeta key={`${v.actividad}-${v.desde}`} titulo="Acumulado de 6 meses">
                    <span className="ui-texto"><strong>{v.actividad}</strong>: {pesos(v.total)} de {pesos(v.umbral)} en {v.actos} acto(s), del {fecha(v.desde)} al {fecha(v.hasta)}.</span>
                    <LinearProgress variant="determinate" value={Math.min(100, (v.total / v.umbral) * 100)} sx={{ height: 8, borderRadius: 4 }} />
                  </Tarjeta>
                ))}
                <Perfil persona={d.persona} real={d.perfilReal} />
              </>
            )}
            {seccion === 'tramites' && <Ultimos ultimos={d.ultimos} />}
            {seccion === 'alertas' && <TablaAlertas conEstados alertas={d.alertas} onCambio={cargar} vacio="Este cliente no tiene alertas." />}
            {seccion === 'actos' && (
              <>
                <TablaActos actos={d.actos} />
                {d.actosOtros > 0 && <Nota>Este cliente tiene además {d.actosOtros} acto(s) con otro abogado. Sí cuentan para la acumulación.</Nota>}
                {d.posibles.length > 0 && (
                  <>
                    <strong className="ui-tarjeta-titulo">Posibles actos del mismo cliente (coinciden solo por nombre, no se suman)</strong>
                    <TablaActos actos={d.posibles} nombre="posibles" />
                  </>
                )}
              </>
            )}
            {seccion === 'historial' && <HistorialGrado historial={historial} />}
          </div>
        </>
      )}
    </div>
  );
}
