// Elegir el cliente de un trámite (protocolito y escrituras). Primero los que
// llegaron hoy, para usar el registro que hizo recepción en lugar de repetirlo.
import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import PersonSearchIcon from '@mui/icons-material/PersonSearch';
import Ventana from './ui/Ventana';
import Buscador from './ui/Buscador';
import Segmentos from './ui/Segmentos';
import Paginacion from './ui/Paginacion';
import Boton from './ui/Boton';
import coincide from './ui/coincide';
import API from '../api';
import { useAuth } from '../auth/AuthContext';
import './SelectorCliente.css';
import CheckIcon from '@mui/icons-material/Check';

const esDeHoy = (v) => !!v && new Date(v).toDateString() === new Date().toDateString();
const tiempo = (v) => (v ? new Date(v).getTime() || 0 : 0);
const cuando = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  const hora = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
  return esDeHoy(v) ? hora : `${d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })}`;
};
const inicial = (nombre) => String(nombre || '').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('');

// Tarjeta del cliente elegido dentro de la ventana del trámite
export function ClienteElegido({ cliente, nombre, onElegir }) {
  if (!cliente) {
    return (
      <div className="sc-vacio">
        <PersonSearchIcon />
        <div><strong>¿Para qué cliente es?</strong><span>Los que llegaron hoy salen primero.</span></div>
        <Boton tipo="primario" grande onClick={onElegir}>Seleccionar cliente</Boton>
      </div>
    );
  }
  return (
    <div className="sc-elegido">
      <span className="sc-inicial">{inicial(nombre || cliente.nombre)}</span>
      <div>
        <strong>{nombre || cliente.nombre}</strong>
        <span>Cliente #{cliente.id ?? cliente._id} · {cliente.motivo || cliente.servicio || 'Sin motivo'}{cliente.abogado ? ` · ${cliente.abogado}` : ''}</span>
      </div>
      <Boton tipo="borde" onClick={onElegir}>Cambiar cliente</Boton>
    </div>
  );
}

export default function SelectorCliente({ abierta, onCerrar, esElegible, onElegir, nota }) {
  const { user } = useAuth();
  const [clientes, setClientes] = useState([]);
  const [conGenerales, setConGenerales] = useState(new Set());
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [vista, setVista] = useState('hoy');
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(10);

  useEffect(() => {
    if (!abierta) return undefined;
    let vigente = true;
    setQ(''); setPagina(1); setError(''); setCargando(true); setVista('hoy');
    const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
    axios.get(`${API}/clientes`)
      .then(({ data }) => {
        if (!vigente) return;
        const lista = (Array.isArray(data) ? data : []).filter(esElegible);
        setClientes(lista);
        if (!lista.some((c) => esDeHoy(c.hora_llegada))) setVista('todos');
      })
      .catch(() => vigente && setError('No se pudo cargar la lista de clientes.'))
      .finally(() => vigente && setCargando(false));
    axios.get(`${API}/clientes/hoy-generales`, { headers })
      .then(({ data }) => vigente && setConGenerales(new Set(data)))
      .catch(() => {});
    return () => { vigente = false; };
  }, [abierta, esElegible]);

  const mio = (c) => !!user?.nombre && coincide(user.nombre, c.abogado);
  const hoy = useMemo(() => clientes.filter((c) => esDeHoy(c.hora_llegada)), [clientes]);
  // al escribir se busca en todos; en "hoy" los de uno van arriba
  const filas = (q.trim() ? clientes.filter((c) => coincide(q, c.nombre, c.abogado, c.motivo, c.id)) : vista === 'hoy' ? hoy : clientes)
    .slice()
    .sort((a, b) => (vista === 'hoy' && !q.trim() ? Number(mio(b)) - Number(mio(a)) : 0) || tiempo(b.hora_llegada) - tiempo(a.hora_llegada));
  const paginas = Math.max(1, Math.ceil(filas.length / porPagina));
  const visibles = filas.slice((pagina - 1) * porPagina, pagina * porPagina);

  return (
    <Ventana abierta={abierta} onCerrar={onCerrar} ancho="md" Icono={PersonSearchIcon} titulo="Seleccionar cliente" subtitulo={q.trim() ? 'Buscando en todos los clientes.' : nota || 'Toque un renglón para elegirlo.'}>
      <div className="sc-barra">
        <Buscador value={q} onChange={(v) => { setQ(v); setPagina(1); }} placeholder="Nombre, apellido, número o trámite" sx={{ flex: 1, minWidth: 220 }} />
        <Segmentos
          value={q.trim() ? '' : vista}
          onChange={(v) => { setVista(v); setQ(''); setPagina(1); }}
          opciones={[{ valor: 'hoy', texto: `Registrados hoy (${hoy.length})` }, { valor: 'todos', texto: 'Todos' }]}
        />
      </div>
      {error && <p className="sc-aviso">{error}</p>}
      <div className={`sc-lista${porPagina > 10 ? ' densa' : ''}`}>
        {visibles.map((c) => (
          <button type="button" key={c.id} className="sc-fila" onClick={() => onElegir(c)}>
            <span className="sc-inicial">{inicial(c.nombre)}</span>
            <span className="sc-quien">
              <strong>{c.nombre}</strong>
              <span>#{c.id} · {c.motivo || c.servicio || 'Sin motivo'} · {c.abogado || 'Sin abogado'}</span>
            </span>
            <span className="sc-lado">
              <b>{cuando(c.hora_llegada)}</b>
              {conGenerales.has(c.id) && <em><CheckIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />Ya tiene generales</em>}
            </span>
          </button>
        ))}
        {!visibles.length && <p className="sc-aviso">{cargando ? 'Cargando clientes…' : 'No hay clientes que coincidan.'}</p>}
      </div>
      <Paginacion total={filas.length} nombre="clientes" pagina={Math.min(pagina, paginas)} paginas={paginas} onPagina={setPagina} porPagina={porPagina} onPorPagina={(n) => { setPorPagina(n); setPagina(1); }} />
    </Ventana>
  );
}
