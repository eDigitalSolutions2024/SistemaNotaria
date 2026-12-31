// frontend/src/components/anuncios/AnunciosAdmin.jsx
// Panel de ADMIN: redactar y enviar un anuncio manual a todos los usuarios
// (en vivo vía Socket.io) y consultar el historial con quién ya lo vio.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import CampaignIcon from '@mui/icons-material/Campaign';
import HistoryIcon from '@mui/icons-material/History';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import PriorityHighIcon from '@mui/icons-material/PriorityHigh';
import GroupsIcon from '@mui/icons-material/Groups';
import PersonSearchIcon from '@mui/icons-material/PersonSearch';
import SendIcon from '@mui/icons-material/Send';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ScheduleIcon from '@mui/icons-material/Schedule';
import { Chip } from '@mui/material';
import Ventana, { Datos, Seccion } from '../ui/Ventana';
import Boton from '../ui/Boton';
import { notificar } from '../ui/flotantes';
import siluetas from '../ui/Siluetas';
import Buscador from '../ui/Buscador';
import coincide from '../ui/coincide';
import Selector from '../ui/Selector';
import Calendario from '../ui/Calendario';
import CalendarioMensual, { diaISO } from '../ui/CalendarioMensual';
import CampoTexto from '../ui/CampoTexto';
import Encabezado from '../ui/Encabezado';
import Opciones from '../ui/Opciones';
import Paginacion from '../ui/Paginacion';
import Tarjeta from '../ui/Tarjeta';
import useAltoDisponible from '../ui/useAltoDisponible';
import SelectorMultiple from '../ui/SelectorMultiple';
import usePreferencia from '../ui/usePreferencia';
import useDireccion from '../ui/useDireccion';
import AnuncioImagenes from './AnuncioImagenes';
import '../ui/base.css';
import { useAuth } from '../../auth/AuthContext';
import { fmtFechaHora, ROLES } from './anunciosConstants';
import { confirmar } from '../ui/dialogos';
import './anuncios.css';
import AttachFileIcon from '@mui/icons-material/AttachFile';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const MAX_IMAGENES = 4;
const MAX_MB = 5;

const alternar = (lista, v) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);
const destinatarios = (a) => [...(a.destinatarioRoles || []), ...(a.destinatarios || []).map((d) => d.usuarioNombre)];

// Quién ya lo vio (y cuándo) y quién falta, en dos listas alineadas.
function Lecturas({ anuncio, usuarios }) {
  const vistos = [...(anuncio.vistoPor || [])].sort((x, y) => new Date(x.vistoEn) - new Date(y.vistoEn));
  const yaVieron = new Set(vistos.map((v) => Number(v.usuarioId)));
  const ids = new Set((anuncio.destinatarios || []).map((d) => Number(d.usuarioId)));
  const roles = new Set(anuncio.destinatarioRoles || []);
  const faltan = usuarios
    .filter((u) => anuncio.alcance !== 'SEGMENTO' || ids.has(Number(u._id)) || roles.has(u.role))
    .filter((u) => !yaVieron.has(Number(u._id)))
    .sort((x, y) => String(x.nombre).localeCompare(String(y.nombre), 'es'));
  return (
    <>
      <Seccion titulo={`Visto por ${anuncio.vistoCount} de ${anuncio.totalObjetivo}`}>
        {!vistos.length ? <span className="ui-conteo">Nadie lo ha visto todavía.</span> : (
          <ul className="anuncios-lecturas">
            {vistos.map((v) => <li key={v.usuarioId}><span className="ui-may">{v.usuarioNombre || v.usuarioId}</span><small>{fmtFechaHora(v.vistoEn)}</small></li>)}
          </ul>
        )}
      </Seccion>
      {faltan.length > 0 && (
        <Seccion titulo={`Faltan por verlo (${faltan.length})`}>
          <ul className="anuncios-lecturas faltan">
            {faltan.map((u) => <li key={u._id}><span className="ui-may">{u.nombre}</span></li>)}
          </ul>
        </Seccion>
      )}
    </>
  );
}

