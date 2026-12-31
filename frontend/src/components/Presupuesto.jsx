import React, { useEffect, useMemo, useState } from 'react';
import RequestQuoteIcon from '@mui/icons-material/RequestQuote';
import { Flotante } from './ui/flotantes';
import axios from 'axios';
import '../css/Presupuesto.css';
import SelectorForm from './ui/SelectorForm';
import Ventana from './ui/Ventana';
import CampoTexto from './ui/CampoTexto';
import Boton from './ui/Boton';
import ManageSearchIcon from '@mui/icons-material/ManageSearch';
import { pedirTexto, confirmar } from './ui/dialogos';
import { Switch } from '@mui/material';
import Presencia from './ui/Presencia';
import PersonAddAltOutlinedIcon from '@mui/icons-material/PersonAddAltOutlined';
import { useAuth } from '../auth/AuthContext';
import { attachAuthInterceptor } from '../auth/httpAuth';
import ConsultarPresupuestosModal from "../components/ConsultarPresupuestosModal";
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';

const api = axios.create({
  baseURL: process.env.REACT_APP_API_URL || 'http://localhost:8010/api',
  withCredentials: true,
});

// Esta instancia es propia (axios.create), no hereda el header Authorization
// que AuthContext pone en el axios global — hay que adjuntarlo aquí también,
// si no, el backend nunca ve quién eres (req.user queda undefined).
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Tampoco hereda el interceptor de 401 del axios global — sin esto, un
// token muerto (expirado o inválido) se quedaba como error silencioso en
// pantalla en vez de regresarte al login.
attachAuthInterceptor(api);

const REGISTRO_PUBLICO_TABLAS = {
  2026: [
    { min: 0, max: 100001, fee: 3127 },
    { min: 100001, max: 200001, fee: 4375 },
    { min: 200001, max: 400001, fee: 8538 },
    { min: 400001, max: 700001, fee: 14782 },
    { min: 700001, max: Infinity, fee: 21025 },
  ],
};

const getRegistroPublicoFee = (year, valorOperacion) => {
  const tabla = REGISTRO_PUBLICO_TABLAS[year];
  if (!tabla) return 0;
  const tramo = tabla.find((t) => valorOperacion >= t.min && valorOperacion < t.max);
  return tramo ? tramo.fee : 0;
};

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const parseNum = (v) => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return isNaN(n) ? 0 : n;
};


const MIN_TOTAL_HONORARIOS = 5000;


const CARGOS = [
  ['isr', 'I.S.R.'],
  ['isrAdquisicion', 'I.S.R. Adquisición'],
  ['traslacionDominio', 'Traslación de Dominio'],
  ['traslacionDominio2', 'Traslación de dominio (2)'],
  ['traslacionDominioRecargos', 'Traslación dominio recargos'],
  ['registroPublico', 'Registro público'],
  ['registroPubVtaHip', 'Reg. pub. Vta/Hipot.'],
  ['registroPubPoderes', 'Reg. pub. poderes'],
  ['registroPubOtros', 'Reg. pub. otros'],
  ['registroPublicoRecargos', 'Reg. pub. recargos'],
];
const OTROS_CARGOS = [
  ['solicPermiso', 'Solicitud permiso'],
  ['avisoPermiso', 'Aviso permiso'],
  ['ivaLocalComerc', 'IVA local comerc.'],
  ['actosJuridicos', 'Actos jurídicos'],
  ['costoAvaluo', 'Costo avalúo'],
  ['gastosGestiones', 'Gastos y gestiones'],
  ['impuestoCedular', 'Impuesto cedular'],
  ['impuestoPredial', 'Impuesto predial'],
  ['tramiteForaneo', 'Trámite foráneo'],
  ['otrosConceptos', 'Otros conceptos'],
  ['certificados1', 'Certificados (1)'],
  ['certificados2', 'Certificados (2)'],
  ['certificados3', 'Certificados (3)'],
];

const pesos = (n) => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

// cantidad con signo de pesos; en gris lo que calcula el sistema
function Dinero({ calculado, ...resto }) {
  return (
    <span className={`pres-dinero${calculado ? ' calculado' : ''}`}>
      <input type="number" step="0.01" {...resto} />
    </span>
  );
}

