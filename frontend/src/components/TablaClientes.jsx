import React, {
  useEffect, useState, useMemo, forwardRef, useImperativeHandle,
} from 'react';
import PeopleAltIcon from '@mui/icons-material/PeopleAlt';
import { DataGrid } from '@mui/x-data-grid';
import axios from 'axios';
import API_URL from '../api';
import AgendarCita from './AgendarCita';
import Boton from './ui/Boton';
import Buscador from './ui/Buscador';
import Calendario from './ui/Calendario';
import Selector from './ui/Selector';
import Tarjeta from './ui/Tarjeta';
import '../css/RegistrarCliente.css';
import { avisar } from './ui/dialogos';

const TablaClientes = forwardRef((props, ref) => {
  const [clientes, setClientes] = useState([]);
  const [accionesSeleccionadas, setAccionesSeleccionadas] = useState({});
  const [motivos, setMotivos] = useState({});
  const [q, setQ] = useState('');
  const [cita, setCita] = useState(null); // { clienteId, subject, atiende, body }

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
    CITA: 'Registro cita',
    NO_TRAMITE: 'No quiso trámite',
    PRO_TRAMITE: 'en proceso de trámite',
    PRESUPUESTO: 'PRESUPUESTO',
  };

  function fieldMetaByAction(accion) {
  switch (accion) {
    case ACTION.INICIAR:
      return { as: 'input', type: 'text', placeholder: 'Tipo de trámite' };
    case ACTION.CITA:
      return { as: 'input', type: 'date', placeholder: 'Fecha' };
    case ACTION.PRESUPUESTO:
      return { as: 'textarea', type: 'text', placeholder: 'PRESUPUESTO' };
    default:
      return { as: 'textarea', type: 'text', placeholder: 'Motivo' };
  }
}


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

    if (accion === ACTION.INICIAR && !valor) return avisar('Indica el Tipo de trámite.');
    if (accion === ACTION.CITA && !valor) return avisar('Indica la Fecha de la cita.');
    if (accion === ACTION.NO_TRAMITE && !valor) return avisar('Escribe un Motivo.');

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

  // lo que se hace con cada cliente: acción, su dato y liberar al abogado
  const celdaAccion = (row) => {
    const servicio = (row.servicio || '').toString().toLowerCase();
    const isPresupuesto = servicio === 'presupuesto';
    const seleccion = accionesSeleccionadas[row.id] || '';
    const seleccionEfectiva = isPresupuesto ? ACTION.PRESUPUESTO : seleccion;
    const meta = fieldMetaByAction(seleccionEfectiva);
    const base = [ACTION.INICIAR, ACTION.CITA, ACTION.NO_TRAMITE];
    const opciones = isPresupuesto
      ? [ACTION.PRESUPUESTO]
      : (servicio === 'tramite' || servicio === 'trámite') ? ['Finalizar trámite', ...base.slice(1)] : base;

    // ✅ Autollenado “una sola vez”
    if (isPresupuesto && accionesSeleccionadas[row.id] !== ACTION.PRESUPUESTO) {
      setTimeout(() => {
        setAccionesSeleccionadas((prev) => ({ ...prev, [row.id]: ACTION.PRESUPUESTO }));
        setMotivos((prev) => ({ ...prev, [row.id]: 'PRESUPUESTO' }));
      }, 0);
    }
    const escribir = (v) => setMotivos((prev) => ({ ...prev, [row.id]: v }));
    const puedeLiberar = row.abogado && row.estado === 'Asignado' && !isPresupuesto;

    if (isPresupuesto) return <span className="rcl-tenue">Presupuesto</span>;

    return (
      // las teclas se quedan en los campos: la tabla no debe moverse con ellas
      <div className="rcl-accion" onKeyDown={(e) => e.stopPropagation()}>
        <Selector
          value={seleccion} placeholder="Acción…" sx={{ width: 148, flex: 'none', ...(seleccion === ACTION.CITA && { width: 134, minWidth: 134 }) }}
          opciones={opciones.map((o) => ({ valor: o, texto: o }))}
          onChange={(val) => {
            setAccionesSeleccionadas((prev) => ({ ...prev, [row.id]: val }));
            escribir(val === ACTION.CITA ? new Date().toISOString().slice(0, 10) : '');
            if (val === ACTION.CITA) {
              setCita({
                clienteId: row.id, subject: row.nombre, atiende: row.abogado, atiendeId: row.abogado_id, pideSala: true,
                body: `Cliente: ${row.nombre}\nTeléfono: ${row.numero_telefono || '—'}\nAtiende: ${row.abogado || '—'}`,
              });
            }
          }}
        />
        {meta.type === 'date' ? (
          <Calendario nombre="Fecha de la cita" value={motivos[row.id] || ''} onChange={escribir} sx={{ flex: 1, minWidth: 0 }} />
        ) : (
          <input className="rcl-motivo" aria-label={meta.placeholder} placeholder={meta.placeholder} value={motivos[row.id] || ''} onChange={(e) => escribir(e.target.value.toUpperCase())} />
        )}
        {puedeLiberar && <Boton tipo="peligro" onClick={() => liberarAbogado(row.id)}>Liberar</Boton>}
      </div>
    );
  };

  const dos = (arriba, abajo) => (
    <div className="rcl-doble"><span title={String(arriba)}>{arriba}</span>{abajo && <small title={String(abajo)}>{abajo}</small>}</div>
  );

  const columns = [
    { field: 'id', headerName: 'ID', width: 66 },
    { field: 'nombre', headerName: 'Cliente', flex: 1.3, minWidth: 160, renderCell: (p) => dos(p.row.nombre, p.row.numero_telefono || '—') },
    { field: 'abogado', headerName: 'Abogado', flex: 1, minWidth: 130, renderCell: (p) => dos(p.row.abogado || 'Ninguno') },
    {
      field: 'hora_llegada', headerName: 'Llegada', width: 104,
      valueGetter: (_v, row) => (row.hora_llegada ? new Date(row.hora_llegada).getTime() : 0),
      renderCell: (p) => {
        if (!p.row.hora_llegada) return '—';
        const d = new Date(p.row.hora_llegada);
        return dos(d.toLocaleDateString('es-MX'), d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }));
      },
    },
    { field: 'estado', headerName: 'Estado', width: 98 },
    { field: 'servicio', headerName: 'Servicio', width: 106, renderCell: (p) => dos(p.row.servicio || '—', p.row.tieneCita ? 'Con cita' : 'Sin cita') },
    { field: 'accion', headerName: 'Trámite y motivo', flex: 1, minWidth: 140, renderCell: (p) => dos(p.row.accion || '—', p.row.motivo ? p.row.motivo.toUpperCase() : '') },
    { field: 'acciones', headerName: 'Acción', width: 370, sortable: false, renderCell: (p) => celdaAccion(p.row) },
  ];

  const colorDe = {
    'Iniciar trámite': 'verde', 'Finalizar trámite': 'verde', 'Registro cita': 'azul',
    'No quiso trámite': 'rojo', 'En proceso de trámite': 'ambar', PRESUPUESTO: 'oro',
  };
  const sinAcentos = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const palabras = sinAcentos(q).split(/\s+/).filter(Boolean);
  const visibles = sortedClientes.filter((r) => {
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
    <Tarjeta titulo="Clientes registrados" Icono={PeopleAltIcon}>
      <AgendarCita
        inicial={cita} onCerrar={() => setCita(null)}
        onCreada={({ fecha }) => setMotivos((prev) => ({ ...prev, [cita.clienteId]: fecha }))}
      />
      <div className="rcl-barra">
        <Buscador value={q} onChange={setQ} placeholder="Buscar por nombre, teléfono, abogado o ID" sx={{ flex: 1, minWidth: 240 }} />
        <Boton tipo="exito" grande onClick={exportarExcel}>Exportar a Excel</Boton>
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
