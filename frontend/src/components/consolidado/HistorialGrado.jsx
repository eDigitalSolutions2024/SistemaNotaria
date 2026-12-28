// Historial de grado de riesgo y perfil transaccional, con filtros.
import React, { useState } from 'react';
import HistoryIcon from '@mui/icons-material/History';
import Buscador from '../ui/Buscador';
import Calendario from '../ui/Calendario';
import LimpiarFiltros from '../ui/LimpiarFiltros';
import Nivel from '../ui/Nivel';
import Selector from '../ui/Selector';
import TablaFija from '../ui/TablaFija';
import coincide from '../ui/coincide';
import { diaLocal, fechaHora, pesos } from './comun';

const MOTIVOS = { INICIAL: 'Evaluación inicial', CAMBIO: 'Cambio', REEVALUACION: 'Reevaluación' };
const SIN_FILTROS = { q: '', motivo: '', grado: '', cambio: '', desde: '', hasta: '' };
const perfilTexto = (p = {}) => [
  p.montoMensual ? `${pesos(p.montoMensual)} al mes` : 'sin monto',
  p.actosMensuales ? `${p.actosMensuales} acto(s)` : '',
  p.origen ? `origen: ${p.origen}` : '',
  p.destino ? `destino: ${p.destino}` : '',
].filter(Boolean).join(' · ');

export default function HistorialGrado({ historial }) {
  const [f, setF] = useState(SIN_FILTROS);
  const poner = (campo) => (valor) => setF((x) => ({ ...x, [campo]: valor }));

  // vienen del más nuevo al más viejo: cada uno se compara con el que le sigue
  const filas = historial.map((h, i) => {
    const antes = historial[i + 1];
    return {
      ...h,
      anterior: antes ? antes.grado || 'sin determinar' : '—',
      cambioGrado: !!antes && antes.grado !== h.grado,
      cambioPerfil: !!antes && perfilTexto(antes.perfil) !== perfilTexto(h.perfil),
      textoPerfil: perfilTexto(h.perfil),
      notas: [h.minimos?.join('; '), h.justificacion, h.nota].filter(Boolean).join(' · ') || '—',
    };
  });
  const visibles = filas.filter((h) => (!f.motivo || h.motivo === f.motivo)
    && (!f.grado || (h.grado || 'SIN') === f.grado)
    && (!f.cambio || (f.cambio === 'grado' ? h.cambioGrado : h.cambioPerfil))
    && (!f.desde || diaLocal(h.createdAt) >= f.desde)
    && (!f.hasta || diaLocal(h.createdAt) <= f.hasta)
    && (!f.q || coincide(f.q, fechaHora(h.createdAt), MOTIVOS[h.motivo], h.anterior, h.grado, h.textoPerfil, h.notas, h.usuario)));

  return (
    <>
      <div className="ui-toolbar ui-filtros ui-una-fila">
        <Buscador principal label="Buscar" placeholder="Ej. reevaluación, Alexa, alto…" value={f.q} onChange={poner('q')} />
        <Selector label="Registro" textoVacio="Todos" sinBusqueda value={f.motivo} onChange={poner('motivo')} opciones={Object.entries(MOTIVOS).map(([valor, texto]) => ({ valor, texto }))} />
        <Selector label="Grado nuevo" textoVacio="Todos" sinBusqueda value={f.grado} onChange={poner('grado')}
          opciones={[{ valor: 'ALTO', texto: 'Alto' }, { valor: 'MEDIO', texto: 'Medio' }, { valor: 'BAJO', texto: 'Bajo' }, { valor: 'SIN', texto: 'Sin determinar' }]} />
        <Selector label="Qué cambió" textoVacio="Cualquiera" sinBusqueda value={f.cambio} onChange={poner('cambio')} opciones={[{ valor: 'grado', texto: 'El grado' }, { valor: 'perfil', texto: 'El perfil' }]} />
        <Calendario label="Desde" value={f.desde} onChange={poner('desde')} max={f.hasta || undefined} />
        <Calendario label="Hasta" value={f.hasta} onChange={poner('hasta')} min={f.desde || undefined} />
        <LimpiarFiltros activo={Object.values(f).some(Boolean)} onClick={() => setF(SIN_FILTROS)} />
      </div>
      <TablaFija key={JSON.stringify(f)} filas={visibles} clave={(h) => h._id} nombre="movimientos" Icono={HistoryIcon} minimo={1000}
        vacio={historial.length ? 'Ningún movimiento coincide con los filtros.' : 'Sin historial.'}
        columnas={[
          { titulo: 'Fecha', ancho: '12%', valor: (h) => fechaHora(h.createdAt) },
          { titulo: 'Registro', ancho: '11%', valor: (h) => MOTIVOS[h.motivo] },
          { titulo: 'Grado anterior', ancho: '10%', valor: (h) => h.anterior },
          { titulo: 'Grado nuevo', ancho: '10%', valor: (h) => <span style={{ fontWeight: h.cambioGrado ? 700 : 400 }}><Nivel nivel={h.grado} /></span> },
          { titulo: 'Puntaje', ancho: '7%', valor: (h) => h.puntaje ?? '—' },
          { titulo: 'Actos', ancho: '6%', valor: (h) => h.operaciones || 0 },
          { titulo: 'Perfil transaccional', ancho: '19%', valor: (h) => <span style={h.cambioPerfil ? { background: '#fef9c3' } : undefined}>{h.textoPerfil}</span> },
          { titulo: 'Motivo o nota', ancho: '15%', valor: (h) => h.notas },
          { titulo: 'Quién', ancho: '10%', valor: (h) => h.usuario },
        ]}
        detalle={(h) => ({
          titulo: MOTIVOS[h.motivo],
          subtitulo: fechaHora(h.createdAt),
          filas: [['Grado anterior', h.anterior], ['Grado nuevo', h.grado || 'sin determinar'], ['Puntaje', h.puntaje ?? '—'], ['Actos', h.operaciones || 0], ['Perfil transaccional', h.textoPerfil], ['Motivo o nota', h.notas], ['Quién', h.usuario]],
        })}
      />
      <span className="ui-conteo">En negrita, cambio de grado. En amarillo, cambio de perfil. Dé clic en un renglón para leerlo completo. El historial no se puede modificar ni borrar.</span>
    </>
  );
}
