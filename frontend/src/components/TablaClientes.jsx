import React, {
  useEffect, useState, useMemo, forwardRef, useImperativeHandle,
} from 'react';
import PeopleAltIcon from '@mui/icons-material/PeopleAlt';
import { DataGrid } from '@mui/x-data-grid';
import axios from 'axios';
import API_URL from '../api';
import Boton from './ui/Boton';
import Buscador from './ui/Buscador';
import Selector from './ui/Selector';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import Tarjeta from './ui/Tarjeta';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { IconButton } from '@mui/material';
import EditarCliente from './EditarCliente';
import { useAuth } from '../auth/AuthContext';
import { notificar } from './ui/flotantes';
import { TRAMITES, RAZONES_SIN_TRAMITE, tramiteSugerido, esTextoCoherente } from './listasFrecuentes';
import '../css/RegistrarCliente.css';
import { avisar } from './ui/dialogos';

const SIN_FILTROS = { abogado: '', estado: '', servicio: '', llegada: '' };
const LLEGADA = [{ valor: 'hoy', texto: 'Hoy' }, { valor: 'semana', texto: 'Esta semana' }, { valor: 'mes', texto: 'Este mes' }];

/** Primer instante del periodo elegido (la semana empieza en lunes). */
function inicioDe(periodo) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (periodo === 'semana') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (periodo === 'mes') d.setDate(1);
  return d.getTime();
}

