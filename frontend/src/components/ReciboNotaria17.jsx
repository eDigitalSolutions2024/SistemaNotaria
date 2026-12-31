// frontend/src/components/ReciboNotaria17.jsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import DescriptionIcon from '@mui/icons-material/Description';
import axios from "axios";
import "../css/ReciboNotaria17.css";
import { useAuth } from "../auth/AuthContext";
import { avisar } from './ui/dialogos';
import Boton from './ui/Boton';
import Selector from './ui/Selector';
import CampoTexto from './ui/CampoTexto';
import Calendario from './ui/Calendario';
import Tarjeta from './ui/Tarjeta';
import Ventana from './ui/Ventana';

const FORMAS_PAGO = [["EFECTIVO", "Efectivo"], ["TRANSFERENCIA", "Transferencia"], ["CHEQUE", "Cheque"], ["TARJETA", "Tarjeta"], ["OTRO", "Otro"]];


const API = process.env.REACT_APP_API_URL || "http://localhost:4000";
const SAVE_URL = `${API}/recibos`;

// 🔒 Sociedades: el total del trámite no puede bajar del honorario mínimo de
// la tabla de precios (los impuestos se suman encima). Espejo del candado del
// backend (routes/recibos.js). El tipo lo agrega Escrituras: "SOCIEDAD SA DE CV".
const MINIMO_TOTAL_SOCIEDAD = { "SA DE CV": 15000, "SRL DE CV": 15000, SA: 15000, AC: 12000 };
const reglaSociedad = (tipoTramite) => {
  const s = String(tipoTramite || "");
  if (!/sociedad/i.test(s)) return null;
  const m = s.trim().match(/\s+(SA DE CV|SRL DE CV|SA|AC)$/i);
  if (!m) return null;
  const tipo = m[1].toUpperCase();
  return { tipo, minimo: MINIMO_TOTAL_SOCIEDAD[tipo] };
};

// Tabla de precios de referencia (honorarios, sin impuestos)
const TABLA_SOCIEDADES = [
  { seccion: "I. Sociedades mercantiles", aplica: ["SA DE CV", "SRL DE CV", "SA"], filas: [
    ["Constitución de sociedad", 15000],
    ["Protocolización de acta", 12000],
    ["Elaboración acta de asamblea ordinaria", 5000],
    ["Elaboración acta de asamblea extraordinaria", 7000],
    ["Elaboración de acta de asamblea (ref. estatutaria)", 10000],
    ["Títulos de acciones c/u", 2000],
    ["Asiento registro de accionistas c/u", 800],
    ["Asiento variaciones de capital c/u", 800],
    ["Otorgamiento de poder adicional", 2500],
    ["Libros de actas c/u", 3000],
  ] },
  { seccion: "II. Asociaciones civiles", aplica: ["AC"], filas: [
    ["Constitución de asociaciones", 12000],
    ["Protocolización de acta", 9000],
    ["Elaboración de acta de asamblea ordinaria", 3000],
  ] },
];