const initialForm = {
  clienteId: '',

  responsable: '',
  tipoTramite: { value: 'Compraventa', label: 'Compraventa' },

  avaluo: '',
  valorOperacion: '',
  valorTerreno: '',
  valorConstruccion: '',
  anioRegistro: { value: 2026, label: '2026' },

  cargos: {
    isr: '',
    isrAdquisicion: '',
    traslacionDominio: '',
    traslacionDominio2: '',
    traslacionDominioRecargos: '',
    registroPublico: '',
    registroPubVtaHip: '',
    registroPubPoderes: '',
    registroPubOtros: '',
    registroPublicoRecargos: '',
    solicPermiso: '',
    avisoPermiso: '',
    ivaLocalComerc: '',
    actosJuridicos: 0,
    costoAvaluo: '',
    gastosGestiones: '',
    impuestoCedular: '',
    impuestoPredial: '',
    tramiteForaneo: '',
    otrosConceptos: '',
    certificados1: '',
    certificados2: '',
    certificados3: '',
  },

  honorariosCalc: {
    porcentaje: { value: 10, label: '10%' },
    honorarios: '',
    iva: '',
    subtotal: '',
    retencionIsr: '',
    retencionIva: '',
    totalHonorarios: '',
  },

  observaciones: '',
};

export default function Presupuesto() {
  const { user, role } = useAuth();
  const isAdmin = String(role || '').toUpperCase() === 'ADMIN';

  const getUserName = (u) =>
    (u?.nombre || u?.name || u?.fullName || u?.username || '').trim();

  const [form, setForm] = useState(() => ({
    ...initialForm,
    responsable: getUserName(user) || '',
  }));

  const [clientes, setClientes] = useState([]);
  const [loadingClientes, setLoadingClientes] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [openConsulta, setOpenConsulta] = useState(false);

  // Modo edición: cuando trae un valor, "Guardar" ya no crea un presupuesto
  // nuevo — actualiza este mismo (PUT), previo motivo obligatorio.
  const [editingId, setEditingId] = useState(null);
  const [motivoModalOpen, setMotivoModalOpen] = useState(false);
  const [motivoTexto, setMotivoTexto] = useState('');
  const [solicitanteId, setSolicitanteId] = useState('');
  const [pendingEditBody, setPendingEditBody] = useState(null);
  const [savingMotivo, setSavingMotivo] = useState(false);
  const [motivoError, setMotivoError] = useState('');

  // Abogados para "¿quién pidió este cambio?" — el ADMIN ejecuta la edición,
  // pero la petición casi siempre viene de un abogado; se registra aparte.
  const [abogadosList, setAbogadosList] = useState([]);
  const [abogadosError, setAbogadosError] = useState('');
  useEffect(() => {
    api.get('/recibos/abogados')
      .then((res) => setAbogadosList(res.data?.data || []))
      .catch((err) => {
        console.error('Error al cargar abogados:', err);
        const detalle =
          err.response?.data?.mensaje || err.response?.data?.msg || err.message;
        setAbogadosError(
          `No se pudo cargar la lista de abogados (${err.response?.status || 'sin conexión'}: ${detalle}). Recarga la página o vuelve a iniciar sesión.`
        );
      });
  }, []);

  const cancelarEdicion = () => {
    setEditingId(null);
    setSolicitanteId('');
    setForm({ ...initialForm, responsable: getUserName(user) || '' });
  };

  const [openClienteExpress, setOpenClienteExpress] = useState(false);
const [express, setExpress] = useState({ nombres: '', paterno: '', materno: '' });
const [errorExpress, setErrorExpress] = useState('');
const [savingClienteExpress, setSavingClienteExpress] = useState(false);

  useEffect(() => {
    console.log('[DEBUG form.clienteId]', form.clienteId);
  }, [form.clienteId]);

  const tramiteOptions = useMemo(
    () => [
      { value: 'Compraventa', label: 'Compraventa' },
      { value: 'Donacion', label: 'Donación' },
      { value: 'Adjudicacion', label: 'Adjudicación' },
      { value: 'Protocolizacion', label: 'Protocolización' },
      {
        value: 'Protocolizacion de Fusion/Subdivision',
        label: 'Protocolización de Fusión/Subdivisión'
      },
      {
        value: 'Garantia Hipotecaria',
        label: 'Garantía Hipotecaria'
      }
    ],
    []
  );

  const anioRegistroOptions = useMemo(() => {
    return Object.keys(REGISTRO_PUBLICO_TABLAS)
      .map((y) => Number(y))
      .sort((a, b) => b - a)
      .map((y) => ({ value: y, label: String(y) }));
  }, []);

  const porcentajeHonorariosOptions = useMemo(() => {
  // 1.0 a 10.0 en incrementos de 0.5 => 19 valores
  return Array.from({ length: 19 }, (_, i) => {
    const v = 1 + i * 0.5;

    // evita el típico 2.5000000004
    const clean = Math.round(v * 10) / 10;

    // label bonito: 2% en vez de 2.0%
    const labelNum = Number.isInteger(clean) ? String(clean) : clean.toFixed(1);

    return { value: clean, label: `${labelNum}%` };
  });
}, []);


  // Cliente seleccionado completo (para obtener idCliente number)
  const selectedCliente = useMemo(() => {
    const id = form.clienteId;
    if (!id) return null;
    return (clientes || []).find(c => (c._id || c.id) === id) || null;
  }, [clientes, form.clienteId]);

  // idCliente numérico (2001, 2002...) para filtrar en el modal si tu backend lo soporta
  const clienteIdNumber = useMemo(() => {
    const n = Number(selectedCliente?.idCliente || selectedCliente?.idClienteNumero || '');
    return Number.isFinite(n) ? n : null;
  }, [selectedCliente]);

  const fetchClientes = async () => {
  try {
    setLoadingClientes(true);
    setError('');
    const res = await api.get('/clientes/by-servicio', {
      params: { servicio: 'Presupuesto' }
    });
    setClientes(res.data || []);
    return res.data || [];
  } catch (err) {
    console.error(err);
    setError('Error al cargar clientes');
    return [];
  } finally {
    setLoadingClientes(false);
  }
};

useEffect(() => {
  fetchClientes();
}, []);

 const clienteOptions = useMemo(() => {
  const list = [...(clientes || [])]
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  return list.map((c) => ({
    value: c._id || c.id || c._doc?._id,
    label: `${c.idCliente || c.idClienteNumero || c.id || ''} - ${c.nombre || c.nombreCliente || ''}`,
  }));
}, [clientes]);

  const selectedClienteOption = useMemo(() => {
    return clienteOptions.find((o) => o.value === form.clienteId) || null;
  }, [clienteOptions, form.clienteId]);

  const handleBasicChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleCargoChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({
      ...prev,
      cargos: { ...prev.cargos, [name]: value },
    }));
  };

  const handleHonorarioChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({
      ...prev,
      honorariosCalc: { ...prev.honorariosCalc, [name]: value },
    }));
  };

  const handleClienteChange = (option) => {
    console.log('[DEBUG handleClienteChange option]', option);
    setForm((prev) => ({
      ...prev,
      clienteId: option?.value || '',
    }));
  };


  const handleCrearClienteExpress = async () => {
  setError('');
  setSuccess('');

  const nombres = express.nombres.trim();
  const paterno = express.paterno.trim();
  const materno = express.sinMaterno ? '' : express.materno.trim();
  setErrorExpress('');

  if (nombres.length < 2 || paterno.length < 2 || (!express.sinMaterno && materno.length < 2)) {
    setErrorExpress(express.sinMaterno ? 'Escribe el nombre y el apellido del cliente.' : 'Escribe el nombre, el apellido paterno y el materno del cliente.');
    return;
  }
  const nombre = [nombres, paterno, materno].filter(Boolean).join(' ');

  try {
    setSavingClienteExpress(true);

    const body = {
      nombre,
      nombres,
      primer_apellido: paterno,
      segundo_apellido: materno,
      servicio: 'Presupuesto',
      responsable: form.responsable || '',
    };

    let res;
    try {
      res = await api.post('/clientes/express-presupuesto', body);
    } catch (err) {
      // ya hay alguien parecido registrado hoy: solo continúa con un motivo
      if (err.response?.data?.code !== 'CLIENTE_REPETIDO') throw err;
      const motivo = await pedirTexto(`${err.response.data.mensaje} Si es el mismo, cierre y elíjalo en la lista. Si es otra persona u otro presupuesto, escriba el motivo:`);
      if (!motivo || motivo.trim().length < 5) throw err;
      res = await api.post('/clientes/express-presupuesto', { ...body, motivoRepetido: motivo.trim() });
    }

    const nuevoCliente = res.data;

    await fetchClientes();

    const nuevoId =
      nuevoCliente?._id ||
      nuevoCliente?.id ||
      nuevoCliente?.cliente?._id ||
      '';

    if (nuevoId) {
      setForm((prev) => ({
        ...prev,
        clienteId: nuevoId,
      }));
    }

    setOpenClienteExpress(false);
    setSuccess('Cliente express creado correctamente');
  } catch (err) {
    console.error(err);
    // el aviso del servidor se muestra dentro de la ventana
    setErrorExpress(err.response?.data?.mensaje || err.response?.data?.message || 'Error al crear cliente express');
  } finally {
    setSavingClienteExpress(false);
  }
};

  // avalúo = valorOperacion
  useEffect(() => {
    setForm((prev) => ({ ...prev, avaluo: prev.valorOperacion }));
  }, [form.valorOperacion]);

  const datosCalculo = useMemo(() => {
    const valorOperacion = parseNum(form.valorOperacion);
    const valorTerreno = parseNum(form.valorTerreno);
    const valorConstruccion = parseNum(form.valorConstruccion);

    const terrenoCapturado = String(form.valorTerreno).trim() !== '';
    const construccionCapturado = String(form.valorConstruccion).trim() !== '';
    const operacionCapturada = String(form.valorOperacion).trim() !== '';

    const toCents = (n) => Math.round((Number(n) + Number.EPSILON) * 100);
    const suma = valorTerreno + valorConstruccion;

    const coincide =
      operacionCapturada &&
      terrenoCapturado &&
      construccionCapturado &&
      toCents(valorTerreno) + toCents(valorConstruccion) === toCents(valorOperacion);

    return {
      valorOperacion,
      suma,
      coincide,
      puedeContinuar: operacionCapturada && terrenoCapturado && construccionCapturado && coincide,
    };
  }, [form.valorOperacion, form.valorTerreno, form.valorConstruccion]);

  // Traslación dominio (auto) — en modo edición se captura a mano, no se
  // recalcula (si no, cualquier corrección manual se pisaría solita).
  useEffect(() => {
  if (editingId) return;
  if (!datosCalculo.puedeContinuar) return;

  const valorOperacion = parseNum(form.valorOperacion);
  const tramite = form.tipoTramite?.value || 'Compraventa';

  // 🔥 CASO ESPECIAL
  if (
  tramite === 'Protocolizacion de Fusion/Subdivision' ||
  tramite === 'Garantia Hipotecaria'
) {
    setForm((prev) => ({
      ...prev,
      cargos: { ...prev.cargos, traslacionDominio: 0 },
    }));
    return;
  }

  const rateBase = tramite === 'Compraventa' ? 0.02 : 0.01;

  const base = valorOperacion * rateBase;
  const valorUniversitario = base * 0.04;
  const total = base + valorUniversitario;

  setForm((prev) => ({
    ...prev,
    cargos: { ...prev.cargos, traslacionDominio: round2(total) },
  }));
}, [editingId, datosCalculo.puedeContinuar, form.valorOperacion, form.tipoTramite]);



  // Registro público (auto) — igual, se congela en modo edición.
 useEffect(() => {
  if (editingId) return;
  if (!datosCalculo.puedeContinuar) return;

  const tramite = form.tipoTramite?.value || 'Compraventa';
  const year = form.anioRegistro?.value || 2026;

  // 🔥 CASO ESPECIAL
 // 🔥 Protocolización = tarifa mínima
if (tramite === 'Protocolizacion de Fusion/Subdivision') {
  const tabla = REGISTRO_PUBLICO_TABLAS[year];
  const minFee = tabla?.[0]?.fee || 0;

  setForm((prev) => ({
    ...prev,
    cargos: { ...prev.cargos, registroPublico: minFee },
  }));

  return;
}

// 🔥 Garantía hipotecaria = tarifa máxima
if (tramite === 'Garantia Hipotecaria') {
  const tabla = REGISTRO_PUBLICO_TABLAS[year];
  const maxFee = tabla?.[tabla.length - 1]?.fee || 0;

  setForm((prev) => ({
    ...prev,
    cargos: { ...prev.cargos, registroPublico: maxFee },
  }));

  return;
}

  const valorOperacion = parseNum(form.valorOperacion);
  const fee = getRegistroPublicoFee(year, valorOperacion);

  setForm((prev) => ({
    ...prev,
    cargos: { ...prev.cargos, registroPublico: fee },
  }));
}, [
  editingId,
  datosCalculo.puedeContinuar,
  form.valorOperacion,
  form.anioRegistro,
  form.tipoTramite, // 🔥 IMPORTANTE
]);



  // Honorarios (auto)
  useEffect(() => {
    if (!datosCalculo.puedeContinuar) return;

    const valorOperacion = parseNum(form.valorOperacion);
    const pct = form.honorariosCalc.porcentaje?.value || 0;

    const subtotal = valorOperacion * (pct / 100);
    const iva = subtotal * 0.16;
    const totalHonorarios = subtotal + iva;

    setForm((prev) => ({
      ...prev,
      honorariosCalc: {
        ...prev.honorariosCalc,
        subtotal: round2(subtotal),
        iva: round2(iva),
        totalHonorarios: round2(totalHonorarios),
        honorarios: round2(subtotal),
      },
    }));
  }, [datosCalculo.puedeContinuar, form.valorOperacion, form.honorariosCalc.porcentaje]);

  // Gastos y gestiones (auto) — también se congela en modo edición.
  useEffect(() => {
    if (editingId) return;
    if (!datosCalculo.puedeContinuar) return;
    const valorOperacion = parseNum(form.valorOperacion);
    let gastos = 0;
    if (valorOperacion <= 300000) gastos = 1500;
    else if (valorOperacion <= 750000) gastos = 2000;
    else gastos = 2500;
    setForm((prev) => ({
      ...prev,
      cargos: { ...prev.cargos, gastosGestiones: gastos },
    }));
  }, [editingId, datosCalculo.puedeContinuar, form.valorOperacion]);

  const bloquearAbajo = !datosCalculo.puedeContinuar;

  const totalCargos = useMemo(() => {
    return Object.values(form.cargos).reduce((sum, v) => sum + parseNum(v), 0);
  }, [form.cargos]);

  const totalHonorariosNum = useMemo(() => parseNum(form.honorariosCalc.totalHonorarios), [
    form.honorariosCalc.totalHonorarios,
  ]);