// En "motivo" se guarda el trámite, o la razón cuando no se hizo: se elige de
// una lista (ver listasFrecuentes.js) para que quede escrito igual.
const TablaClientes = forwardRef((props, ref) => {
  const [clientes, setClientes] = useState([]);
  const [accionesSeleccionadas, setAccionesSeleccionadas] = useState({});
  const [motivos, setMotivos] = useState({});
  const [q, setQ] = useState('');
  const { role } = useAuth();
  const esAdmin = String(role || '').toUpperCase() === 'ADMIN';
  const [editando, setEditando] = useState(null);
  const [filtros, setFiltros] = useState(SIN_FILTROS);
  const filtrar = (campo) => (valor) => setFiltros((prev) => ({ ...prev, [campo]: valor }));

  const fetchClientes = async () => {
    try {
      const res = await axios.get(`${API_URL}/clientes`);
      setClientes(res.data);
    } catch (error) {
      console.error('Error al obtener clientes:', error);
    }
  };

  const ACTION = {
    INICIAR: 'Iniciar trámite',
    FINALIZAR: 'Finalizar trámite',
    NO_TRAMITE: 'No quiso trámite',
  };

  useImperativeHandle(ref, () => ({
    recargarClientes: fetchClientes,
  }));

  useEffect(() => {
    fetchClientes();
  }, []);

  const liberarAbogado = async (clienteId) => {
    const accion = accionesSeleccionadas[clienteId] || '';
    const valor = motivos[clienteId] || '';

    if (!accion) return avisar('Selecciona una acción.');

    if (!valor) return avisar(accion === ACTION.NO_TRAMITE ? 'Elija el motivo.' : 'Elija el tipo de trámite.');

    try {
      await axios.put(`${API_URL}/abogados/liberar/${clienteId}`, {
        accion,
        motivo: valor,
      });
      fetchClientes();
    } catch (error) {
      console.error('Error al liberar abogado:', error);
    }
  };

  const sortedClientes = useMemo(() => {
    return [...clientes].sort((a, b) => {
      const tb = b.hora_llegada ? new Date(b.hora_llegada).getTime() : 0;
      const ta = a.hora_llegada ? new Date(a.hora_llegada).getTime() : 0;
      if (tb !== ta) return tb - ta;
      const idb = Number(b.id) || 0;
      const ida = Number(a.id) || 0;
      return idb - ida;
    });
  }, [clientes]);

  const porLiberar = (row) => Boolean(row.abogado) && row.estado === 'Asignado' && (row.servicio || '').toLowerCase() !== 'presupuesto';

  // lo que se hace con cada cliente: acción, su dato y liberar al abogado
  const celdaAccion = (row) => {
    const servicio = (row.servicio || '').toString().toLowerCase();
    const seleccion = accionesSeleccionadas[row.id] || '';
    const opciones = [(servicio === 'tramite' || servicio === 'trámite') ? ACTION.FINALIZAR : ACTION.INICIAR, ACTION.NO_TRAMITE];
    const escribir = (v) => setMotivos((prev) => ({ ...prev, [row.id]: v }));

    return (
      // las teclas se quedan en los campos: la tabla no debe moverse con ellas
      <div className="rcl-accion" onKeyDown={(e) => e.stopPropagation()}>
        <Selector
          value={seleccion} placeholder="Acción…" sx={{ width: 148, minWidth: 148, flex: 'none' }}
          opciones={opciones.map((o) => ({ valor: o, texto: o }))}
          onChange={(val) => {
            setAccionesSeleccionadas((prev) => ({ ...prev, [row.id]: val }));
            // se propone lo que ya se sabe del cliente; se puede cambiar
            const asesoria = (row.servicio || '').toLowerCase().startsWith('asesor');
            escribir(val === ACTION.NO_TRAMITE ? (asesoria ? 'SOLO ASESORÍA' : '') : tramiteSugerido(row));
          }}
        />
        <Selector
          value={motivos[row.id] || ''} placeholder={seleccion === ACTION.NO_TRAMITE ? 'Motivo…' : 'Trámite…'}
          sx={{ flex: 1, minWidth: 0 }} permitirOtro mayusculas sinBusqueda={false} validar={esTextoCoherente} disabled={!seleccion}
          opciones={seleccion === ACTION.NO_TRAMITE ? RAZONES_SIN_TRAMITE : TRAMITES}
          onChange={(v) => escribir(v.toUpperCase())}
        />
        <Boton tipo="peligro" onClick={() => liberarAbogado(row.id)}>Liberar</Boton>
      </div>
    );
  };

  const dos = (arriba, abajo) => (
    <div className="rcl-doble"><span title={String(arriba)}>{arriba}</span>{abajo && <small title={String(abajo)}>{abajo}</small>}</div>
  );

  const columns = [
    { field: 'id', headerName: 'ID', width: 62 },
    { field: 'nombre', headerName: 'Cliente', flex: 1.2, minWidth: 150, renderCell: (p) => (esAdmin ? (
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, width: '100%', minWidth: 0 }}>
        <div style={{ flex: 1, minWidth: 0 }}>{dos(p.row.nombre, p.row.numero_telefono || '—')}</div>
        <IconButton size="small" title="Editar cliente" aria-label={`Editar cliente ${p.row.nombre}`} onClick={() => setEditando(p.row)}><EditOutlinedIcon sx={{ fontSize: 17 }} /></IconButton>
      </div>
    ) : dos(p.row.nombre, p.row.numero_telefono || '—')) },
    { field: 'abogado', headerName: 'Abogado', flex: 0.9, minWidth: 112, renderCell: (p) => dos(p.row.abogado || 'Ninguno') },
    {
      field: 'hora_llegada', headerName: 'Llegada', width: 98,
      valueGetter: (_v, row) => (row.hora_llegada ? new Date(row.hora_llegada).getTime() : 0),
      renderCell: (p) => {
        if (!p.row.hora_llegada) return '—';
        const d = new Date(p.row.hora_llegada);
        return dos(d.toLocaleDateString('es-MX'), d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }));
      },
    },
    { field: 'estado', headerName: 'Estado', width: 138, renderCell: (p) => dos(p.row.estado || '—', `${p.row.servicio || '—'} · ${p.row.tieneCita ? 'con cita' : 'sin cita'}`) },
    {
      // quien sigue en atención muestra aquí los controles; los demás, lo que se hizo
      field: 'accion', headerName: 'Trámite y motivo', flex: 2.6, minWidth: 450,
      renderCell: (p) => (porLiberar(p.row) ? celdaAccion(p.row) : dos(p.row.accion || '—', p.row.motivo ? p.row.motivo.toUpperCase() : '')),
    },
  ];

  const colorDe = {
    'Iniciar trámite': 'verde', 'Finalizar trámite': 'verde', 'Registro cita': 'azul',
    'No quiso trámite': 'rojo', 'En proceso de trámite': 'ambar', PRESUPUESTO: 'oro',
  };
  const sinAcentos = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const palabras = sinAcentos(q).split(/\s+/).filter(Boolean);
  const abogadoDe = (r) => r.abogado || 'Sin abogado';
  // las opciones salen de los propios clientes, sin repetir
  const opcionesDe = (leer) => Array.from(new Set(clientes.map(leer).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'es'))
    .map((v) => ({ valor: v, texto: v }));
  const hayFiltros = Boolean(q) || Object.values(filtros).some(Boolean);
  const desde = filtros.llegada ? inicioDe(filtros.llegada) : 0;
  const visibles = sortedClientes.filter((r) => {
    if (filtros.abogado && abogadoDe(r) !== filtros.abogado) return false;
    if (filtros.estado && r.estado !== filtros.estado) return false;
    if (filtros.servicio && r.servicio !== filtros.servicio) return false;
    if (desde && !(r.hora_llegada && new Date(r.hora_llegada).getTime() >= desde)) return false;
    const texto = sinAcentos([r.id, r.nombre, r.numero_telefono, r.abogado, r.estado, r.servicio, r.accion, r.motivo].join(' '));
    return palabras.every((x) => texto.includes(x));
  });

  const exportarExcel = () => {
    if (!window.XLSX) {
      avisar('No se encontró XLSX. Asegúrate de incluir el script CDN en public/index.html');
      return;
    }
    const filas = clientes.map((c) => {
      const fecha = c.hora_llegada ? new Date(c.hora_llegada) : null;
      return {
        Cliente: c.nombre || '',
        'Tipo de trámite': c.servicio || c.tipoTramite || c.accion || '',
        Fecha: fecha ? fecha.toLocaleString() : '',
        Sala: c.sala?.nombre || c.sala || '',
        Abogado: c.abogado || 'Ninguno',
        Motivo: (c.motivo || '').toUpperCase(),
      };
    });

    const ws = window.XLSX.utils.json_to_sheet(filas, {
      header: ['ID', 'Cliente', 'Tipo de trámite', 'Fecha', 'Sala', 'Abogado', 'Motivo'],
    });

    ws['!cols'] = [
      { wch: 20 },
      { wch: 25 },
      { wch: 22 },
      { wch: 20 },
      { wch: 16 },
      { wch: 22 },
      { wch: 30 },
    ];

    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'Notaría');
    window.XLSX.writeFile(wb, 'reporte_notaria.xlsx');
  };

  return (
    <Tarjeta
      titulo="Clientes registrados" Icono={PeopleAltIcon}
      accion={<Boton tipo="exito" onClick={exportarExcel}>Exportar a Excel</Boton>}
    >
      {editando && (
        <EditarCliente cliente={editando} onCerrar={() => setEditando(null)}
          onGuardado={() => { setEditando(null); fetchClientes(); notificar('Cliente actualizado.'); }} />
      )}
      <div className="rcl-barra">
        <Buscador value={q} onChange={setQ} placeholder="Buscar cliente, teléfono o ID" sx={{ flex: '2 1 220px', minWidth: 220 }} />
        <Selector textoVacio="Abogados" value={filtros.abogado} onChange={filtrar('abogado')} opciones={opcionesDe(abogadoDe)} sx={{ flex: '1 1 130px', minWidth: 130 }} />
        <Selector textoVacio="Estados" value={filtros.estado} onChange={filtrar('estado')} opciones={opcionesDe((r) => r.estado)} sx={{ flex: '1 1 130px', minWidth: 130 }} />
        <Selector textoVacio="Servicios" value={filtros.servicio} onChange={filtrar('servicio')} opciones={opcionesDe((r) => r.servicio)} sx={{ flex: '1 1 130px', minWidth: 130 }} />
        <Selector textoVacio="Fechas" value={filtros.llegada} onChange={filtrar('llegada')} opciones={LLEGADA} sx={{ flex: '1 1 130px', minWidth: 130 }} />
        <Boton tipo="borde" grande disabled={!hayFiltros} startIcon={<FilterAltOffIcon />} onClick={() => { setFiltros(SIN_FILTROS); setQ(''); }}>Limpiar</Boton>
      </div>
      <div className="rcl-tabla">
        <DataGrid
          autoHeight
          rows={visibles}
          columns={columns}
          rowHeight={52}
          columnHeaderHeight={42}
          disableRowSelectionOnClick
          pageSizeOptions={[10, 15]}
          initialState={{ pagination: { paginationModel: { pageSize: 10 } } }}
          getRowClassName={(p) => (colorDe[p.row.accion] ? `rcl-${colorDe[p.row.accion]}` : '')}
        />
      </div>
    </Tarjeta>
  );
});

export default TablaClientes;