// horas cada 15 minutos, de 6:00 a 22:00
const HORAS = Array.from({ length: 65 }, (_, i) => {
  const m = 360 + i * 15;
  const valor = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return { valor, texto: `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'a.m.' : 'p.m.'}` };
});
const PESTANAS = [
  { id: 'nuevo', texto: 'Nuevo anuncio', Icono: CampaignIcon },
  { id: 'calendario', texto: 'Programados', Icono: CalendarMonthIcon },
  { id: 'historial', texto: 'Historial', Icono: HistoryIcon },
];
const DETALLE = {
  nuevo: 'Redacta un aviso y envíalo en vivo o prográmalo.',
  calendario: 'Avisos programados y enviados, día por día.',
  historial: 'Lo que se ha enviado y quién lo ha visto.',
};

export default function AnunciosAdmin() {
  const { token } = useAuth();
  const [refPantalla, alto] = useAltoDisponible();
  const authCfg = useMemo(() => ({ headers: { Authorization: `Bearer ${token}` } }), [token]);

  const [titulo, setTitulo] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [urgencia, setUrgencia] = useState('NORMAL');
  const [alcance, setAlcance] = useState('TODOS');
  const [rolesElegidos, setRolesElegidos] = useState([]);
  const [usuariosElegidos, setUsuariosElegidos] = useState([]); // ids
  const [abogados, setAbogados] = useState([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [imagenes, setImagenes] = useState([]); // [{ file, url }]
  const [arrastrando, setArrastrando] = useState(false);
  const inputFileRef = useRef(null);

  const agregarImagenes = useCallback((files) => {
    const lista = Array.from(files || []).filter((f) => /^image\/(png|jpe?g|gif|webp)$/.test(f.type));
    if (!lista.length) {
      setError('Solo se aceptan imágenes PNG, JPG, GIF o WEBP.');
      return;
    }
    setError('');
    setImagenes((prev) => {
      const nuevas = [];
      for (const f of lista) {
        if (prev.length + nuevas.length >= MAX_IMAGENES) {
          setError(`Máximo ${MAX_IMAGENES} imágenes por anuncio.`);
          break;
        }
        if (f.size > MAX_MB * 1024 * 1024) {
          setError(`Cada imagen debe pesar máximo ${MAX_MB} MB.`);
          continue;
        }
        nuevas.push({ file: f, url: URL.createObjectURL(f) });
      }
      return [...prev, ...nuevas];
    });
  }, []);

  const quitarImagen = (idx) => {
    setImagenes((prev) => {
      URL.revokeObjectURL(prev[idx]?.url);
      return prev.filter((_, i) => i !== idx);
    });
  };

  // Ctrl+V con una captura en el portapapeles (Win+Shift+S, PrtScn, etc.)
  const onPegar = (e) => {
    const files = Array.from(e.clipboardData?.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length) {
      e.preventDefault();
      agregarImagenes(files);
    }
  };

  const [historial, setHistorial] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [enviados, setEnviados] = useState(0);
  const [expandidoId, setExpandidoId] = useState(null); // anuncio abierto en detalle
  const [vista, setVista] = usePreferencia('anuncios.pestana', 'nuevo', ['nuevo', 'calendario', 'historial']);
  const anim = useDireccion(['nuevo', 'calendario', 'historial'].indexOf(vista));
  const [limit, setLimit] = usePreferencia('anuncios.porPagina', 10, [10, 15]);
  const [page, setPage] = useState(1);
  const [busqueda, setBusqueda] = useState('');
  const [filtroUrgencia, setFiltroUrgencia] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [cuando, setCuando] = useState('AHORA');
  const [fecha, setFecha] = useState('');
  const [hora, setHora] = useState('09:00');
  const [diaElegido, setDiaElegido] = useState(() => diaISO(new Date()));
  useEffect(() => setPage(1), [busqueda, filtroUrgencia, filtroEstado, limit]);

  useEffect(() => {
    axios.get(`${API}/abogados`, authCfg)
      .then(({ data }) => setAbogados(Array.isArray(data) ? data : []))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const cargarHistorial = useCallback(async () => {
    setCargando(true);
    try {
      const { data } = await axios.get(`${API}/anuncios`, { ...authCfg, params: { limit: 100 } });
      setHistorial(data?.data?.items || []);
    } catch {
      // deja el historial como estaba
    } finally {
      setCargando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => { cargarHistorial(); }, [cargarHistorial]);

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    if (!titulo.trim() || !mensaje.trim()) {
      setError('Título y mensaje son obligatorios.');
      return;
    }
    if (alcance === 'SEGMENTO' && !rolesElegidos.length && !usuariosElegidos.length) {
      setError('Elige al menos un rol o un usuario para un anuncio segmentado.');
      return;
    }
    let programadoPara = null;
    if (cuando === 'PROGRAMADO') {
      const d = fecha && new Date(`${fecha}T${hora}:00`);
      if (!d || d <= new Date()) {
        setError('Elige una fecha y hora futuras.');
        return;
      }
      programadoPara = d.toISOString();
    }
    setEnviando(true);
    try {
      const fd = new FormData();
      fd.append('titulo', titulo);
      fd.append('mensaje', mensaje);
      fd.append('urgencia', urgencia);
      fd.append('alcance', alcance);
      fd.append('destinatarioRoles', JSON.stringify(alcance === 'SEGMENTO' ? rolesElegidos : []));
      fd.append('destinatarioIds', JSON.stringify(alcance === 'SEGMENTO' ? usuariosElegidos : []));
      if (programadoPara) fd.append('programadoPara', programadoPara);
      imagenes.forEach((im) => fd.append('imagenes', im.file, im.file.name || 'captura.png'));
      await axios.post(`${API}/anuncios`, fd, authCfg);
      imagenes.forEach((im) => URL.revokeObjectURL(im.url));
      setImagenes([]);
      setTitulo('');
      setMensaje('');
      setUrgencia('NORMAL');
      setAlcance('TODOS');
      setRolesElegidos([]);
      setUsuariosElegidos([]);
      setCuando('AHORA');
      setFecha('');
      cargarHistorial();
      notificar(programadoPara ? 'Aviso programado.' : 'Anuncio enviado.');
      setEnviados((n) => n + 1);
      if (programadoPara) {
        setDiaElegido(diaISO(new Date(programadoPara)));
        setVista('calendario');
      }
    } catch (err) {
      setError(err?.response?.data?.msg || 'Error enviando el anuncio.');
    } finally {
      setEnviando(false);
    }
  };

  const desactivar = async (id, programado) => {
    const pregunta = programado ? '¿Cancelar este aviso programado? No se enviará.' : '¿Desactivar este anuncio? Dejará de mostrarse a los usuarios.';
    if (!(await confirmar(pregunta))) return;
    try {
      await axios.patch(`${API}/anuncios/${id}/desactivar`, {}, authCfg);
      notificar(programado ? 'Aviso cancelado.' : 'Anuncio desactivado.');
      cargarHistorial();
    } catch {
      // silencioso
    }
  };

  const estadoDe = (a) => (!a.activo ? 'INACTIVO' : a.pendienteEnvio ? 'PROGRAMADO' : 'ACTIVO');
  const fechaDe = (a) => new Date(a.programadoPara || a.createdAt);
  const eventos = historial.map((a) => ({
    id: a._id, fecha: fechaDe(a), texto: a.titulo,
    tono: !a.activo ? 'gris' : a.urgencia === 'URGENTE' ? 'rojo' : 'azul',
  }));
  const delDia = historial.filter((a) => diaISO(fechaDe(a)) === diaElegido).sort((a, b) => fechaDe(a) - fechaDe(b));
  const programarDia = () => { setCuando('PROGRAMADO'); setFecha(diaElegido); setVista('nuevo'); };
  const texto = busqueda.trim().toLowerCase();
  const filtrados = historial.filter((a) => (!texto || coincide(texto, a.titulo, a.mensaje, a.creadoPorNombre, estadoDe(a), a.urgencia, fechaDe(a) ? new Date(fechaDe(a)).toLocaleDateString('es-MX') : ''))
    && (!filtroUrgencia || (a.urgencia === 'URGENTE' ? 'URGENTE' : 'NORMAL') === filtroUrgencia)
    && (!filtroEstado || estadoDe(a) === filtroEstado));
  const totalPages = Math.max(1, Math.ceil(filtrados.length / limit));
  const pagina = filtrados.slice((page - 1) * limit, page * limit);
  const abierto = historial.find((a) => a._id === expandidoId);

  const nombresElegidos = abogados.filter((a) => usuariosElegidos.includes(a._id)).map((a) => a.nombre);
  const paraQuien = alcance === 'TODOS' ? 'Todos los usuarios' : [...rolesElegidos, ...nombresElegidos].join(', ') || 'Aún no eliges a nadie';

  return (
    <div ref={refPantalla} className="ui-pantalla ui-llena anuncios-admin" style={{ height: alto }}>
      <Encabezado titulo="Anuncios" Icono={CampaignIcon} detalle={DETALLE[vista]} pestanas={PESTANAS} activa={vista} onCambiar={setVista} />

      {vista === 'nuevo' && (
        <form key="nuevo" className={`anuncios-nuevo ui-cuerpo ${anim}`} onSubmit={enviar} onPaste={onPegar}>
          <Tarjeta titulo="Contenido">
            <CampoTexto label="Título" value={titulo} onChange={setTitulo} />
            <CampoTexto label="Mensaje" value={mensaje} onChange={setMensaje} renglones={6} />
            <div
              className={`anuncios-drop${arrastrando ? ' is-over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
              onDragLeave={() => setArrastrando(false)}
              onDrop={(e) => { e.preventDefault(); setArrastrando(false); agregarImagenes(e.dataTransfer.files); }}
            >
              <input
                ref={inputFileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden
                onChange={(e) => { agregarImagenes(e.target.files); e.target.value = ''; }}
              />
              <Boton tipo="borde" startIcon={<ImageOutlinedIcon />} onClick={() => inputFileRef.current?.click()} disabled={imagenes.length >= MAX_IMAGENES}>
                Adjuntar captura
              </Boton>
              <span className="anuncios-drop-hint">o Ctrl+V / arrastrar (máx. {MAX_IMAGENES}, {MAX_MB} MB)</span>
              {imagenes.length > 0 && (
                <div className="anuncios-thumbs">
                  {imagenes.map((im, i) => (
                    <div className="anuncios-thumb datos-entrada" key={im.url}>
                      <img src={im.url} alt={`Captura ${i + 1}`} />
                      <button type="button" title="Quitar" onClick={() => quitarImagen(i)}>×</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Tarjeta>

          <Tarjeta titulo="Envío">
            <Opciones value={urgencia} onChange={setUrgencia} opciones={[
              { valor: 'NORMAL', titulo: 'Normal', detalle: 'No bloquea', Icono: NotificationsNoneIcon },
              { valor: 'URGENTE', titulo: 'Urgente', detalle: 'Bloquea la pantalla', Icono: PriorityHighIcon, tono: 'rojo' },
            ]} />
            <Opciones value={alcance} onChange={setAlcance} opciones={[
              { valor: 'TODOS', titulo: 'Todos', detalle: 'Todo el equipo', Icono: GroupsIcon },
              { valor: 'SEGMENTO', titulo: 'Específicos', detalle: 'Rol o persona', Icono: PersonSearchIcon },
            ]} />
            {alcance === 'SEGMENTO' && (
              <div className="anuncios-segmento anim-subseccion">
                <SelectorMultiple
                  label="Por rol" textoVacio="Ningún rol" values={rolesElegidos}
                  opciones={ROLES.map((r) => ({ valor: r, texto: r }))}
                  onToggle={(r) => setRolesElegidos((prev) => alternar(prev, r))}
                />
                <SelectorMultiple
                  label="O usuarios específicos" textoVacio="Ningún usuario" values={usuariosElegidos}
                  opciones={abogados.map((a) => ({ valor: a._id, texto: `${a.nombre} (${a.role})` }))}
                  onToggle={(id) => setUsuariosElegidos((prev) => alternar(prev, id))}
                />
              </div>
            )}
            <Opciones value={cuando} onChange={setCuando} opciones={[
              { valor: 'AHORA', titulo: 'Ahora', detalle: 'Se envía al instante', Icono: SendIcon },
              { valor: 'PROGRAMADO', titulo: 'Programar', detalle: 'Fecha y hora', Icono: ScheduleIcon },
            ]} />
            {cuando === 'PROGRAMADO' && (
              <div className="anuncios-cuando anim-subseccion">
                <Calendario label="Fecha" value={fecha} onChange={setFecha} min={diaISO(new Date())} sx={{ width: 'auto' }} />
                <Selector label="Hora" value={hora} onChange={setHora} opciones={HORAS} sx={{ minWidth: 0 }} />
              </div>
            )}
          </Tarjeta>

          <Tarjeta titulo="Vista previa" className="anuncios-previa">
            <div className={`anuncios-muestra${urgencia === 'URGENTE' ? ' urgente' : ''}`}>
              <span className="anuncios-muestra-tipo">{urgencia === 'URGENTE' ? 'Urgente' : 'Aviso'}</span>
              <strong>{titulo || 'Título del anuncio'}</strong>
              <p>{mensaje || 'Aquí aparecerá el mensaje.'}</p>
              {imagenes.length > 0 && <div className="anuncios-thumbs">{imagenes.map((im) => <img key={im.url} src={im.url} alt="" />)}</div>}
            </div>
            <div className="anuncios-para"><span>Para</span>{paraQuien}</div>
            {cuando === 'PROGRAMADO' && <div className="anuncios-para"><span>Cuándo</span>{fecha ? fmtFechaHora(new Date(`${fecha}T${hora}:00`)) : 'Elige la fecha'}</div>}
            {error && <div className="anuncios-error">{error}</div>}
            <Boton type="submit" tipo="primario" grande fullWidth listo={enviados} startIcon={cuando === 'PROGRAMADO' ? <ScheduleIcon /> : <SendIcon />} disabled={enviando}>
              {enviando ? 'Guardando…' : cuando === 'PROGRAMADO' ? 'Programar aviso' : alcance === 'SEGMENTO' ? 'Enviar a segmento' : 'Enviar a todos'}
            </Boton>
          </Tarjeta>
        </form>
      )}

      {vista === 'calendario' && (
        <div key="calendario" className={`anuncios-agenda ui-cuerpo ${anim}`}>
          <Tarjeta className="anuncios-mes">
            <CalendarioMensual eventos={eventos} elegido={diaElegido} onElegir={setDiaElegido} />
          </Tarjeta>
          <Tarjeta titulo={new Date(`${diaElegido}T00:00:00`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })} className="anuncios-dia">
            <div className="anuncios-dia-lista">
              {delDia.length === 0 && <span className="ui-conteo">No hay avisos este día.</span>}
              {delDia.map((a) => (
                <button type="button" key={a._id} className="anuncios-dia-aviso datos-entrada" onClick={() => setExpandidoId(a._id)}>
                  <span>{fechaDe(a).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}</span>
                  <strong>{a.titulo}</strong>
                  <small>{{ INACTIVO: a.pendienteEnvio ? 'Cancelado' : 'Desactivado', PROGRAMADO: 'Programado', ACTIVO: 'Enviado' }[estadoDe(a)]}</small>
                </button>
              ))}
            </div>
            <Boton
              tipo="primario" grande fullWidth startIcon={<ScheduleIcon />} onClick={programarDia}
              disabled={diaElegido < diaISO(new Date())}
            >
              {diaElegido < diaISO(new Date()) ? 'Ese día ya pasó' : 'Programar para este día'}
            </Boton>
          </Tarjeta>
        </div>
      )}

      {vista === 'historial' && (
        <div key="historial" className={`ui-cuerpo ui-columna ${anim}`}>
          <div className="ui-toolbar ui-filtros">
            <Buscador label="Buscar" placeholder="Ej. junta, urgente, programado…" value={busqueda} onChange={setBusqueda} sx={{ flex: 1, minWidth: 240 }} />
            <Selector label="Urgencia" textoVacio="Todas" value={filtroUrgencia} onChange={setFiltroUrgencia} opciones={[{ valor: 'NORMAL', texto: 'Normal' }, { valor: 'URGENTE', texto: 'Urgente' }]} />
            <Selector label="Estado" textoVacio="Todos" value={filtroEstado} onChange={setFiltroEstado} opciones={[{ valor: 'ACTIVO', texto: 'Enviados' }, { valor: 'PROGRAMADO', texto: 'Programados' }, { valor: 'INACTIVO', texto: 'Desactivados' }]} />
          </div>

          <div className="ui-table-wrap">
            <table className="ui-table ui-bitacora">
              <colgroup>
                <col style={{ width: '15%' }} /><col style={{ width: '15%' }} /><col style={{ width: '12%' }} /><col style={{ width: '9%' }} /><col style={{ width: '13%' }} /><col style={{ width: '13%' }} /><col style={{ width: '8%' }} /><col style={{ width: '15%' }} />
              </colgroup>
              <thead>
                <tr><th>Fecha</th><th>Título</th><th>Tipo</th><th>Urgencia</th><th>Dirigido a</th><th>Enviado por</th><th>Vistos</th><th></th></tr>
              </thead>
              <tbody key={`${page}-${limit}`}>
                {pagina.map((a) => {
                  const para = a.alcance !== 'SEGMENTO' ? [] : destinatarios(a);
                  return (
                    <tr key={a._id} className={`clic${a.activo ? '' : ' apagado'}`} tabIndex={0} title="Ver detalle" onClick={() => setExpandidoId(a._id)} onKeyDown={(e) => e.key === 'Enter' && setExpandidoId(a._id)}>
                      <td title={a.pendienteEnvio ? 'Programado' : undefined}>{a.pendienteEnvio && <ScheduleIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />}{fmtFechaHora(fechaDe(a))}</td>
                      <td><strong>{a.titulo}</strong>{(a.imagenes || []).length > 0 && <span title={`${a.imagenes.length} captura(s) adjunta(s)`}> <AttachFileIcon fontSize="inherit" />{a.imagenes.length}</span>}</td>
                      <td><span className="ui-accion">{a.tipo === 'AUTOMATICO' ? 'Automático' : 'Manual'}</span></td>
                      <td><span className={`ui-accion${a.urgencia === 'URGENTE' ? ' alerta' : ''}`}>{a.urgencia === 'URGENTE' ? 'Urgente' : 'Normal'}</span></td>
                      <td title={para.join(', ')}>{a.alcance !== 'SEGMENTO' ? 'Todos' : `${para[0] || '—'}${para.length > 1 ? ` +${para.length - 1}` : ''}`}</td>
                      <td className="bit-nombre">{a.creadoPorNombre || '—'}</td>
                      <td><strong>{a.vistoCount} / {a.totalObjetivo}</strong></td>
                      <td>
                        {a.activo
                          ? <Boton tipo="peligro" onClick={(e) => { e.stopPropagation(); desactivar(a._id, a.pendienteEnvio); }}>{a.pendienteEnvio ? 'Cancelar' : 'Desactivar'}</Boton>
                          : <span className="ui-estado">{a.pendienteEnvio ? 'Cancelado' : 'Desactivado'}</span>}
                      </td>
                    </tr>
                  );
                })}
                {cargando && !pagina.length ? siluetas(limit, 8) : Array.from({ length: Math.max(0, limit - pagina.length) }, (_, i) => (
                  <tr key={`vacio${i}`} className="vacio">
                    <td colSpan={8}>{i === 0 && pagina.length === 0 ? (cargando ? 'Cargando…' : historial.length ? 'Ningún anuncio coincide.' : 'Todavía no se ha enviado ningún anuncio.') : '\u00a0'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Paginacion total={filtrados.length} nombre="anuncios" pagina={page} paginas={totalPages} onPagina={setPage} porPagina={limit} onPorPagina={setLimit} />
        </div>
      )}

      <Ventana
        abierta={!!abierto} onCerrar={() => setExpandidoId(null)}
        titulo={abierto?.titulo || ''}
        subtitulo={abierto ? `${abierto.pendienteEnvio ? 'Programado para' : 'Enviado el'} ${fmtFechaHora(fechaDe(abierto))}` : ''}
        Icono={abierto?.urgencia === 'URGENTE' ? PriorityHighIcon : CampaignIcon}
        tono={abierto?.urgencia === 'URGENTE' ? 'rojo' : 'azul'}
        acciones={abierto?.activo && <Boton tipo="peligro" onClick={() => desactivar(abierto._id, abierto.pendienteEnvio)}>{abierto.pendienteEnvio ? 'Cancelar envío' : 'Desactivar'}</Boton>}
      >
        {abierto && (
          <>
            <Datos filas={[
              ['Creado por', abierto.creadoPorNombre || '—'],
              ['Urgencia', abierto.urgencia === 'URGENTE' ? 'Urgente' : 'Normal'],
              ['Estado', { INACTIVO: abierto.pendienteEnvio ? 'Cancelado' : 'Desactivado', PROGRAMADO: 'Programado', ACTIVO: 'Enviado' }[estadoDe(abierto)]],
              ['Tipo', abierto.tipo === 'AUTOMATICO' ? 'Automático' : 'Manual'],
            ]} />
            <Seccion titulo="Mensaje">
              <p className="ui-texto">{abierto.mensaje}</p>
              <AnuncioImagenes anuncio={abierto} />
            </Seccion>
            <Seccion titulo="Dirigido a">
              <div className="anuncios-chips">
                {abierto.alcance !== 'SEGMENTO' ? <Chip size="small" label="Todos" /> : destinatarios(abierto).map((n) => <Chip key={n} size="small" label={n} />)}
              </div>
            </Seccion>
            <Lecturas anuncio={abierto} usuarios={abogados} />
          </>
        )}
      </Ventana>
    </div>
  );
}
