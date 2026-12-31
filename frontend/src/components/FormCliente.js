import React, { useState, useEffect, useRef } from 'react';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import '../css/estilos.css';
import { Switch } from '@mui/material';
import ForumOutlinedIcon from '@mui/icons-material/ForumOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import RequestQuoteOutlinedIcon from '@mui/icons-material/RequestQuoteOutlined';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import AgendarCita from './AgendarCita';
import CitaDeHoy, { SIN_EVENTO } from './CitaDeHoy';
import ClienteRepetido from './ClienteRepetido';
import { confirmar } from './ui/dialogos';
import Boton from './ui/Boton';
import CampoTexto from './ui/CampoTexto';
import Opciones from './ui/Opciones';
import SelectorForm from './ui/SelectorForm';
import Tarjeta from './ui/Tarjeta';
import '../css/RegistrarCliente.css';
import API_URL from '../api';
import { useAuth } from '../auth/AuthContext';

export default function FormCliente({ onCreado }) {
  const { user, role } = useAuth();
  const rolNorm = String(role || '').toUpperCase();
  // ABOGADO/ASISTENTE solo pueden registrar clientes para sí mismos —
  // RECEPCION/ADMIN sí pueden repartir a cualquiera del equipo.
  const bloqueadoASiMismo = rolNorm === 'ABOGADO' || rolNorm === 'ASISTENTE';

  const [nombres, setNombres] = useState('');
  const [paterno, setPaterno] = useState('');
  const [materno, setMaterno] = useState('');
  const [sinMaterno, setSinMaterno] = useState(false);
  const [cita, setCita] = useState(null); // datos de partida de la ventana de cita
  const [llegada, setLlegada] = useState({ eventoId: '', salaId: null }); // cita con la que llega y sala (null = sin decidir)
  const [haySalas, setHaySalas] = useState(false);
  const [calendarioLeido, setCalendarioLeido] = useState(true);
  const nombre = [nombres, paterno, sinMaterno ? '' : materno].map((x) => x.trim()).filter(Boolean).join(' ');
  const esCita = (servicio) => servicio === 'Cita';
  const [telefono, setTelefono] = useState('');               // se enviará como numero_telefono
  const [tipoServicio, setTipoServicio] = useState('');       // obligatorio
  const [tieneCita, setTieneCita] = useState(false);          // ocultamos "Sin cita"; solo mostramos "Con cita"
  const [mensaje, setMensaje] = useState('');
  const [abogadoPreferido, setAbogadoPreferido] = useState('');
  const [abogados, setAbogados] = useState([]);

  // errores de validación por campo
  const [errors, setErrors] = useState({ nombre: '', nombres: '', paterno: '', materno: '', telefono: '', tipoServicio: '', abogado: '' });



  useEffect(() => {
    const obtenerAbogados = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await fetch(`${API_URL}/abogados`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const data = await res.json();
        setAbogados(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error('Error al cargar abogados:', error);
      }
    };
    obtenerAbogados();
  }, []);

  // Si el rol está bloqueado a sí mismo, fija el abogado en cuanto sepamos
  // quién es (el backend lo vuelve a forzar de todos modos, esto es solo UX).
  useEffect(() => {
    if (bloqueadoASiMismo && user?.id != null) {
      setAbogadoPreferido(String(user.id));
    }
  }, [bloqueadoASiMismo, user]);

  const stripAccents = (s='') =>
  String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const isAllSameLetter = (word) => {
  const w = stripAccents(word).toLowerCase().replace(/[^a-zñ]/g, '');
  if (w.length < 4) return false;
  return /^([a-zñ])\1+$/.test(w); // aaaa, bbbb...
};

const hasLowVariety = (full) => {
  const letters = stripAccents(full).toLowerCase().replace(/[^a-zñ]/g, '');
  if (letters.length < 8) return false;
  const freq = {};
  for (const ch of letters) freq[ch] = (freq[ch] || 0) + 1;
  const max = Math.max(...Object.values(freq));
  return (max / letters.length) >= 0.8; // 80% misma letra
};


  const validate = () => {
  const newErrors = { nombre: '', nombres: '', paterno: '', materno: '', telefono: '', tipoServicio: '', abogado: '' };
  if (!nombres.trim()) newErrors.nombres = 'Capture el nombre.';
  if (!paterno.trim()) newErrors.paterno = 'Capture el apellido paterno.';
  if (!sinMaterno && !materno.trim()) newErrors.materno = 'Capture el apellido materno.';

  // ✅ NOMBRE (super blindado)
  const n = (nombre || '').trim().replace(/\s+/g, ' ');
  const nNorm = stripAccents(n).toLowerCase();

  if (!n) {
    newErrors.nombre = 'Por favor ingresa el nombre del cliente.';
  } else if (!/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ'. -]+$/.test(n)) {
    newErrors.nombre = 'El nombre solo puede contener letras, espacios, guion y apóstrofe.';
  } else if (n.length < 8) {
    newErrors.nombre = 'Captura el nombre completo (mínimo 8 caracteres).';
  } else {
    const parts = n.split(' ').filter(Boolean);
    // MA. (María) y J. (José) sí vienen así en las identificaciones
    const abreviado = /^(ma|j)\.?$/i;
    const rara = parts.find((p) => {
      const x = stripAccents(p).toLowerCase().replace(/[^a-zñ]/g, '');
      return (p.includes('.') && !abreviado.test(p)) || (x.length >= 3 && !/[aeiouy]/.test(x)) || /(.)\1\1/.test(x);
    });
    if (rara || abreviado.test(parts[parts.length - 1])) {
      newErrors.nombre = rara ? `"${rara}" no parece un nombre. Escríbalo completo, como en su identificación.` : 'Falta el apellido.';
    } else if (parts.length < 2) {
      newErrors.nombre = 'Captura Nombre y Apellido.';
    } else {
      const banned = /\b(cliente|test|prueba|demo|asdf|qwerty|desconocido|sin nombre)\b/i;
      if (banned.test(nNorm)) {
        newErrors.nombre = 'No se permiten nombres genéricos como "Cliente", "Test", etc.';
      } else if (/^cliente(\s*\d+|\s*[a-zñ])?$/.test(nNorm.replace(/\s+/g, ''))) {
        newErrors.nombre = 'No se permiten nombres tipo "Cliente 1" o "Cliente X".';
      } else if (parts.some(p => isAllSameLetter(p))) {
        newErrors.nombre = 'El nombre parece inválido (letras repetidas). Captura el nombre real.';
      } else if (hasLowVariety(n)) {
        newErrors.nombre = 'El nombre parece inválido (relleno). Captura el nombre real.';
      } else {
        // evita "Juan X"
        const tokens = parts
          .map(p => stripAccents(p).toLowerCase().replace(/[^a-zñ]/g, ''))
          .filter(Boolean);

        if (tokens[1] && /^[a-zñ]$/.test(tokens[1]) && tokens[1] !== 'j') {
          newErrors.nombre = 'Captura el apellido real (no se permite "X").';
        }
      }
    }
  }

  // ✅ Teléfono
  const telRaw = (telefono || '').trim();
  const digits = telRaw.replace(/\D/g, '');
  if (!digits) {
    newErrors.telefono = 'Por favor ingresa el número de teléfono.';
  } else if (digits.length < 10) {
    newErrors.telefono = 'El teléfono debe ser un numero valido.';
  }

  // ✅ Tipo de servicio
  if (!tipoServicio) {
    newErrors.tipoServicio = 'Selecciona el tipo de servicio.';
  }

  // ✅ Abogado obligatorio (con o sin cita)
if (!abogadoPreferido) {
  newErrors.abogado = 'Selecciona un abogado.';
}


  // con cita hay que decir cuál (o que no está en el calendario)
  const faltaCita = tieneCita && !['Cita', 'Presupuesto'].includes(tipoServicio) && calendarioLeido && !llegada.eventoId;
  const faltaSala = haySalas && !['Cita', 'Presupuesto'].includes(tipoServicio) && llegada.salaId === null;
  setErrors({ ...newErrors, cita: faltaCita ? 'Elija su cita.' : faltaSala ? 'Elija la sala o «Sin sala por ahora».' : '' });
  if (faltaCita || faltaSala) return false;

  return !newErrors.nombres && !newErrors.paterno && !newErrors.materno && !newErrors.nombre && !newErrors.telefono && !newErrors.tipoServicio && !newErrors.abogado;

};


  // para que no se use como atajo: se confirma contra la identificación
  const marcarSinMaterno = async () => {
    if (sinMaterno) return setSinMaterno(false);
    if (await confirmar('¿Revisó su identificación y de verdad no tiene apellido materno? Si aún no la ha visto, pídasela antes de continuar. (Marcarlo no bloquea nada para continuar, pero siempre es necesario revisar para completar los datos correctamente.)')) {
      setSinMaterno(true);
      setMaterno('');
    }
    return undefined;
  };

  const limpiarNombre = () => { setNombres(''); setPaterno(''); setMaterno(''); setSinMaterno(false); };

  const citaCreada = () => {
    setMensaje(`Cita agendada para ${nombre}.`);
    limpiarNombre();
    setTelefono('');
    setTipoServicio('');
    setAbogadoPreferido(bloqueadoASiMismo && user?.id != null ? String(user.id) : '');
  };

  // ya hay alguien parecido registrado hoy: se muestra antes de dejar duplicarlo
  const [repetido, setRepetido] = useState(null);

  const limpiarTodo = () => {
    limpiarNombre();
    setTelefono('');
    setTipoServicio('');
    setTieneCita(false);
    setAbogadoPreferido(bloqueadoASiMismo && user?.id != null ? String(user.id) : '');
    setLlegada({ eventoId: '', salaId: null });
    setErrors({});
    setMensaje('');
  };

  const enviandoRef = useRef(false); // evita registrar dos veces al mismo cliente
  const handleSubmit = async (e, motivoRepetido = '') => {
    e?.preventDefault();
    setMensaje('');

    if (!validate()) return;

    // Agendar cita: no registra llegada ni ocupa abogado; solo se guarda en el calendario
    if (esCita(tipoServicio)) {
      const atiende = abogados.find((a) => String(a._id) === String(abogadoPreferido))?.nombre || user?.nombre || '';
      setCita({ subject: nombre, atiende, atiendeId: Number(abogadoPreferido), pideSala: true, body: `Cliente: ${nombre}\nTeléfono: ${telefono}\nAtiende: ${atiende}` });
      return;
    }

    if (enviandoRef.current) return;
    enviandoRef.current = true;
    try {
      const abogadoAsignadoNum = abogadoPreferido !== '' ? Number(abogadoPreferido) : null;


      const payload = {
        nombre,
        nombres: nombres.trim(),
        primer_apellido: paterno.trim(),
        segundo_apellido: sinMaterno ? '' : materno.trim(),
        numero_telefono: telefono.trim(),
        servicio: tipoServicio,                 // obligatorio
        tieneCita: Boolean(tieneCita),
        abogado_preferido: abogadoAsignadoNum,
        abogado_asignado: abogadoAsignadoNum,
        citaEventoId: tieneCita && llegada.eventoId !== SIN_EVENTO ? llegada.eventoId : '',
        citaSalaId: llegada.salaId || '',
        motivoRepetido,
      };

      const token = localStorage.getItem('token');
      const response = await fetch(`${API_URL}/clientes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (response.status === 409 && data?.code === 'CLIENTE_REPETIDO') {
        setRepetido(data.existentes);
        return;
      }
      setRepetido(null);

      if (response.ok) {
        setMensaje(
          data?.abogado
            ? `Cliente registrado con ID ${data.cliente?._id} y asignado al abogado ${data.abogado?.nombre || ''}`
            : `Cliente registrado con ID ${data.cliente?._id}`
        );
        if (data?.sala) setMensaje((m) => `${m}. Pasa a ${data.sala}.`);
        if (data?.avisoSala) setMensaje((m) => `${m}. Sin sala: ${data.avisoSala}`);
        setLlegada({ eventoId: '', salaId: null });

        onCreado && onCreado(data.cliente);

        // reset (si el rol está bloqueado a sí mismo, se re-fija en vez de
        // dejarlo en blanco, ya que no puede elegir a nadie más de todos modos)
        limpiarNombre();
        setTelefono('');
        setTipoServicio('');
        setTieneCita(false);
        setAbogadoPreferido(bloqueadoASiMismo && user?.id != null ? String(user.id) : '');
        setErrors({});

      } else {
        setMensaje('Error: ' + (data?.mensaje || 'No se pudo registrar'));
      }
    } catch (error) {
      setMensaje('Error al conectar con el servidor');
    } finally {
      enviandoRef.current = false;
    }
  };

  const bien = mensaje.startsWith('Cliente registrado') || mensaje.startsWith('Cita agendada');

  return (
    <Tarjeta titulo="Nuevo cliente" Icono={PersonAddIcon}>
      <AgendarCita inicial={cita} onCerrar={() => setCita(null)} onCreada={citaCreada} />
      <ClienteRepetido
        existentes={repetido} rol={user?.role || user?.rol} onCerrar={() => setRepetido(null)}
        onUsar={(cliente, destino) => {
          setRepetido(null);
          limpiarTodo();
          if (!destino) { setMensaje(`No se registró de nuevo. Use el cliente #${cliente.id}: ${cliente.nombre}.`); return; }
          sessionStorage.setItem('clienteParaTramite', JSON.stringify(cliente));
          window.dispatchEvent(new CustomEvent('ir-seccion', { detail: destino }));
        }}
        onOtro={(motivo) => handleSubmit(null, motivo)}
      />
      <form className="rcl-form" onSubmit={handleSubmit} noValidate>
        <div className="rcl-nombre">
          <CampoTexto label="Nombre(s) *" value={nombres} onChange={setNombres} error={!!(errors.nombres || errors.nombre)} helperText={errors.nombres || errors.nombre} />
          <CampoTexto label="Apellido paterno *" value={paterno} onChange={setPaterno} error={!!errors.paterno} helperText={errors.paterno} />
          <CampoTexto label={sinMaterno ? 'Apellido materno' : 'Apellido materno *'} value={sinMaterno ? '' : materno} onChange={setMaterno} disabled={sinMaterno} error={!!errors.materno} helperText={errors.materno} />
        </div>
        <div className="rcl-par">
          <CampoTexto
            label="Número de teléfono *" type="tel" placeholder="Ej. 6560000000" value={telefono}
            error={!!errors.telefono} helperText={errors.telefono}
            onChange={(valor) => {
              // permitir solo dígitos y un '+' inicial; limitar a 20 caracteres
              let v = valor.replace(/[^\d+]/g, '');
              if (v.includes('+')) v = '+' + v.replace(/\+/g, '').replace(/[^\d]/g, '');
              setTelefono(v.slice(0, 20));
            }}
          />
        </div>

        <div>
          <span className="rcl-rotulo">¿A qué viene? *</span>
          <Opciones
            value={tipoServicio} onChange={setTipoServicio}
            opciones={[
              { valor: 'Asesoría', titulo: 'Asesoría', Icono: ForumOutlinedIcon },
              { valor: 'Trámite', titulo: 'Trámite', Icono: DescriptionOutlinedIcon },
              { valor: 'Presupuesto', titulo: 'Presupuesto', Icono: RequestQuoteOutlinedIcon },
              { valor: 'Cita', titulo: 'Agendar cita', Icono: EventOutlinedIcon },
            ]}
          />
          {errors.tipoServicio && <small className="rcl-error">{errors.tipoServicio}</small>}
        </div>

        <div className="rcl-marcas">
          {!esCita(tipoServicio) && (
            <label className="rcl-cita">
              <Switch size="small" checked={tieneCita} onChange={() => setTieneCita((prev) => !prev)} />
              <span>Viene con cita</span>
            </label>
          )}
          <label className="rcl-cita">
            <Switch size="small" checked={sinMaterno} onChange={marcarSinMaterno} />
            <span>No tiene apellido materno</span>
          </label>
        </div>

        <div>
          {bloqueadoASiMismo ? (
            // ABOGADO/ASISTENTE no pueden asignar el cliente a alguien más (el backend igual lo fuerza)
            <CampoTexto label="Abogado" value={user?.nombre || 'Tú'} onChange={() => {}} disabled title="Solo puedes registrar clientes asignados a ti mismo" />
          ) : (
            <SelectorForm
              label={tieneCita ? 'Abogado con el que tiene cita *' : 'Abogado que lo atiende *'}
              value={abogadoPreferido} onChange={setAbogadoPreferido} placeholder="Busque por nombre" sinBusqueda={false}
              opciones={(abogados || [])
                .filter((a) => ['abogado', 'asistente'].includes(String(a.role || '').toLowerCase()))
                .map((a) => ({ valor: String(a._id), texto: a.nombre }))}
            />
          )}
          {errors.abogado && <small className="rcl-error">{errors.abogado}</small>}
        </div>

        {!['Cita', 'Presupuesto'].includes(tipoServicio) && (
          <div>
            <CitaDeHoy
              conCita={tieneCita} onSalas={setHaySalas}
              eventoId={llegada.eventoId} salaId={llegada.salaId}
              onSinCalendario={() => setCalendarioLeido(false)}
              onElegir={({ eventoId, salaId, cita: elegida }) => {
                setLlegada({ eventoId, salaId });
                // el calendario dice con quién es: se propone ese abogado
                const palabras = String(elegida?.calendario || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter((x) => x.length > 2);
                const suyo = !abogadoPreferido && palabras.length > 1 && abogados.find((a) => {
                  const n = String(a.nombre).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
                  return palabras.every((x) => n.includes(x));
                });
                if (suyo) setAbogadoPreferido(String(suyo._id));
              }}
            />
            {errors.cita && <small className="rcl-error">{errors.cita}</small>}
          </div>
        )}

        {mensaje && <p className={`rcl-aviso ${bien ? 'ok' : ''}`} role="status">{mensaje}</p>}

        <Boton tipo="primario" grande fullWidth type="submit">{esCita(tipoServicio) ? 'Elegir fecha y hora' : 'Registrar cliente'}</Boton>
      </form>
    </Tarjeta>
  );
}