const honorariosMinOk = useMemo(
  () => totalHonorariosNum >= MIN_TOTAL_HONORARIOS,
  [totalHonorariosNum]
);


  const totalPresupuesto = useMemo(() => totalCargos + totalHonorariosNum, [
    totalCargos,
    totalHonorariosNum,
  ]);

  // solo para el resumen: suma de una columna
  const sumaDe = (lista) => lista.reduce((s, [name]) => s + parseNum(form.cargos[name]), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    console.log('CLIENTE AL ENVIAR (clienteId):', form.clienteId);

    if (!form.clienteId) {
      setError('Selecciona un cliente válido');
      return;
    }

    if (!datosCalculo.puedeContinuar) {
      setError('Primero captura Valor de operación, Valor Terreno y Valor Construcción y verifica que la suma coincida.');
      return;
    }

    if (totalHonorariosNum < MIN_TOTAL_HONORARIOS) {
  setError(
    `El total de honorarios debe ser mínimo ${MIN_TOTAL_HONORARIOS.toLocaleString('es-MX', {
      style: 'currency',
      currency: 'MXN',
    })}.`
  );
  return;
}


    const body = {
      // ⚠️ así lo tienes hoy: manda _id string
      cliente: form.clienteId,

      responsable: form.responsable || undefined,
      tipoTramite: form.tipoTramite?.value || 'Compraventa',

      avaluo: parseNum(form.valorOperacion),
      valorOperacion: parseNum(form.valorOperacion),
      valorTerreno: parseNum(form.valorTerreno),
      valorConstruccion: parseNum(form.valorConstruccion),

      anioRegistro: form.anioRegistro?.value || 2026,

      cargos: Object.fromEntries(Object.entries(form.cargos).map(([k, v]) => [k, parseNum(v)])),

      honorariosCalc: {
        ...Object.fromEntries(Object.entries(form.honorariosCalc).map(([k, v]) => [k, parseNum(v)])),
        porcentaje: form.honorariosCalc.porcentaje?.value || 0,
      },

      porcentajeHonorarios: form.honorariosCalc.porcentaje?.value || 0,
      totalPresupuesto,
      observaciones: form.observaciones || undefined,
    };

    // 🔒 Modo edición: no se manda directo — primero se pide el motivo.
    // No se incluye "responsable" para no pisar el nombre de quien lo creó
    // originalmente; quién hizo ESTA modificación queda en PresupuestoVersion.
    if (editingId) {
      const { responsable, ...bodySinResponsable } = body;
      setPendingEditBody(bodySinResponsable);
      setMotivoTexto('');
      setSolicitanteId('');
      setMotivoError('');
      setMotivoModalOpen(true);
      return;
    }

    try {
      setSaving(true);
      const res = await api.post('/presupuestos', body);

      setSuccess('Presupuesto guardado correctamente');

      const id = res.data?._id;
      if (id) {
        const base = api.defaults.baseURL.replace(/\/$/, '');
        window.open(`${base}/presupuestos/${id}/pdf`, '_blank');
      }

      setForm((prev) => ({
        ...initialForm,
        clienteId: prev.clienteId,
        responsable: getUserName(user) || '',
      }));
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || 'Error al guardar presupuesto');
    } finally {
      setSaving(false);
    }
  };

  const confirmarEdicionConMotivo = async () => {
    if (!motivoTexto.trim()) {
      setMotivoError('Indica el motivo de la modificación.');
      return;
    }
    if (!solicitanteId) {
      setMotivoError('Indica qué abogado solicitó este cambio.');
      return;
    }
    if (!editingId || !pendingEditBody) return;

    try {
      setSavingMotivo(true);
      setMotivoError('');

      const res = await api.put(`/presupuestos/${editingId}`, {
        ...pendingEditBody,
        motivo: motivoTexto.trim(),
        abogadoSolicitanteId: solicitanteId,
      });

      setSuccess('Presupuesto actualizado correctamente');
      setMotivoModalOpen(false);
      setPendingEditBody(null);
      setMotivoTexto('');
      setSolicitanteId('');

      const id = res.data?._id || editingId;
      const base = api.defaults.baseURL.replace(/\/$/, '');
      window.open(`${base}/presupuestos/${id}/pdf`, '_blank');

      setEditingId(null);
      setForm({ ...initialForm, responsable: getUserName(user) || '' });
    } catch (err) {
      console.error(err);
      setMotivoError(err.response?.data?.message || 'Error al guardar los cambios');
    } finally {
      setSavingMotivo(false);
    }
  };

  return (
    <div className="pres-page">

      {/* ✅ Header con botón arriba */}
      <div className="pres-header" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h1 className="con-icono"><span className="titulo-icono"><RequestQuoteIcon /></span>Presupuesto</h1>
          <p>
            {editingId
              ? 'Editando un presupuesto existente — se guardará como nueva versión con motivo.'
              : 'Calcula honorarios y cargos para el cliente seleccionado.'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          {editingId && (
            <button type="button" className="pres-btn" onClick={cancelarEdicion}>
              Cancelar edición
            </button>
          )}
          <Boton tipo="primario" grande className="pres-consultar" startIcon={<ManageSearchIcon />} onClick={() => setOpenConsulta(true)}>
            Consultar presupuestos
          </Boton>
        </div>
      </div>

      {error && <div className="pres-alert pres-alert-error">{error}</div>}
      <Flotante mensaje={success} />

      <form className="pres-layout" onSubmit={handleSubmit}>
        <div className="pres-principal">
          <section className="pres-card">
            <div className="pres-datos">
              <div className="pres-cliente">
                <SelectorForm
                  label="Cliente" value={form.clienteId} texto={selectedClienteOption?.label || ''}
                  placeholder={loadingClientes ? 'Cargando…' : 'Selecciona un cliente...'}
                  opciones={clienteOptions.map((o) => ({ valor: o.value, texto: o.label }))}
                  onChange={(v) => handleClienteChange(clienteOptions.find((o) => o.value === v) || null)}
                />
                <button
                  type="button"
                  className="pres-btn pres-cliente-btn"
                  onClick={() => {
                    setExpress({ nombres: '', paterno: '', materno: '' });
                    setErrorExpress('');
                    setErrorExpress('');
                    setOpenClienteExpress(true);
                  }}
                >
                  + Cliente express
                </button>
              </div>

              <SelectorForm
                label="Tipo de trámite" limpiable={false} sinBusqueda
                value={form.tipoTramite?.value} texto={form.tipoTramite?.label || ''}
                opciones={tramiteOptions.map((o) => ({ valor: o.value, texto: o.label }))}
                onChange={(v) => setForm((p) => ({ ...p, tipoTramite: tramiteOptions.find((o) => o.value === v) }))}
              />
              <SelectorForm
                label="Año Derechos Registro" limpiable={false}
                value={form.anioRegistro?.value} texto={form.anioRegistro?.label || ''}
                opciones={anioRegistroOptions.map((o) => ({ valor: o.value, texto: o.label }))}
                onChange={(v) => setForm((p) => ({ ...p, anioRegistro: anioRegistroOptions.find((o) => o.value === v) }))}
              />
              <div className="pres-field">
                <label>Responsable / Abogado</label>
                <input readOnly type="text" name="responsable" className="pres-auto" value={form.responsable} />
              </div>
            </div>

            <div className="pres-valores">
              {[
                ['valorOperacion', 'Valor de operación'],
                ['valorTerreno', 'Valor Terreno'],
                ['valorConstruccion', 'Valor Construcción'],
              ].map(([name, label]) => (
                <div className="pres-field" key={name}>
                  <label>{label}</label>
                  <Dinero name={name} value={form[name]} onChange={handleBasicChange} />
                </div>
              ))}
            </div>

            {String(form.valorOperacion).trim() !== '' &&
              (String(form.valorTerreno).trim() !== '' || String(form.valorConstruccion).trim() !== '') && (
                <small className={`pres-coincide${datosCalculo.coincide ? ' ok' : ''}`}>
                  {datosCalculo.coincide
                    ? <><CheckIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />Terreno + Construcción coincide con Valor de operación</>
                    : <><CloseIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />La suma ({datosCalculo.suma.toLocaleString('es-MX')}) debe ser igual al Valor de operación</>}
                </small>
              )}
          </section>

          <section className="pres-columnas">
            <div className="pres-columna">
            <div className="pres-card pres-conceptos">
              <h2 className="pres-card-title">Honorarios</h2>

              <div className="pres-porcentaje">
                <SelectorForm
                  label="Porcentaje honorarios" limpiable={false} sinBusqueda
                  value={form.honorariosCalc.porcentaje?.value} texto={form.honorariosCalc.porcentaje?.label || ''}
                  opciones={porcentajeHonorariosOptions.map((o) => ({ valor: o.value, texto: o.label }))}
                  onChange={(v) =>
                    setForm((prev) => ({
                      ...prev,
                      honorariosCalc: { ...prev.honorariosCalc, porcentaje: porcentajeHonorariosOptions.find((o) => o.value === v) },
                    }))
                  }
                />
              </div>

              {[
                ['honorarios', 'Honorarios', true],
                ['iva', 'I.V.A.', true],
                ['subtotal', 'Subtotal', true],
                ['retencionIsr', 'Retención I.S.R.'],
                ['retencionIva', 'Retención I.V.A.'],
                ['totalHonorarios', 'Total honorarios', true],
              ].map(([name, label, calculado]) => (
                <div className="pres-concepto" key={name}>
                  <label>{label}</label>
                  <Dinero
                    disabled={bloquearAbajo}
                    calculado={calculado}
                    name={name}
                    value={form.honorariosCalc[name]}
                    onChange={handleHonorarioChange}
                  />
                </div>
              ))}

              {datosCalculo.puedeContinuar && !honorariosMinOk && (
                <div className="pres-alert pres-alert-error" style={{ marginTop: 10 }}>
                  El total de honorarios debe ser mínimo{' '}
                  {MIN_TOTAL_HONORARIOS.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })}.
                </div>
              )}
            </div>

            <div className="pres-card pres-observaciones">
              <div className="pres-field">
                <label>Observaciones</label>
                <textarea
                  disabled={bloquearAbajo}
                  name="observaciones"
                  value={form.observaciones}
                  onChange={handleBasicChange}
                />
              </div>
            </div>
            </div>

            <div className="pres-card pres-conceptos">
              <h2 className="pres-card-title">Cargos</h2>
              {CARGOS.map(([name, label]) => {
                const isAuto = (name === 'traslacionDominio' || name === 'registroPublico') && !editingId;
                return (
                  <div className="pres-concepto" key={name}>
                    <label>{label}</label>
                    <Dinero
                      disabled={bloquearAbajo}
                      readOnly={isAuto}
                      calculado={isAuto}
                      name={name}
                      value={form.cargos[name]}
                      onChange={handleCargoChange}
                    />
                  </div>
                );
              })}
            </div>

            <div className="pres-card pres-conceptos">
              <h2 className="pres-card-title">Otros cargos</h2>
              {OTROS_CARGOS.map(([name, label]) => {
                const isAutoOtros = name === 'gastosGestiones' && !editingId;
                return (
                  <div className="pres-concepto" key={name}>
                    <label>{label}</label>
                    <Dinero
                      disabled={bloquearAbajo}
                      readOnly={isAutoOtros}
                      calculado={isAutoOtros}
                      name={name}
                      value={form.cargos[name]}
                      onChange={handleCargoChange}
                    />
                  </div>
                );
              })}
            </div>
          </section>

        </div>

        <aside className="pres-resumen">
          <dl>
            <div><dt>Honorarios</dt><dd>{pesos(totalHonorariosNum)}</dd></div>
            <div><dt>Cargos</dt><dd>{pesos(sumaDe(CARGOS))}</dd></div>
            <div><dt>Otros cargos</dt><dd>{pesos(sumaDe(OTROS_CARGOS))}</dd></div>
          </dl>
          <p>
            {bloquearAbajo
              ? 'Capture el valor de operación, terreno y construcción para habilitar los conceptos.'
              : <span className="pres-leyenda"><i /> En gris: lo calcula el sistema</span>}
          </p>
          <div className="pres-resumen-final">
            <span>Total presupuesto</span>
            <strong>{pesos(totalPresupuesto)}</strong>
          </div>
          <button
            type="submit"
            className="pres-guardar"
            disabled={saving || bloquearAbajo || !honorariosMinOk}
          >
            {saving ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Guardar presupuesto'}
          </button>
        </aside>
      </form>

      {/* ✅ Modal fuera del form (mejor UX) */}
      <Presencia abierta={openConsulta}>{() => (
      <ConsultarPresupuestosModal
        open={openConsulta}
        onClose={() => setOpenConsulta(false)}
        api={api}
        clienteIdNumber={clienteIdNumber}
        isAdmin={isAdmin}
        onPick={(p) => {
          const clienteId = p.cliente?._id ?? p.cliente ?? null;

          // El cliente original puede no estar ya en la lista del selector
          // (ej. si el candado de nombres lo filtró después de creado este
          // presupuesto) — se agrega para que se vea seleccionado.
          if (clienteId != null && p.cliente?.nombre) {
            setClientes((prev) =>
              prev.some((c) => (c._id ?? c.id) === clienteId)
                ? prev
                : [...prev, { _id: clienteId, nombre: p.cliente.nombre }]
            );
          }

          setForm((prev) => ({
            ...prev,
            clienteId: clienteId ?? prev.clienteId,
            tipoTramite: { value: p.tipoTramite, label: p.tipoTramite },
            valorOperacion: p.valorOperacion ?? "",
            valorTerreno: p.valorTerreno ?? "",
            valorConstruccion: p.valorConstruccion ?? "",
            anioRegistro: { value: p.anioRegistro, label: String(p.anioRegistro) },
            cargos: { ...prev.cargos, ...(p.cargos || {}) },
            honorariosCalc: {
              ...prev.honorariosCalc,
              ...(p.honorariosCalc || {}),
              porcentaje: {
                value: p.porcentajeHonorarios ?? prev.honorariosCalc.porcentaje?.value ?? 10,
                label: `${p.porcentajeHonorarios ?? prev.honorariosCalc.porcentaje?.value ?? 10}%`,
              },
            },
            observaciones: p.observaciones ?? "",
          }));
          setEditingId(p._id);
          setSuccess('');
          setError('');
          setOpenConsulta(false);
        }}
      />
      )}</Presencia>

      {/* ✅ Motivo obligatorio antes de guardar una edición */}
      <Presencia abierta={motivoModalOpen}>{() => (
        <div
          className="ui-velo"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: 16,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 480,
              background: 'var(--t3)',
              borderRadius: 12,
              padding: 20,
              boxShadow: '0 20px 50px rgba(0,0,0,0.2)',
            }}
          >
            <h3 style={{ marginTop: 0, marginBottom: 8 }}>Motivo de la modificación</h3>
            <p style={{ marginTop: 0, marginBottom: 16, color: 'var(--t53)' }}>
              Se guardará la versión anterior y la nueva del presupuesto, junto con este motivo
              y tu usuario como responsable del cambio.
            </p>

            <div className="pres-field">
              <label>Abogado que solicita el cambio</label>
              <select
                value={solicitanteId}
                onChange={(e) => setSolicitanteId(e.target.value)}
              >
                <option value="">Selecciona...</option>
                {abogadosList.map((a) => (
                  <option key={a.id} value={a.id}>{a.nombre}</option>
                ))}
              </select>
              {abogadosError && (
                <div className="pres-alert pres-alert-error" style={{ marginTop: 6 }}>
                  {abogadosError}
                </div>
              )}
            </div>

            <div className="pres-field">
              <label>Motivo</label>
              <textarea
                rows="3"
                value={motivoTexto}
                onChange={(e) => setMotivoTexto(e.target.value)}
                placeholder="Ej. Se quitó Traslación de Dominio por error de captura."
                autoFocus
              />
            </div>

            {motivoError && (
              <div className="pres-alert pres-alert-error" style={{ marginTop: 10 }}>
                {motivoError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <button
                type="button"
                className="pres-btn"
                onClick={() => {
                  setMotivoModalOpen(false);
                  setPendingEditBody(null);
                }}
                disabled={savingMotivo}
              >
                Cancelar
              </button>

              <button
                type="button"
                className="pres-btn-primary"
                onClick={confirmarEdicionConMotivo}
                disabled={savingMotivo || !motivoTexto.trim() || !solicitanteId}
              >
                {savingMotivo ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </div>
        </div>
      )}</Presencia>



      <Ventana
        abierta={openClienteExpress}
        onCerrar={() => { if (!savingClienteExpress) setOpenClienteExpress(false); }}
        ancho="xs"
        Icono={PersonAddAltOutlinedIcon}
        titulo="Registrar cliente express"
        subtitulo="Se registra para presupuesto, a tu nombre."
        acciones={(
          <Boton tipo="primario" grande onClick={handleCrearClienteExpress} ocupado={savingClienteExpress}>Guardar cliente</Boton>
        )}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <CampoTexto
            label="Nombre(s) *" placeholder="Ej. Juan Carlos" autoFocus value={express.nombres}
            onChange={(v) => { setExpress((p) => ({ ...p, nombres: v })); setErrorExpress(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!savingClienteExpress) handleCrearClienteExpress(); } }}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <CampoTexto
            label="Apellido paterno *" placeholder="Ej. Pérez" value={express.paterno}
            onChange={(v) => { setExpress((p) => ({ ...p, paterno: v })); setErrorExpress(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!savingClienteExpress) handleCrearClienteExpress(); } }}
          />
          <CampoTexto
            label={express.sinMaterno ? 'Apellido materno' : 'Apellido materno *'} placeholder={express.sinMaterno ? '' : 'Ej. López'} value={express.sinMaterno ? '' : express.materno} disabled={!!express.sinMaterno}
            onChange={(v) => { setExpress((p) => ({ ...p, materno: v })); setErrorExpress(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!savingClienteExpress) handleCrearClienteExpress(); } }}
          />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0, fontSize: 14, cursor: 'pointer' }}>
            <Switch
              size="small" checked={!!express.sinMaterno}
              onChange={async () => {
                // se confirma contra la identificación, para que no sea un atajo
                if (!express.sinMaterno && !await confirmar('¿Revisó su identificación y de verdad no tiene apellido materno? Si aún no la ha visto, pídasela antes de continuar. (Marcarlo no bloquea nada para continuar, pero siempre es necesario revisar para completar los datos correctamente.)')) return;
                setExpress((p) => ({ ...p, sinMaterno: !p.sinMaterno, materno: '' }));
                setErrorExpress('');
              }}
            />
            <span>No tiene apellido materno</span>
          </label>
          {errorExpress && (
            <div role="alert" style={{ padding: '8px 12px', borderRadius: 10, background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: 13 }}>{errorExpress}</div>
          )}
        </div>
      </Ventana>
    </div>
  );
}
