// src/components/FormAbogado.jsx
import React, { useEffect, useMemo, useState } from 'react';
import API_URL from '../api';
import { useAuth } from '../auth/AuthContext';
import { Switch } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import Boton from './ui/Boton';
import Buscador from './ui/Buscador';
import CampoTexto from './ui/CampoTexto';
import Selector from './ui/Selector';
import Segmentos from './ui/Segmentos';
import Ventana from './ui/Ventana';
import '../css/Abogados.css';

const ROLES = [['ADMIN', 'Administrador'], ['ABOGADO', 'Abogado'], ['ASISTENTE', 'Asistente Legal'], ['PROTOCOLITO', 'Protocolito'], ['RECEPCION', 'Recepción']];
const nombreRol = (r) => ROLES.find(([v]) => v === String(r || '').toUpperCase())?.[1] || (r === 'user' ? 'Usuario' : r) || '—';
const sinAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const rolDe = (a) => String(a?.role || '').toUpperCase();
const GRUPOS = {
  todos: () => true,
  abogados: (a) => rolDe(a) === 'ABOGADO',
  asistentes: (a) => rolDe(a) === 'ASISTENTE',
  otros: (a) => !['ABOGADO', 'ASISTENTE'].includes(rolDe(a)),
};
const iniciales = (nombre) => String(nombre || '').replace(/^lic\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

// Header con token (si existe)
const authHeader = () => {
  const t = localStorage.getItem('token');
  return t ? { Authorization: `Bearer ${t}` } : {};
};

export default function FormAbogado() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  /* ---------- Crear abogado ---------- */
  const [nombre, setNombre] = useState('');
  const [turno, setTurno] = useState('');
  const [nRole, setNRole] = useState('ABOGADO');
  const [nJefe, setNJefe] = useState('');
  const [mensaje, setMensaje] = useState('');

  /* ---------- Listado/edición ---------- */
  const [listLoading, setListLoading] = useState(false);
  const [abogados, setAbogados] = useState([]);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(null);

  // Campos editables
  const [eNombre, setENombre] = useState('');
  const [eOrden, setEOrden] = useState('');
  const [eDisponible, setEDisponible] = useState(true);
  const [eUbicacion, setEUbicacion] = useState('sin sala');
  const [eRole, setERole] = useState('user');

  // 🔹 Nuevo: abogado jefe (solo para asistentes)
  const [eAbogadoJefe, setEAbogadoJefe] = useState('');

  // Password
  const [pwd1, setPwd1] = useState('');
  const [pwd2, setPwd2] = useState('');
  const [savingData, setSavingData] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [alta, setAlta] = useState(false); // ventana de registro
  const [grupo, setGrupo] = useState('todos');

  const fetchAbogados = async () => {
    setListLoading(true);
    try {
      const res = await fetch(`${API_URL}/abogados`, {
        headers: { 'Content-Type': 'application/json', ...authHeader() },
      });
      const data = await res.json();
      setAbogados(Array.isArray(data) ? data : data?.abogados || []);
    } catch {
      // ignore
    } finally {
      setListLoading(false);
    }
  };

  // Hook siempre declarado; solo actúa si es admin
  useEffect(() => {
    if (!isAdmin) return;
    fetchAbogados();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const filtered = useMemo(() => {
    const s = sinAcentos(q).trim();
    if (!s) return abogados;
    return abogados.filter(a =>
      sinAcentos(a?.nombre).includes(s) ||
      String(a?._id || '').includes(s)
    );
  }, [abogados, q]);

  // 🔹 Lista de abogados con rol "ABOGADO" para asignar como responsables
  const abogadosSoloAbogados = useMemo(
    () => abogados.filter(a => a.role === 'ABOGADO'),
    [abogados]
  );

  // 🔹 Asistentes que tienen como jefe al seleccionado (si es abogado)
  const asistentesDeSeleccionado = useMemo(() => {
    if (!selected?._id) return [];
    return abogados.filter(
      a =>
        a.role === 'ASISTENTE' &&
        a.abogadoJefe != null &&
        String(a.abogadoJefe) === String(selected._id)
    );
  }, [abogados, selected]);

  const pickForEdit = (a) => {
    setSelected(a);
    setENombre(a?.nombre || '');
    setEOrden(a?.orden ?? '');
    setEDisponible(Boolean(a?.disponible ?? true));
    setEUbicacion(a?.ubicacion || 'sin sala');
    setERole(a?.role || 'user');
    setEAbogadoJefe(a?.abogadoJefe ?? '');
    setPwd1('');
    setPwd2('');
    setMensaje('');
  };

  /* ---------- Crear abogado ---------- */
  const handleSubmit = async (e) => {
    e.preventDefault();
    setMensaje('');
    try {
      const res = await fetch(`${API_URL}/abogados`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader() },
        body: JSON.stringify({ nombre, orden: turno, role: nRole, abogadoJefe: nRole === 'ASISTENTE' && nJefe ? Number(nJefe) : null }),
      });
      const data = await res.json();
      if (res.ok) {
        setMensaje(`✅ Abogado registrado con éxito: ${data.abogado?.nombre || nombre}`);
        setNombre('');
        setTurno('');
        setNRole('ABOGADO');
        setNJefe('');
        setAlta(false);
        if (isAdmin) fetchAbogados();
      } else {
        setMensaje(`❌ Error: ${data?.mensaje || 'No se pudo registrar'}`);
      }
    } catch {
      setMensaje('⚠️ Error al conectar con el servidor');
    }
  };

  /* ---------- Guardar datos ---------- */
  const saveData = async () => {
    if (!selected?._id) return;
    setSavingData(true);
    setMensaje('');
    try {
      const payload = {
        nombre: eNombre,
        orden: Number(eOrden),
        disponible: Boolean(eDisponible),
        ubicacion: eUbicacion,
        role: eRole,
      };

      // 🔹 Si el usuario es ASISTENTE, enviamos su abogado responsable
      if (eRole === 'ASISTENTE') {
        payload.abogadoJefe = eAbogadoJefe ? Number(eAbogadoJefe) : null;
      } else {
        // Otros roles no deben tener abogado jefe
        payload.abogadoJefe = null;
      }

      const res = await fetch(`${API_URL}/abogados/${selected._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeader() },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        setMensaje('✅ Datos actualizados');
        await fetchAbogados();
        const updated = (Array.isArray(abogados) ? abogados : []).find(
          x => String(x._id) === String(selected._id)
        );
        if (updated) pickForEdit(updated);
      } else {
        setMensaje(`❌ Error al actualizar: ${data?.mensaje || 'Operación inválida'}`);
      }
    } catch {
      setMensaje('⚠️ Error al conectar con el servidor');
    } finally {
      setSavingData(false);
    }
  };

  /* ---------- Guardar contraseña ---------- */
  const savePassword = async () => {
    if (!selected?._id) return;
    if (!pwd1 || pwd1 !== pwd2) {
      setMensaje('❌ Las contraseñas no coinciden');
      return;
    }
    setSavingPwd(true);
    setMensaje('');
    try {
      const res = await fetch(`${API_URL}/abogados/${selected._id}/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeader() },
        body: JSON.stringify({ password: pwd1 }),
      });
      const data = await res.json();
      if (res.ok) {
        setMensaje('✅ Contraseña actualizada');
        setPwd1('');
        setPwd2('');
      } else {
        setMensaje(`❌ Error al actualizar contraseña: ${data?.mensaje || 'Operación inválida'}`);
      }
    } catch {
      setMensaje('⚠️ Error al conectar con el servidor');
    } finally {
      setSavingPwd(false);
    }
  };

  /* ---------- Render ---------- */
  // mismo mensaje de siempre, con color según haya salido bien o mal
  const aviso = mensaje && (
    <p className={`abg-aviso ${mensaje.startsWith('✅') ? 'ok' : ''}`} role="status">{mensaje.replace(/^(✅|❌|⚠️)\s*/u, '')}</p>
  );

  if (!isAdmin) {
    return (
      <div className="abg">
        <h2>Permiso requerido</h2>
        <p>Solo un administrador puede acceder a este módulo.</p>
      </div>
    );
  }

  const jefeDe = (a) => (rolDe(a) === 'ASISTENTE' ? abogados.find((x) => String(x._id) === String(a.abogadoJefe))?.nombre : '');
  const visibles = filtered.filter(GRUPOS[grupo]);

  const columnas = [
    {
      field: 'nombre', headerName: 'Nombre', flex: 1.6, minWidth: 260,
      renderCell: (p) => (
        <div className="abg-persona">
          <span className={`abg-inicial ${rolDe(p.row).toLowerCase()}`}>{iniciales(p.row.nombre)}</span>
          <div><b>{p.row.nombre}</b><small>ID {p.row._id}</small></div>
        </div>
      ),
    },
    {
      field: 'role', headerName: 'Rol', flex: 1.2, minWidth: 220, valueGetter: (_v, a) => nombreRol(a.role),
      renderCell: (p) => (
        <div className="abg-doble">
          <span>{p.value}</span>
          {rolDe(p.row) === 'ASISTENTE' && <small>{jefeDe(p.row) ? `Responsable: ${jefeDe(p.row)}` : 'Sin responsable asignado'}</small>}
        </div>
      ),
    },
    {
      field: 'orden', headerName: 'Turno', flex: 0.5, minWidth: 90, type: 'number', align: 'center', headerAlign: 'center',
      renderCell: (p) => <span className="abg-turno">{p.value ?? '—'}</span>,
    },
    {
      field: 'ubicacion', headerName: 'Ubicación', flex: 0.7, minWidth: 130, valueGetter: (_v, a) => a.ubicacion || 'sin sala',
      renderCell: (p) => (/^(-+|sin sala)$/i.test(p.value) ? <span className="abg-vacio">Sin sala</span> : p.value),
    },
    {
      field: 'disponible', headerName: 'Disponible', flex: 0.6, minWidth: 130,
      valueGetter: (_v, a) => ((a.disponible ?? true) ? 'Sí' : 'No'),
      renderCell: (p) => <span className={`abg-estado ${p.value === 'No' ? 'no' : ''}`}><i />{p.value}</span>,
    },
  ];

  return (
    <div className="abg" data-sin-mayusculas>
      <div className="abg-barra">
        <Buscador value={q} onChange={setQ} placeholder="Buscar abogado por nombre o ID" sx={{ flex: 1, minWidth: 260 }} />
        <Segmentos
          label="Filtrar por rol" value={grupo} onChange={setGrupo}
          opciones={[['todos', 'Todos'], ['abogados', 'Abogados'], ['asistentes', 'Asistentes'], ['otros', 'Otros']].map(([valor, texto]) => ({ valor, texto, conteo: filtered.filter(GRUPOS[valor]).length }))}
        />
        <Boton tipo="primario" grande onClick={() => { setMensaje(''); setAlta(true); }}>+ Registrar abogado</Boton>
      </div>

      {!selected && !alta && aviso}

      <div className="abg-tabla">
        <DataGrid
          autoHeight
          rows={visibles}
          columns={columnas}
          getRowId={(a) => a._id}
          loading={listLoading}
          rowHeight={46}
          columnHeaderHeight={44}
          disableRowSelectionOnClick
          pageSizeOptions={[10, 15]}
          initialState={{ pagination: { paginationModel: { pageSize: 10 } } }}
          onRowClick={(p) => pickForEdit(p.row)}
        />
      </div>

      <Ventana
        abierta={alta} onCerrar={() => { setAlta(false); setMensaje(''); }} titulo="Registrar abogado"
        acciones={<Boton tipo="primario" type="submit" form="abg-alta">Registrar</Boton>}
      >
        <form id="abg-alta" className="abg-campos" onSubmit={handleSubmit} data-sin-mayusculas>
          <CampoTexto label="Nombre del abogado *" value={nombre} onChange={setNombre} required placeholder="Ej. lic. Juan Pérez" />
          <CampoTexto label="Orden de turno *" type="number" value={turno} onChange={setTurno} required placeholder="Ej. 1, 2, 3…" />
          <Selector label="Rol *" value={nRole} onChange={setNRole} opciones={ROLES.map(([valor, texto]) => ({ valor, texto }))} sx={{ width: '100%' }} />
          {nRole === 'ASISTENTE' && (
            <Selector
              label="Abogado responsable" value={nJefe} onChange={setNJefe} textoVacio="Sin asignar" sx={{ width: '100%' }}
              opciones={abogadosSoloAbogados.map((a) => ({ valor: String(a._id), texto: `${a._id} — ${a.nombre}` }))}
            />
          )}
        </form>
        {aviso}
      </Ventana>

      <Ventana
        abierta={!!selected} onCerrar={() => { setSelected(null); setMensaje(''); }} ancho="md"
        titulo={selected?.nombre || ''} subtitulo={selected ? `ID ${selected._id} · ${nombreRol(selected.role)}` : ''}
      >
        <div data-sin-mayusculas>
          {aviso}
          <div className="abg-dos">
            <section className="abg-campos">
              <h4>Datos</h4>
              <CampoTexto label="Nombre" value={eNombre} onChange={setENombre} />
              <div className="abg-par">
                <CampoTexto label="Orden de turno" type="number" value={eOrden} onChange={setEOrden} />
                <CampoTexto label="Ubicación" value={eUbicacion} onChange={setEUbicacion} placeholder="sin sala / Sala 1…" />
              </div>
              <Selector label="Rol" placeholder={nombreRol(eRole)} value={eRole} onChange={setERole} opciones={ROLES.map(([valor, texto]) => ({ valor, texto }))} sx={{ width: '100%' }} />
              {eRole === 'ASISTENTE' && (
                <div>
                  <Selector
                    label="Abogado responsable" value={String(eAbogadoJefe ?? '')} onChange={setEAbogadoJefe} textoVacio="Sin asignar" sx={{ width: '100%' }}
                    opciones={abogadosSoloAbogados.map((a) => ({ valor: String(a._id), texto: `${a._id} — ${a.nombre}` }))}
                  />
                  <small>Este abogado será el responsable en Protocolito y en los reportes de este asistente.</small>
                </div>
              )}
              <label className="abg-switch">
                <Switch size="small" checked={eDisponible} onChange={(e) => setEDisponible(e.target.checked)} />
                <span>Disponible: <b>{eDisponible ? 'Sí' : 'No'}</b></span>
              </label>
              <Boton tipo="primario" grande fullWidth ocupado={savingData} onClick={saveData}>{savingData ? 'Guardando…' : 'Guardar cambios'}</Boton>
            </section>

            <section className="abg-campos">
              <h4>Contraseña</h4>
              <CampoTexto label="Nueva contraseña" type="password" value={pwd1} onChange={setPwd1} autoComplete="new-password" />
              <CampoTexto label="Confirmar contraseña" type="password" value={pwd2} onChange={setPwd2} autoComplete="new-password" />
              <Boton tipo="suave" grande fullWidth ocupado={savingPwd} onClick={savePassword}>{savingPwd ? 'Actualizando…' : 'Actualizar contraseña'}</Boton>

              {selected?.role === 'ABOGADO' && (
                <div className="abg-asistentes">
                  <h4>Asistentes asignados</h4>
                  {asistentesDeSeleccionado.length === 0 ? (
                    <p>No hay asistentes asignados aún.</p>
                  ) : (
                    <ul>{asistentesDeSeleccionado.map((a) => <li key={a._id}>{a._id} — {a.nombre}</li>)}</ul>
                  )}
                  <small>Para cambiar los asistentes, edita cada usuario con rol Asistente y asigna su abogado responsable.</small>
                </div>
              )}
            </section>
          </div>
        </div>
      </Ventana>
    </div>
  );
}
