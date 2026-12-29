// Filtros de las tablas de protocolito y escrituras: abogado, recibo y fechas.
// Filtran lo ya cargado; el buscador de arriba sigue funcionando junto con ellos.
import React, { useMemo, useState } from 'react';
import Selector from './ui/Selector';
import Calendario from './ui/Calendario';
import LimpiarFiltros from './ui/LimpiarFiltros';

const VACIOS = { abogado: '', recibo: '', desde: '', hasta: '' };
const nombreDe = (r) => String(r?.abogado || '').trim().replace(/\s+/g, ' ').toUpperCase();
const reciboDe = (r) => {
  const e = String(r?.estatus_recibo || '').toUpperCase();
  if (e === 'CON_RECIBO') return 'con';
  if (e === 'JUSTIFICADO' || r?.justificante_text) return 'justificado';
  // con los folios cancelados ya no necesita recibo: no cuenta como pendiente
  return r?.foliosCancelados?.cancelado ? 'cancelado' : 'sin';
};

export function useFiltrosTramite(filas) {
  const [filtros, setFiltros] = useState(VACIOS);
  const abogados = useMemo(() => [...new Set(filas.map(nombreDe).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [filas]);
  const filtradas = useMemo(() => filas.filter((r) => {
    const fecha = String(r?.fecha || '').slice(0, 10);
    return (!filtros.abogado || nombreDe(r) === filtros.abogado)
      && (!filtros.recibo || reciboDe(r) === filtros.recibo)
      && (!filtros.desde || (fecha && fecha >= filtros.desde))
      && (!filtros.hasta || (fecha && fecha <= filtros.hasta));
  }), [filas, filtros]);
  return { filtros, setFiltros, abogados, filtradas };
}

export default function FiltrosTramite({ filtros, setFiltros, abogados }) {
  const poner = (campo) => (valor) => setFiltros((f) => ({ ...f, [campo]: valor }));
  return (
    <div className="ui-toolbar ui-una-fila" style={{ marginBottom: 12 }}>
      <Selector label="Abogado" textoVacio="Todos" value={filtros.abogado} onChange={poner('abogado')} opciones={abogados.map((n) => ({ valor: n, texto: n }))} />
      <Selector
        label="Recibo" textoVacio="Todos" value={filtros.recibo} onChange={poner('recibo')}
        opciones={[{ valor: 'con', texto: 'Con recibo' }, { valor: 'sin', texto: 'Sin recibo' }, { valor: 'justificado', texto: 'Con justificante' }]}
      />
      <Calendario label="Desde" value={filtros.desde} onChange={poner('desde')} max={filtros.hasta || undefined} />
      <Calendario label="Hasta" value={filtros.hasta} onChange={poner('hasta')} min={filtros.desde || undefined} />
      <LimpiarFiltros activo={Object.values(filtros).some(Boolean)} onClick={() => setFiltros(VACIOS)} />
    </div>
  );
}