export default function ReciboNotaria17({ row }) {


  const { token } = useAuth();

  const authCfg = useMemo(() => ({
    headers: { Authorization: `Bearer ${token}` }
  }), [token]);


  const hoy = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [showPrev, setShowPrev] = useState(false);
  // los avisos en rojo salen al dejar un campo o al intentar guardar
  const [tocados, setTocados] = useState({});
  const [intentado, setIntentado] = useState(false);
  const [preciosOpen, setPreciosOpen] = useState(false);

  const [f, setF] = useState({
    fecha: hoy,
    tipoTramite: "Protocolito",
    recibiDe: "",
    abogado: "",
    concepto: "",
    control: "",
    totalTramite: "",
    totalPagado: "",      // Escritura: pagado acumulado (solo lectura)
    pagos: [{ forma: "", monto: "" }], // forma(s) de pago de este recibo
    abono: "",            // Escritura: abono del recibo actual
    /*totalImpuestos: "",
    valorAvaluo: "",
    totalGastosExtra: "",
    totalHonorarios: "",*/
  });

  const [conceptoTouched, setConceptoTouched] = useState(false);

  // catálogo de abogados
  const [catalogAbogados, setCatalogAbogados] = useState([]);
  const [loadingAbogados, setLoadingAbogados] = useState(false);
  const [abogadoId, setAbogadoId] = useState("");

  // protocolitos (select)
  const [numsLoading, setNumsLoading] = useState(false);
  const [numsError, setNumsError] = useState("");
  const [protocolitos, setProtocolitos] = useState([]);
  const [numeroSel, setNumeroSel] = useState("");
  const loadedOnce = useRef(false);

  // escrituras (select)
  const [escLoading, setEscLoading] = useState(false);
  const [escError, setEscError] = useState("");
  const [escrituras, setEscrituras] = useState([]);
  const [escNumeroSel, setEscNumeroSel] = useState("");
  const loadedOnceEsc = useRef(false);

  // estado guardado
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedId, setSavedId] = useState("");

  // Autocomplete Escrituras + Historial (se mantiene por si escriben manualmente)
  const [escSugs, setEscSugs] = useState([]);
  const [hist, setHist] = useState(null);
  const escSearchTimer = useRef(null);

  /* ---------------- Escritura: pendiente + historial ---------------- */

  async function loadEscrituraPendiente(numeroOverride) {
    const numero = String(numeroOverride ?? f.control ?? "").trim();
    if (!numero) return;
    try {
      setSaving(true);
      const { data } = await axios.get(
        `${API}/recibos/escrituras/${encodeURIComponent(numero)}/pending`,
        authCfg
      );
      const info = data?.data || null;
      if (!info) {
        setHist(null);
        return;
      }

      setF((prev) => {
        const keepConcept = conceptoTouched && prev.concepto.trim();
        const total = Number(info.totalTramite ?? 0);
        const pagAc = Number(info.pagadoAcum ?? 0);
        const restanteSugerido = Math.max(0, total - pagAc);
        const rec = info.last || {};
        return {
          ...prev,
          tipoTramite: "Escritura",
          control: String(info.control ?? ""),
          concepto: keepConcept ? prev.concepto : "Pago de Escritura",
          totalTramite: String(info.totalTramite ?? ""),
          totalPagado: String(info.pagadoAcum ?? ""), // acumulado (readOnly)
          abono: String(restanteSugerido),            // sugerencia (editable)
          recibiDe: rec.recibiDe || prev.recibiDe,
          abogado: rec.abogado || prev.abogado,
          // “de sistema” desde el último recibo si existen
          /*totalImpuestos: String(rec.totalImpuestos ?? ""),
          valorAvaluo: String(rec.valorAvaluo ?? ""),
          totalGastosExtra: String(rec.totalGastosExtra ?? ""),
          totalHonorarios: String(rec.totalHonorarios ?? ""),*/
        };
      });

      if (info.last?.abogado) {
        const found = catalogAbogados.find(
          (a) => (a.nombre || "").trim() === (info.last.abogado || "").trim()
        );
        if (found) setAbogadoId(String(found.id));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  async function loadEscrituraHistorial(numeroOverride) {
    const numero = String(numeroOverride ?? f.control ?? "").trim();
    if (!numero) {
      setHist(null);
      return;
    }
    try {
      const { data } = await axios.get(
      `${API}/recibos/escrituras/${encodeURIComponent(numero)}/history`,
      authCfg
    );
      setHist(data?.data || null);
    } catch (e) {
      console.error("HIST ERROR:", e);
      setHist(null);
    }
  }

  /* ---------------- Protocolito: pendiente + historial ---------------- */

  async function loadProtocolitoPendiente(numeroOverride) {
    const numero = String(numeroOverride ?? f.control ?? "").trim();
    if (!numero) return;
    try {
      setSaving(true);
      const { data } = await axios.get(
        `${API}/recibos/protocolitos/${encodeURIComponent(numero)}/pending`,
        authCfg
      );
      const info = data?.data || null;
      if (!info) return; // sin recibos previos: el total lo teclea la recepcionista

      setF((prev) => {
        const keepConcept = conceptoTouched && prev.concepto.trim();
        const total = Number(info.totalTramite ?? 0);
        const pagAc = Number(info.pagadoAcum ?? 0);
        const restanteSugerido = Math.max(0, total - pagAc);
        const rec = info.last || {};
        return {
          ...prev,
          tipoTramite: "Protocolito",
          control: String(info.control ?? ""),
          concepto: keepConcept ? prev.concepto : "Pago de Protocolito",
          totalTramite: String(info.totalTramite ?? ""),
          totalPagado: String(info.pagadoAcum ?? ""), // acumulado (readOnly)
          abono: String(restanteSugerido),            // sugerencia (editable)
          recibiDe: rec.recibiDe || prev.recibiDe,
          abogado: rec.abogado || prev.abogado,
        };
      });

      if (info.last?.abogado) {
        const found = catalogAbogados.find(
          (a) => (a.nombre || "").trim() === (info.last.abogado || "").trim()
        );
        if (found) setAbogadoId(String(found.id));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  async function loadProtocolitoHistorial(numeroOverride) {
    const numero = String(numeroOverride ?? f.control ?? "").trim();
    if (!numero) {
      setHist(null);
      return;
    }
    try {
      const { data } = await axios.get(
        `${API}/recibos/protocolitos/${encodeURIComponent(numero)}/history`,
        authCfg
      );
      setHist(data?.data || null);
    } catch (e) {
      console.error("HIST ERROR:", e);
      setHist(null);
    }
  }

  /* ---------------- cat. abogados / protocolitos ---------------- */

  useEffect(() => {
    let alive = true;
    setLoadingAbogados(true);
    axios
      .get(`${API}/recibos/abogados`)
      .then(({ data }) => {
        if (!alive) return;
        const list = Array.isArray(data?.data) ? data.data : [];
        setCatalogAbogados(list);
      })
      .catch((err) => console.error("CAT ABOGADOS ERR:", err))
      .finally(() => {
        if (alive) setLoadingAbogados(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (f.tipoTramite !== "Protocolito") return;
    if (loadedOnce.current) return;
    setNumsLoading(true);
    setNumsError("");
    axios
      .get(`${API}/recibos/protocolitos/numeros`)
      .then(({ data }) => {
        setProtocolitos(Array.isArray(data?.data) ? data.data : []);
        loadedOnce.current = true;
      })
      .catch((e) => {
        const msg = e.response?.data?.msg || e.message || "Network Error";
        setNumsError(msg);
      })
      .finally(() => setNumsLoading(false));
  }, [f.tipoTramite]);

  /* ---------------- ESCRITURAS: lista (igual que protocolito) ---------------- */

  useEffect(() => {
    if (f.tipoTramite !== "Escritura") return;
    if (loadedOnceEsc.current) return;
    setEscLoading(true);
    setEscError("");
    axios
      .get(`${API}/recibos/escrituras/numeros`)
      .then(({ data }) => {
        const list = Array.isArray(data?.data) ? data.data : [];
        // Esperado: [{ numeroControl, cliente, abogado, tipoTramite, fecha? }]
        setEscrituras(list);
        loadedOnceEsc.current = true;
      })
      .catch((e) => {
        const msg = e.response?.data?.msg || e.message || "Network Error";
        setEscError(msg);
      })
      .finally(() => setEscLoading(false));
  }, [f.tipoTramite]);

  async function handleSelectEscritura(value) {
    setEscNumeroSel(value);
    if (!value) return;

    // value = numeroControl
    const selected =
      escrituras.find((x) => String(x.numeroControl) === String(value)) || null;

    setF((prev) => {
      const motivoPlano =
        selected?.tipoTramite || "Escritura";
      const conceptoPlantilla = `Pago de ${motivoPlano} con número de Escritura #${value}`;

      const keepUserConcept =
        conceptoTouched && String(prev.concepto || "").trim().length > 0;

      return {
        ...prev,
        tipoTramite: "Escritura",
        control: String(value),
        fecha: selected?.fecha ? String(selected.fecha).slice(0, 10) : prev.fecha,
        recibiDe: selected?.cliente || prev.recibiDe,
        abogado: selected?.abogado || prev.abogado,
        concepto: keepUserConcept ? prev.concepto : conceptoPlantilla,
      };
    });

    if (selected?.abogado) {
      const found = catalogAbogados.find(
        (a) => (a.nombre || "").trim() === (selected.abogado || "").trim()
      );
      if (found) setAbogadoId(String(found.id));
    }

    // carga pendiente + historial para autocompletar totales/abonos
    await loadEscrituraPendiente(value);
    await loadEscrituraHistorial(value);
  }

  /* ---------------- autollenado de concepto ---------------- */

  useEffect(() => {
    if (conceptoTouched) return;
    const ya = String(f.concepto || "").trim().length > 0;
    if (ya) return;
    if (f.tipoTramite === "Protocolito") return;

    let base = "";
    if (f.tipoTramite === "Escritura") base = "Pago de Escritura";
    else if (f.tipoTramite === "Contrato") base = "Pago de Contrato";
    else base = "Pago de trámite";
    setF((prev) => ({ ...prev, concepto: base }));
  }, [f.tipoTramite, conceptoTouched]);

  /* ---------------- seleccionar protocolito ---------------- */

  async function handleSelectNumero(value) {
    setNumeroSel(value);
    if (!value) return;

    try {
      const { data } = await axios.get(
  `${API}/recibos/protocolitos/${encodeURIComponent(value)}`,
  authCfg
);
      const d = data?.data || {};

      setF((prev) => {
        const motivoPlano =
          d.tipoTramite || d.motivo || d.servicio || d.accion || "";
        const conceptoPlantilla = motivoPlano
          ? `Pago de ${motivoPlano} con número de Protocolito #${d.numeroTramite}`
          : d.numeroTramite
          ? `Pago de trámite Protocolito #${d.numeroTramite}`
          : "Pago de trámite Protocolito";

        const keepUserConcept =
          conceptoTouched && String(prev.concepto || "").trim().length > 0;

        return {
          ...prev,
          fecha: d.fecha ? String(d.fecha).slice(0, 10) : prev.fecha,
          recibiDe: d.cliente || prev.recibiDe,
          abogado: d.abogado || prev.abogado,
          control: d.numeroTramite ? String(d.numeroTramite) : prev.control,
          concepto: keepUserConcept ? prev.concepto : conceptoPlantilla,
        };
      });

      const found = catalogAbogados.find(
        (a) => (a.nombre || "").trim() === (d.abogado || "").trim()
      );
      if (found) setAbogadoId(String(found.id));

      // carga pendiente + historial para autocompletar totales/abonos
      const numero = d.numeroTramite ? String(d.numeroTramite) : String(value);
      await loadProtocolitoPendiente(numero);
      await loadProtocolitoHistorial(numero);
    } catch (e) {
      avisar(e.response?.data?.msg || e.message || "Error");
    }
  }

  /* ---------------- precarga desde Escrituras/Protocolito ---------------- */
  // Cuando llegas aquí desde el botón "Generar recibo" (trámite sin recibo),
  // `row` trae { tipoTramite: 'Escritura'|'Protocolito', control }. Reusa el
  // mismo flujo que si lo hubieras seleccionado a mano en el <select>, para
  // no tener que volver a buscar cliente/abogado/montos.
  const cameFromTramite = !!row?.control;
  const tipoTramiteRow = row?.tipoTramite === "Protocolito" ? "Protocolito" : "Escritura";

  // Paso 1: en cuanto llega `row`, fija el tipo de trámite — eso es lo que
  // dispara (más abajo) la carga de la lista de escrituras/protocolitos.
  const prefillStartedRef = useRef(false);
  useEffect(() => {
    if (!cameFromTramite) return;
    if (prefillStartedRef.current) return;
    prefillStartedRef.current = true;
    setF((prev) => resetFormForType(tipoTramiteRow, prev.fecha));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameFromTramite]);

  // Paso 2: ya con el tipo fijado, espera a que exista lo necesario para
  // resolver cliente/abogado (catálogo de abogados siempre; para Escritura
  // además la lista, porque a diferencia de Protocolito no hay un endpoint
  // de "una sola escritura por número" — handleSelectEscritura busca en la
  // lista local) y entonces sí aplica la selección real.
  const prefilledRef = useRef(false);
  useEffect(() => {
    if (!cameFromTramite) return;
    if (prefilledRef.current) return;
    if (loadingAbogados) return;
    if (tipoTramiteRow === "Escritura" && escrituras.length === 0) return;

    prefilledRef.current = true;
    const control = String(row.control).trim();

    if (tipoTramiteRow === "Protocolito") {
      handleSelectNumero(control);
    } else {
      handleSelectEscritura(control);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameFromTramite, loadingAbogados, escrituras]);

  /* ---------------- helpers / validación / submit ---------------- */

  const resetFormForType = (tipo, keepFecha) => ({
    pagos: [{ forma: "", monto: "" }],
    fecha: keepFecha || hoy,
    tipoTramite: tipo,
    recibiDe: "",
    abogado: "",
    concepto: "",
    control: "",
    totalTramite: "",
    totalPagado: "",
    abono: "",
    /*totalImpuestos: "",
    valorAvaluo: "",
    totalGastosExtra: "",
    totalHonorarios: "",*/
  });

  const toNum = (v) => Number(String(v).replace(/[^0-9.]/g, "")) || 0;
  const fmtMoney = (v) =>
    Number(v || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 });
  const fmtFecha = (v) => {
    if (!v) return "—";
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("es-MX");
  };

  const isEscritura = f.tipoTramite === "Escritura";
  const isProto = f.tipoTramite === "Protocolito";
  // Escritura y Protocolito acumulan abonos hasta completar el total;
  // Contrato/Otro se cobran completos en un solo recibo.
  const usaAbono = isEscritura || isProto;
  const hasPrevPago =
    usaAbono && Array.isArray(hist?.items) && hist.items.length > 0;

  // pagado acumulado (desde historial/pending)
  const pagadoAcum = usaAbono ? toNum(f.totalPagado) : 0;
  const maxAbono = Math.max(0, toNum(f.totalTramite) - pagadoAcum);

  // Pago actual (clamp)
  const pagoActual = usaAbono
    ? Math.min(toNum(f.abono), maxAbono)
    : Math.min(toNum(f.totalPagado), toNum(f.totalTramite));

  // Restante
  const restante = Math.max(0, toNum(f.totalTramite) - (pagadoAcum + pagoActual));

  // 🔒 Candado: en la notaría no existen trámites por menos de $100, así que
  // no se permiten recibos de $1 a menos de $100. Excepción: abogados con el
  // permiso especial "recibosMontoBajo" (gestionable desde el Panel de
  // administrador — espejo del candado en el backend).
  const MONTO_MINIMO_RECIBO = 100;
  const abogadoSeleccionado = catalogAbogados.find(
    (a) => String(a.id) === String(abogadoId) || a.nombre === f.abogado
  );
  const tienePermisoMontoBajo =
    abogadoSeleccionado?.permisosEspeciales?.recibosMontoBajo === true;
  const montoBajoNoPermitido =
    pagoActual > 0 && pagoActual < MONTO_MINIMO_RECIBO && !tienePermisoMontoBajo;

  // 🔒 Sociedades: total mínimo según el tipo de la escritura seleccionada
  const escSel = isEscritura
    ? escrituras.find((x) => String(x.numeroControl) === String(f.control))
    : null;
  const sociedad = reglaSociedad(escSel?.tipoTramite);

  // Validaciones
  const errors = {};
  if (!f.fecha) errors.fecha = "Requerido";
  if (!f.recibiDe.trim()) errors.recibiDe = "Requerido";
  if (!f.totalTramite || isNaN(toNum(f.totalTramite))) {
    errors.totalTramite = "Inválido";
  } else if (sociedad && toNum(f.totalTramite) < sociedad.minimo) {
    errors.totalTramite = `Mínimo para ${sociedad.tipo}: $${sociedad.minimo.toLocaleString("es-MX", { minimumFractionDigits: 2 })} (más impuestos)`;
  }

  if (usaAbono) {
    if (!f.abono || isNaN(toNum(f.abono))) {
      errors.abono = "Inválido";
    } else if (toNum(f.abono) > maxAbono) {
      errors.abono = `No puedes abonar más de $${maxAbono.toFixed(2)}`;
    } else if (montoBajoNoPermitido) {
      errors.abono = `No se permiten recibos menores a $${MONTO_MINIMO_RECIBO}.00 para este abogado`;
    }
  } else {
    if (!f.totalPagado || isNaN(toNum(f.totalPagado))) {
      errors.totalPagado = "Inválido";
    } else if (toNum(f.totalPagado) > toNum(f.totalTramite)) {
      errors.totalPagado = "No puedes pagar más que el total del trámite";
    } else if (montoBajoNoPermitido) {
      errors.totalPagado = `No se permiten recibos menores a $${MONTO_MINIMO_RECIBO}.00 para este abogado`;
    }
  }

  const pagos = f.pagos?.length ? f.pagos : [{ forma: "", monto: "" }];
  const cambiarPago = (i, cambios) => setF((prev) => ({ ...prev, pagos: pagos.map((x, j) => (j === i ? { ...x, ...cambios } : x)) }));
  if (pagoActual > 0) {
    if (pagos.some((x) => !x.forma)) {
      errors.pagos = "Seleccione la forma de pago";
    } else if (pagos.length > 1 && Math.abs(pagos.reduce((s, x) => s + toNum(x.monto), 0) - pagoActual) > 0.01) {
      errors.pagos = `Los montos deben sumar $${fmtMoney(pagoActual)}`;
    }
  }

  if (f.tipoTramite === "Protocolito" && !String(f.control || "").trim()) {
    errors.control = "Requerido";
  }

  const onSubmit = async (e) => {
    e.preventDefault();
    setIntentado(true);
    if (Object.keys(errors).length) return;

    try {
      setSaving(true);
      setSaveError("");
      setSavedId("");

      const abonoNum = usaAbono ? Math.min(toNum(f.abono), maxAbono) : 0;
      const totalPagadoEnviar = usaAbono
        ? abonoNum
        : Math.min(toNum(f.totalPagado), toNum(f.totalTramite));

      const payload = {
        fecha: f.fecha,
        tipoTramite: f.tipoTramite,
        recibiDe: f.recibiDe,
        abogado: f.abogado || "",
        abogadoId: abogadoId ? Number(abogadoId) : undefined,
        concepto: f.concepto || "",
        control: f.control || null,
        totalTramite: toNum(f.totalTramite),
        totalPagado: totalPagadoEnviar,
        abono: usaAbono ? abonoNum : undefined,
        pagos: pagos.map((x) => ({ forma: x.forma, monto: pagos.length > 1 ? toNum(x.monto) : totalPagadoEnviar })),
        restante,
        /*totalImpuestos: toNum(f.totalImpuestos),
        valorAvaluo: toNum(f.valorAvaluo),
        totalGastosExtra: toNum(f.totalGastosExtra),
        totalHonorarios: toNum(f.totalHonorarios),*/
      };

      const { data } = await axios.post(SAVE_URL, payload, authCfg);

      const id = data?.data?._id;
      if (id) setSavedId(id);

      if (data?.pdfUrl) {
        const href = `${API}${
          data.pdfUrl.startsWith("/") ? data.pdfUrl : `/${data.pdfUrl}`
        }`;
        window.open(href, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      setSaveError(
        err.response?.data?.msg ||
          err.response?.data?.mensaje ||
          err.message ||
          "No se pudo guardar el recibo"
      );
    } finally {
      setSaving(false);
    }
  };

  /* ---------------- control label/placeholder ---------------- */

  const controlLabel = isProto
    ? "# Trámite *"
    : isEscritura
    ? "Número de Escritura *"
    : "Control";

  const controlPlaceholder = isProto
    ? "Ej. 11232"
    : isEscritura
    ? "Ej. 2024/0001"
    : "";

  /* ---------------- autocomplete escrituras (se mantiene) ---------------- */

  useEffect(() => {
    if (!isEscritura) {
      setEscSugs([]);
      return;
    }
    const q = String(f.control || "").trim();
    if (escSearchTimer.current) clearTimeout(escSearchTimer.current);
    if (q.length < 2) {
      setEscSugs([]);
      return;
    }
    escSearchTimer.current = setTimeout(async () => {
      try {
        const { data } = await axios.get(`${API}/recibos/escrituras/search`, {
  ...authCfg,
  params: { q },
});
        const list = Array.isArray(data?.data) ? data.data : [];
        setEscSugs(list.slice(0, 20));
      } catch {
        setEscSugs([]);
      }
    }, 220);
  }, [f.control, f.tipoTramite]); // eslint-disable-line

  const onBlurControlEscritura = async () => {
    if (!isEscritura) return;
    await loadEscrituraPendiente();
    await loadEscrituraHistorial();
  };

  const ver = (campo) => (intentado || tocados[campo] ? errors[campo] : undefined);
  const tocar = (campo) => () => setTocados((p) => (p[campo] ? p : { ...p, [campo]: true }));
  const conError = (campo) => ({ error: !!ver(campo), helperText: ver(campo), onBlur: tocar(campo) });

  const cambiarTipo = (next) => {
    setF((prev) => resetFormForType(next, prev.fecha));
    setNumeroSel("");
    setEscNumeroSel("");
    setConceptoTouched(false);
    setSavedId("");
    setSaveError("");
    setAbogadoId("");
    setEscSugs([]);
    setHist(null);
    setTocados({});
    setIntentado(false);
  };

  const describir = (numero, x) => [`#${numero} — ${x.cliente ?? "Sin cliente"}`, x.abogado, x.tipoTramite].filter(Boolean).join(" · ");
  const pesos = (v) => `$${Number(v || 0).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // datos del historial (los mismos que ya traía el panel)
  const hTotal = Number(hist?.totalTramite ?? hist?.totalTramiteBase ?? 0);
  const hPagado = Number(hist?.pagadoAcum || 0);
  const liquidado = Number(hist?.restante || 0) <= 0 && hTotal > 0;
  const hPct = hTotal > 0 ? Math.min(100, (hPagado / hTotal) * 100) : 0;
  const hItems = Array.isArray(hist?.items) ? hist.items : [];

  return (
    <div className="rn17">
      <form className="rec" onSubmit={onSubmit} noValidate>
        <div className="rec-datos">
          <Tarjeta titulo="Trámite" Icono={DescriptionIcon}>
            <div className="rec-rejilla cuatro">
              <Calendario label="Fecha *" nombre="Fecha" escribir required value={f.fecha} onChange={(v) => setF({ ...f, fecha: v })} sx={{ width: "100%" }} />
              <Selector
                label="Tipo de trámite" value={f.tipoTramite} onChange={cambiarTipo}
                opciones={["Protocolito", "Escritura", "Contrato", "Otro"].map((t) => ({ valor: t, texto: t }))}
              />
              {isProto && (
                <Selector
                  label="Buscar en la lista" value={String(numeroSel)} onChange={handleSelectNumero} maximo={60}
                  placeholder={numsLoading ? "Cargando…" : "Número o cliente"} pie="Escriba para ver más"
                  opciones={protocolitos.map((p) => ({ valor: String(p.numeroTramite), texto: describir(p.numeroTramite, p) }))}
                />
              )}
              {isEscritura && (
                <Selector
                  label="Buscar en la lista" value={String(escNumeroSel)} onChange={handleSelectEscritura} maximo={60}
                  placeholder={escLoading ? "Cargando…" : "Número o cliente"} pie="Escriba para ver más"
                  opciones={escrituras.map((x) => ({ valor: String(x.numeroControl), texto: describir(x.numeroControl, x) }))}
                />
              )}
              {/* Campo manual (se mantiene); con sugerencias y al salir carga el historial */}
              <CampoTexto
                label={isProto || isEscritura ? `O escriba el ${controlLabel.replace(" *", "")} *` : controlLabel}
                value={f.control} placeholder={controlPlaceholder}
                onChange={(v) => setF({ ...f, control: v })}
                error={!!ver("control")} helperText={ver("control")}
                onBlur={() => { tocar("control")(); onBlurControlEscritura(); }}
                inputProps={{ "aria-label": controlLabel, list: isEscritura ? "escrituras-suggest" : undefined }}
              />
              {isEscritura && (
                <datalist id="escrituras-suggest">
                  {escSugs.map((s) => <option key={s} value={s} />)}
                </datalist>
              )}
            </div>
            {(numsError && isProto) || (escError && isEscritura) ? <small className="rec-error">{isProto ? numsError : escError}</small> : null}
          </Tarjeta>

          <Tarjeta titulo="Quién paga" Icono={PersonOutlineIcon}>
            <div className="rec-rejilla">
              <CampoTexto label="Recibí de *" value={f.recibiDe} onChange={(v) => setF({ ...f, recibiDe: v })} {...conError("recibiDe")} />
              <div title={cameFromTramite ? "El abogado del trámite no se puede cambiar aquí" : undefined}>
                <Selector
                  label="Abogado responsable" value={String(abogadoId)} disabled={cameFromTramite} textoVacio="Sin abogado" sx={{ width: "100%" }}
                  placeholder={loadingAbogados ? "Cargando…" : ""}
                  opciones={catalogAbogados.map((a) => ({
                    valor: String(a.id),
                    texto: `${a.nombre}${a.role === "ASISTENTE" ? " · Asistente" : ""}${a.disponible === false ? " (no disponible)" : ""}`,
                  }))}
                  onChange={(id) => {
                    setAbogadoId(id);
                    const found = catalogAbogados.find((a) => String(a.id) === String(id));
                    setF((prev) => ({ ...prev, abogado: found ? found.nombre : "" }));
                  }}
                />
                {cameFromTramite && <small className="rec-nota">Fijo al abogado del trámite #{row?.control}.</small>}
              </div>
              <div style={{ gridColumn: "1 / -1" }}><CampoTexto label="Concepto" value={f.concepto} onChange={(v) => { setConceptoTouched(true); setF({ ...f, concepto: v }); }} /></div>
            </div>
          </Tarjeta>

          <Tarjeta titulo="Pago" Icono={PaymentsOutlinedIcon}>
            <div className="rec-rejilla tres">
              <MoneyInput
                label="Total del trámite *" value={f.totalTramite} onChange={(v) => setF({ ...f, totalTramite: v })}
                readOnly={usaAbono && hasPrevPago} error={ver("totalTramite")} onTocar={tocar("totalTramite")}
              />
              {usaAbono ? (
                <MoneyInput
                  label="Abono (este recibo) *" value={f.abono} error={ver("abono")} onTocar={tocar("abono")}
                  nota={`Máximo: ${pesos(maxAbono)}`}
                  onChange={(v) => setF({ ...f, abono: String(v).replace(/[^0-9.]/g, '') })}
                />
              ) : (
                <MoneyInput
                  label="Total pagado *" value={f.totalPagado} error={ver("totalPagado")} onTocar={tocar("totalPagado")}
                  onChange={(v) => setF({ ...f, totalPagado: String(v).replace(/[^0-9.]/g, '') })}
                />
              )}
<div className="rec-formas">
            {pagos.map((x, i) => (
              <div key={i} className="rec-forma">
                <Selector
                  label={i === 0 ? "Forma de pago *" : undefined} value={x.forma} onChange={(v) => cambiarPago(i, { forma: v })}
                  opciones={FORMAS_PAGO.map(([valor, texto]) => ({ valor, texto }))} sx={{ flex: 1 }}
                />
                {pagos.length > 1 && (
                  <>
                    <CampoTexto label={i === 0 ? "Monto" : undefined} placeholder="Monto" value={x.monto} onChange={(v) => cambiarPago(i, { monto: v })} sx={{ width: 150 }} />
                    <button type="button" className="rec-quitar" title="Quitar esta forma" aria-label="Quitar esta forma" onClick={() => setF({ ...f, pagos: pagos.filter((_, j) => j !== i) })}>×</button>
                  </>
                )}
              </div>
            ))}
            {ver("pagos") && <small className="rec-error">{ver("pagos")}</small>}
            <button type="button" className="rec-enlace" onClick={() => setF({ ...f, pagos: [...pagos, { forma: "", monto: "" }] })}>+ Pagó con más de una forma</button>
              </div>
            </div>
          </Tarjeta>
        </div>

        <aside className="rec-lado">
          <Tarjeta titulo="Resumen" Icono={ReceiptLongIcon}>
            <dl className="rec-cuenta">
              <div><dt>Total del trámite</dt><dd>{pesos(toNum(f.totalTramite))}</dd></div>
              {usaAbono && <div><dt>Ya pagado</dt><dd>{pesos(pagadoAcum)}</dd></div>}
              <div><dt>{usaAbono ? "Este abono" : "Este pago"}</dt><dd>{pesos(pagoActual)}</dd></div>
              <div className="restante"><dt>Restante</dt><dd>{pesos(restante)}</dd></div>
            </dl>
            {saveError && <div className="rec-aviso" role="alert">{saveError}</div>}
            {intentado && Object.keys(errors).length > 0 && <div className="rec-aviso" role="alert">Revise los campos marcados.</div>}
            <Boton tipo="primario" grande fullWidth type="submit" ocupado={saving}>{saving ? "Guardando…" : "Guardar y generar PDF"}</Boton>
          </Tarjeta>

          {sociedad && (
            <Tarjeta titulo={`Sociedad ${sociedad.tipo}`}>
              <p className="rec-nota">El total debe ser mínimo <b>{pesos(sociedad.minimo)}</b> (más impuestos).</p>
              <Boton tipo="borde" onClick={() => setPreciosOpen(true)}>Ver precios de referencia</Boton>
            </Tarjeta>
          )}

          {usaAbono && hist && (
            <Tarjeta titulo={`Pagos ${isEscritura ? "de la escritura" : "del protocolito"} #${f.control}`}>
              <div className={`rec-estado ${liquidado ? "ok" : ""}`}><i />{liquidado ? "Liquidado" : "Pendiente de pago"}</div>
              <div className="rec-barra" title={`${hPct.toFixed(0)}% pagado`}><span className={liquidado ? "ok" : ""} style={{ width: `${hPct}%` }} /></div>
              {hItems.length ? (
                <ul className="rec-lista">
                  {hItems.map((x) => (
                    <li key={x._id}>
                      <span><b>#{x.numeroRecibo}</b><small>{fmtFecha(x.fecha)}{x.vinculado ? " · Vinculado" : ""}</small></span>
                      <span>{pesos(x.totalPagado)}</span>
                      <a href={`${API}${x.pdfUrl}`} target="_blank" rel="noreferrer">Ver PDF</a>
                    </li>
                  ))}
                </ul>
              ) : <p className="rec-nota">Todavía no hay recibos registrados para este trámite.</p>}
            </Tarjeta>
          )}
        </aside>
      </form>

      <Ventana abierta={preciosOpen && !!sociedad} onCerrar={() => setPreciosOpen(false)} titulo="Precios de referencia" subtitulo="Honorarios, sin impuestos">
        {TABLA_SOCIEDADES.filter((s) => sociedad && s.aplica.includes(sociedad.tipo)).map((s) => (
          <div key={s.seccion}>
            <p className="rec-nota"><b>{s.seccion}</b></p>
            <ul className="rec-lista">
              {s.filas.map(([concepto, monto]) => <li key={concepto}><span>{concepto}</span><span>{pesos(monto)}</span></li>)}
            </ul>
          </div>
        ))}
      </Ventana>

      {showPrev && (
        <Preview
          onClose={() => setShowPrev(false)}
          data={{ ...f, restante, savedId }}
        />
      )}
    </div>
  );
}

/* ---------- Subcomponentes ---------- */

function MoneyInput({ label, value, onChange, readOnly, error, nota, onTocar }) {
  const raw = String(value ?? "");
  const num = raw === "" ? "" : Number(raw.replace(/[^0-9.]/g, "")) || "";
  return (
    <CampoTexto
      label={label} value={raw} onChange={onChange} placeholder="0.00"
      error={!!error} helperText={error || nota}
      onFocus={(e) => e.target.select()} // al entrar, lo que se teclee reemplaza el monto
      onBlur={() => { onTocar?.(); onChange(num === "" ? "" : num.toFixed(2)); }}
      inputProps={{ "aria-label": label, inputMode: "decimal", readOnly }}
    />
  );
}

function Preview({ onClose, data }) {
  const bloques = [false, true];
  const monto = (n) =>
    `$${Number(n || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}`;

  const controlLabelPreview =
    data.tipoTramite === "Protocolito"
      ? "# Trámite:"
      : data.tipoTramite === "Escritura"
      ? "Número de Escritura:"
      : "Control:";

  return (
    <div className="modal-backdrop ui-velo" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        {bloques.map((copia, i) => (
          <div className="recibo" key={i}>
            <header>
              <h2>Notaría 17</h2>
              <span>{copia ? "COPIA" : "ORIGINAL"}</span>
            </header>

            {data.savedId && (
              <div className="row">
                <b>Folio:</b><span>{data.savedId}</span>
              </div>
            )}

            <div className="row"><b>Fecha:</b><span>{data.fecha}</span></div>
            <div className="row"><b>Tipo de trámite:</b><span>{data.tipoTramite}</span></div>
            <div className="row"><b>Recibí de:</b><span>{data.recibiDe}</span></div>
            <div className="row"><b>Abogado Responsable:</b><span>{data.abogado || "—"}</span></div>
            <div className="row"><b>Concepto:</b><span>{data.concepto || "—"}</span></div>

            <div className="row">
              <b>{controlLabelPreview}</b>
              <span>{data.control || "—"}</span>
            </div>

            <div className="row"><b>Total del Trámite:</b><span>{monto(data.totalTramite)}</span></div>
            <div className="row"><b>Total Pagado:</b><span>{monto(data.totalPagado)}</span></div>
            <div className="row"><b>Restante:</b><span>{monto(data.restante)}</span></div>

            <div className="firmas">
              <div><div className="line" /><small>Recibí conforme</small></div>
              <div><div className="line" /><small>Notaría 17</small></div>
            </div>
          </div>
        ))}

        <div className="sheet-actions no-print">
          <button className="btn" onClick={onClose}>Cerrar</button>
          <button className="btn primary" onClick={() => window.print()}>
            Imprimir / Guardar PDF
          </button>
        </div>
      </div>
    </div>
  );
}
