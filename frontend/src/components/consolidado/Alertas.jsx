// Pestaña "Alertas": separadas por cliente, con filtros.
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { LinearProgress } from '@mui/material';
import { VariasJuntas, porCliente } from '../AlertasPorCliente';
import Buscador from '../ui/Buscador';
import Calendario from '../ui/Calendario';
import coincide from '../ui/coincide';
import LimpiarFiltros from '../ui/LimpiarFiltros';
import Nota from '../ui/Nota';
import Selector from '../ui/Selector';
import TablaAlertas, { coincidenciasAbiertas } from './TablaAlertas';
import { BASE, ESTADOS, TIPOS, avisarMenu, diaLocal, fechaHora, mensajeError } from './comun';

export const ALERTAS_SIN_FILTROS = { estado: 'ABIERTA', cliente: '', tipo: '', q: '', desde: '', hasta: '' };

export default function Alertas({ filtros: f, onFiltros, resaltada, onResaltadaVista, recargar, onVerCliente }) {
  const [alertas, setAlertas] = useState(null);
  const [error, setError] = useState('');
  const [recarga, setRecarga] = useState(0);
  const poner = (campo) => (valor) => onFiltros({ ...f, [campo]: valor });

  useEffect(() => {
    let vivo = true;
    axios.get(`${BASE}/alertas`, { params: f.estado ? { estado: f.estado } : {} })
      .then(({ data }) => { if (vivo) { setAlertas(data); setError(''); avisarMenu(); } })
      .catch((e) => { if (vivo) setError(mensajeError(e, 'No se pudo consultar.')); });
    return () => { vivo = false; };
  }, [f.estado, recarga, recargar]);

  const todas = alertas || [];
  const visibles = todas.filter((a) => (!f.cliente || a.nombre === f.cliente)
    && (!f.tipo || a.tipo === f.tipo)
    && (!f.q || coincide(f.q, a.nombre, a.mensaje, a.abogados || [], TIPOS[a.tipo], ESTADOS[a.estado], fechaHora(a.createdAt), Object.values(a.coincidencia || {}).filter((v) => typeof v !== 'object'),
      a.coincidencia?.rfc || [], (a.coincidencia?.datos || []).map((d) => d.valor), (a.historial || []).map((h) => `${h.usuario} ${h.nota}`)))
    && (!f.desde || diaLocal(a.createdAt) >= f.desde)
    && (!f.hasta || diaLocal(a.createdAt) <= f.hasta));
  const grupos = porCliente(visibles);
  // con un cliente elegido, sus coincidencias se pueden resolver juntas
  const juntas = f.cliente ? coincidenciasAbiertas(visibles) : [];
  const cambio = () => { setRecarga((n) => n + 1); avisarMenu(); };
  const hayFiltros = Object.keys(ALERTAS_SIN_FILTROS).some((k) => f[k] !== ALERTAS_SIN_FILTROS[k]);
  const limpiar = () => onFiltros(ALERTAS_SIN_FILTROS);

  return (
    <>
      <div className="ui-toolbar ui-filtros ui-una-fila ui-nombre-largo al-filtros">
        <Selector label="Cliente" textoVacio="Todos los clientes" value={f.cliente} onChange={poner('cliente')} sx={{ flex: '0 1 250px' }}
          opciones={porCliente(todas).map(([nombre]) => ({ valor: nombre, texto: nombre }))} />
        <Selector label="Tipo de alerta" textoVacio="Todos los tipos" value={f.tipo} onChange={poner('tipo')} sx={{ flex: '0 0 200px' }}
          opciones={[...new Set(todas.map((a) => a.tipo))].map((t) => ({ valor: t, texto: TIPOS[t] || t }))} />
        <Selector label="Estado" textoVacio="Todas" sinBusqueda value={f.estado} onChange={poner('estado')} sx={{ flex: '0 0 160px' }}
          opciones={Object.entries(ESTADOS).map(([valor, texto]) => ({ valor, texto }))} />
        <Calendario label="Desde" value={f.desde} onChange={poner('desde')} max={f.hasta || undefined} />
        <Calendario label="Hasta" value={f.hasta} onChange={poner('hasta')} min={f.desde || undefined} />
        <Buscador principal label="Buscar" placeholder="Ej. Juan, SAT, efectivo…" value={f.q} onChange={poner('q')} sx={{ flex: 1, minWidth: 170 }} />
        <LimpiarFiltros activo={hayFiltros} onClick={limpiar} />
      </div>
      <div className="ui-fila" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <span className="ui-conteo">{visibles.length} alerta(s) de {grupos.length} cliente(s)</span>
      </div>

      {error && <Nota tono="error">{error}</Nota>}
      {!alertas && !error && <LinearProgress />}
      {juntas.length > 1 && <VariasJuntas key={juntas.map((a) => a._id).join()} base={BASE} alertas={juntas} onCambio={cambio} />}
      {alertas && (
        <TablaAlertas alertas={visibles} clave={JSON.stringify(f)} onCambio={cambio} onVerCliente={onVerCliente} resaltada={resaltada} onResaltadaVista={onResaltadaVista}
          vacio={hayFiltros ? 'Ninguna alerta coincide con los filtros.' : 'No hay alertas abiertas.'} />
      )}
    </>
  );
}
