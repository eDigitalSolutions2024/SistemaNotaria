// frontend/src/components/RegistrarGenerales.jsx
import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { io } from "socket.io-client";
import API_URL from "../api";
import "../css/RegistrarGenerales.css";
import GuiaDatosGenerales from "./GuiaDatosGenerales";
import FotoIdentificacion from "./FotoIdentificacion";
import { useAuth } from "../auth/AuthContext";
import PersonaForm, { crearPersonaVacia, datosBasicos, TIPOS_ACTO } from "./PersonaForm";
import { confirmar } from './ui/dialogos';
import PersonAddAltOutlinedIcon from '@mui/icons-material/PersonAddAltOutlined';
import Boton from './ui/Boton';
import SelectorForm from './ui/SelectorForm';
import "../css/RegistrarGeneralesPasos.css";

// Borrador de la captura: sobrevive a una recarga de la página. Vive solo en la
// pestaña (son datos personales y el equipo puede ser compartido) y por usuario.
// Las fotos no se guardan en el borrador.
function leerBorrador(clave) {
  try { return JSON.parse(sessionStorage.getItem(clave)) || {}; } catch { return {}; }
}

const CAMPOS_NOMBRE = ["nombres", "primer_apellido", "segundo_apellido"];
const partesDe = (c) => Object.fromEntries(CAMPOS_NOMBRE.map((k) => [k, c?.[k] || ""]));

export default function RegistrarGenerales({ onIrExpediente, clienteInicial }) {
  const { user } = useAuth();
  const claveBorrador = `borradorGenerales:${user?.id ?? ""}`;
  const [borrador] = useState(() => leerBorrador(claveBorrador));
  const formRef = useRef(null); // lo recorre la guía interactiva
  const [clientes, setClientes] = useState([]);
  const [loadingClientes, setLoadingClientes] = useState(true);
  const [errorClientes, setErrorClientes] = useState("");
  const [clienteSeleccionado, setClienteSeleccionado] = useState(borrador.cliente || "");
  const [clienteData, setClienteData] = useState(null);

  // Array de personas (cada elemento es un objeto con todos los campos)
  const [personas, setPersonas] = useState(() => (borrador.personas?.length
    ? borrador.personas.map((p) => ({ ...crearPersonaVacia(), ...p }))
    : [crearPersonaVacia()]));

  const [tipoActo, setTipoActo] = useState(borrador.tipoActo || "");
  const [guardadoId, setGuardadoId] = useState(null); // cliente recién guardado
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  // fotos que no se pudieron subir tras guardar: se reintentan sin volver a registrar
  const [fotosPendientes, setFotosPendientes] = useState([]);
  const [subiendoFotos, setSubiendoFotos] = useState(false);

  const subirFotos = async (pendientes) => {
    setSubiendoFotos(true);
    const fallidas = [];
    for (const foto of pendientes) {
      try {
        const fd = new FormData();
        fd.append("foto", foto.file);
        await axios.post(`${API_URL}/clientes-generales/${foto.personaId}/identificacion`, fd, {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
      } catch (error) {
        console.error("Error al subir la identificación:", error);
        fallidas.push(foto);
      }
    }
    setFotosPendientes(fallidas);
    setSubiendoFotos(false);
  };

  const [searchCliente, setSearchCliente] = useState("");

  // Guarda el borrador con cada cambio; con el formulario en blanco lo elimina
  useEffect(() => {
    const sinFotos = personas.map(({ fotos, ...p }) => p);
    const enBlanco = !clienteSeleccionado && JSON.stringify(sinFotos) === JSON.stringify([crearPersonaVacia()]);
    try {
      if (enBlanco) sessionStorage.removeItem(claveBorrador);
      else sessionStorage.setItem(claveBorrador, JSON.stringify({ cliente: clienteSeleccionado, tipoActo, personas: sinFotos }));
    } catch (e) {
      console.warn("No se pudo guardar el borrador:", e);
    }
  }, [claveBorrador, clienteSeleccionado, tipoActo, personas]);

  // Al recuperar un borrador: vuelve a ligar el cliente (o lo quita si ya no está disponible)
  useEffect(() => {
    if (loadingClientes || errorClientes || !clienteSeleccionado || clienteData) return;
    const data = clientes.find((c) => (c._id ?? c.id) === clienteSeleccionado);
    if (data) setClienteData(data);
    else setClienteSeleccionado("");
  }, [loadingClientes, errorClientes, clientes, clienteSeleccionado, clienteData]);

  const limpiarCaptura = async () => {
    if (!await confirmar("¿Borrar todo lo capturado en este formulario?")) return;
    personas.forEach((p) => (p.fotos || []).forEach((f) => URL.revokeObjectURL(f.url)));
    setClienteSeleccionado("");
    setClienteData(null);
    setTipoActo("");
    setPersonas([crearPersonaVacia()]);
    setGuardadoId(null);
    setMensaje("");
  };

  // 🔹 Cargar clientes al montar el componente
  useEffect(() => {
    const fetchClientes = async (silencioso = false) => {
      try {
        if (!silencioso) setLoadingClientes(true);
        const res = await axios.get(`${API_URL}/clientes/mis-clientes`, {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        // Filtrar solo Asignado / Finalizado
        const filtrados = res.data.filter(
          (c) => c.estado === "Asignado" || c.estado === "Finalizado"
        );
        setClientes(filtrados);
        setErrorClientes("");
      } catch (error) {
        console.error("Error al obtener clientes:", error);
        setErrorClientes("Error al cargar clientes");
      } finally {
        setLoadingClientes(false);
      }
    };

    fetchClientes();

    // otro usuario dio de alta o cambió un cliente: recarga la lista sin recargar la página
    const socket = io(API_URL.replace(/\/api\/?$/, ""), { path: "/socket.io" });
    socket.on("clienteActualizado", () => fetchClientes(true));
    return () => socket.disconnect();
  }, []);

  const esPoder = Boolean(
    clienteData?.motivo && clienteData.motivo.toUpperCase().includes("PODER")
  );

  const esRatificacion = Boolean(
    clienteData?.motivo && clienteData.motivo.toUpperCase().includes("RATIF")
  );

  const esTestamento = Boolean(
    clienteData?.motivo && clienteData.motivo.toUpperCase().includes("TESTAMENTO")
  );

  const rolesDisponibles = esPoder
    ? [
        { value: "Apoderado",   label: "Apoderado",   sub: "(quien recibe)" },
        { value: "Poderdante",  label: "Poderdante",  sub: "(quien otorga)" },
      ]
    : (esRatificacion || esTestamento)
    ? [
        { value: "Compareciente", label: "Compareciente", sub: "(quien ratifica)" },
        { value: "Testigo",       label: "Testigo",       sub: "(testigo)" },
      ]
    : [];

  // 🔹 Manejar cambio en el select de cliente
  const handleChangeCliente = (e) => {
    setClienteSeleccionado(e.target.value);
  };

  const handleChangePersona = (index, siguiente) => {
    setPersonas((prev) => prev.map((p, i) => (i === index ? siguiente : p)));
  };


  // 🔹 Añadir otra persona (botón +)
  const handleAddPersona = () => {
    setPersonas((prev) => [...prev, crearPersonaVacia()]);
  };

  // 🔹 Eliminar una persona (opcional, no permitimos borrar si solo hay una)
  const handleRemovePersona = (index) => {
    if (personas.length === 1) return;
    const nuevas = personas.filter((_, i) => i !== index);
    setPersonas(nuevas);
  };

  // 🔹 Validar antes de enviar
  const validarFormulario = () => {
    if (!clienteSeleccionado) {
      setMensaje("Debes seleccionar un cliente.");
      return false;
    }

    if (!tipoActo.trim()) {
      setMensaje("Indica el tipo de acto u operación.");
      return false;
    }

    // Validación de roles para Poder
    if (esPoder) {
      const sinRol = personas.findIndex((p) => !p.rol);
      if (sinRol !== -1) {
        setMensaje(`La persona ${sinRol + 1} debe tener un rol (Apoderado o Poderdante).`);
        return false;
      }
      if (!personas.some((p) => p.rol === "Poderdante")) {
        setMensaje("Se requiere al menos un Poderdante.");
        return false;
      }
    }

    // Validación de roles para Ratificación
    if (esRatificacion) {
      const sinRol = personas.findIndex((p) => !p.rol);
      if (sinRol !== -1) {
        setMensaje(`La persona ${sinRol + 1} debe tener un rol (Compareciente o Testigo).`);
        return false;
      }
      if (!personas.some((p) => p.rol === "Compareciente")) {
        setMensaje("Se requiere al menos un Compareciente.");
        return false;
      }
      if (!personas.some((p) => p.rol === "Testigo")) {
        setMensaje("Se requiere al menos un Testigo.");
        return false;
      }
    }

    // Validación de roles para Testamento (exactamente 1 compareciente y 3 testigos)
    if (esTestamento) {
      const sinRol = personas.findIndex((p) => !p.rol);
      if (sinRol !== -1) {
        setMensaje(`La persona ${sinRol + 1} debe tener un rol (Compareciente o Testigo).`);
        return false;
      }
      const numComparecientes = personas.filter((p) => p.rol === "Compareciente").length;
      const numTestigos = personas.filter((p) => p.rol === "Testigo").length;
      if (numComparecientes !== 1) {
        setMensaje(`El testamento requiere exactamente 1 Compareciente (tienes ${numComparecientes}).`);
        return false;
      }
      if (numTestigos !== 3) {
        setMensaje(`El testamento requiere exactamente 3 Testigos (tienes ${numTestigos}).`);
        return false;
      }
    }

    setMensaje("");
    return true;
  };

  // 🔹 Enviar datos al backend
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!validarFormulario()) return;

    try {
      setGuardando(true);
      setMensaje("");
      setGuardadoId(null);

      const clienteIdNum = Number(clienteSeleccionado);

      if (!clienteIdNum || Number.isNaN(clienteIdNum)) {
        setMensaje("Selecciona un cliente válido.");
        return;
      }

      const payload = {
        clienteId: clienteIdNum,
        personas: personas.map(({ fotos, ...p }) => ({ ...datosBasicos(p), tipo_acto: tipoActo.trim() })),
      };

      const { data: creados } = await axios.post(`${API_URL}/clientes-generales`, payload);

      // el servidor devuelve los registros en el mismo orden en que se enviaron
      const fotosNuevas = personas.flatMap((p, i) =>
        (p.fotos || []).map((f) => ({ file: f.file, personaId: creados[i]?._id, nombre: creados[i]?.nombre_completo })));
      personas.forEach((p) => (p.fotos || []).forEach((f) => URL.revokeObjectURL(f.url)));

      setMensaje("Datos generales guardados correctamente.");
      setGuardadoId(clienteIdNum);
      // Opcional: limpiar formulario
      setPersonas([crearPersonaVacia()]);
      await subirFotos(fotosNuevas);
    } catch (error) {
      console.error("Error al guardar datos generales:", error);
      setMensaje(
        error?.response?.data?.message ||
          "Error al guardar datos generales. Revisa la consola."
      );
    } finally {
      setGuardando(false);
    }
  };

  // 🔹 Filtrar clientes por nombre o teléfono
  const clientesFiltrados = clientes.filter((c) => {
    if (!searchCliente.trim()) return true; // si no hay texto, mostramos todos

    const term = searchCliente.toLowerCase();
    const nombre = (c.nombre || "").toLowerCase();
    const telefono = (c.numero_telefono || "").toLowerCase();

    return nombre.includes(term) || telefono.includes(term);
  });

  const clientesOrdenados = [...clientesFiltrados].sort((a, b) => {
    const idA = Number(a.id || a._id || 0);
    const idB = Number(b.id || b._id || 0);
    return idB - idA;
  });

  const clienteOptions = clientesOrdenados.map((c) => {
    const idCliente = c._id ?? c.id;
    const motivo = c.motivo && c.motivo.trim() !== '' ? c.motivo : 'Sin motivo';
    const telefono = c.numero_telefono || '';
    return {
      value: idCliente,
      label: `${c.nombre} - ${motivo} (${idCliente})${telefono ? ` · ${telefono}` : ''}`,
    };
  });

  const elegirCliente = (valor) => {
    const id = valor ? Number(valor) : "";
    setClienteSeleccionado(id);
    const data = id ? clientes.find((c) => (c._id ?? c.id) === id) || null : null;
    setClienteData(data);
    setGuardadoId(null);
    setTipoActo(data?.motivo || "");
    // resetear roles al cambiar de cliente (los roles dependen del tipo de trámite)
    const anterior = partesDe(clienteData);
    const nueva = partesDe(data);
    setPersonas((prev) => prev.map((p, i) => {
      const base = { ...p, rol: "" };
      if (i !== 0) return base;
      // solo se llena si está vacío o si era lo que se puso solo con el cliente anterior
      const libre = CAMPOS_NOMBRE.every((c) => !p[c] || p[c].toUpperCase() === anterior[c].toUpperCase());
      return libre ? { ...base, ...nueva } : base;
    }));
  };

  // Se llegó desde el expediente: deja elegido a ese cliente (una sola vez)
  const inicialAplicado = useRef(false);
  useEffect(() => {
    if (!clienteInicial || inicialAplicado.current || loadingClientes || errorClientes) return;
    inicialAplicado.current = true;
    const id = Number(clienteInicial);
    if (Number(clienteSeleccionado) === id) return;
    if (!clientes.some((c) => Number(c._id ?? c.id) === id)) {
      setMensaje(`El cliente #${id} no aparece en su lista (debe estar Asignado o Finalizado).`);
      return;
    }
    (async () => {
      // nunca mezclar lo capturado de otra persona con este cliente
      const enBlanco = JSON.stringify(personas.map(({ fotos, ...p }) => p)) === JSON.stringify([crearPersonaVacia()]);
      if (!enBlanco) {
        if (!await confirmar("Hay una captura sin guardar de otro cliente. ¿Borrarla para registrar a este?")) return;
        setPersonas([crearPersonaVacia()]);
      }
      elegirCliente(id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clienteInicial, loadingClientes, errorClientes, clientes]);

  return (
    <div className="registrar-generales-container">
      <h2>Registrar Datos Generales del Cliente</h2>

      {errorClientes && <p className="rgp-aviso">{errorClientes}</p>}

      <GuiaDatosGenerales formRef={formRef} />

      <form ref={formRef} onSubmit={handleSubmit}>
        <section className="rgp-paso">
          <header><span>1</span><div><h3>Su trámite</h3><p>Busque su nombre y confirme qué viene a hacer.</p></div></header>
          <div className="rgp-dos">
            <SelectorForm
              label="Cliente" value={clienteSeleccionado ? String(clienteSeleccionado) : ""} onChange={elegirCliente} sinBusqueda={false}
              placeholder={loadingClientes ? "Cargando clientes…" : "Escriba su nombre o teléfono"}
              opciones={clienteOptions.map((o) => ({ valor: String(o.value), texto: o.label }))}
            />
            <SelectorForm
              label="Tipo de acto u operación" required permitirOtro sinBusqueda={false} value={tipoActo} onChange={setTipoActo}
              placeholder="Elija o escriba el trámite" opciones={TIPOS_ACTO.map((t) => ({ valor: t, texto: t }))}
            />
          </div>
        </section>

        {personas.map((p, index) => (
          <section key={index} className="persona-block rgp-paso">
            <header>
              <span>{index + 2}</span>
              <div><h3>Persona {index + 1}</h3><p>Datos tal como aparecen en su identificación.</p></div>
              {personas.length > 1 && <Boton tipo="peligro" onClick={() => handleRemovePersona(index)}>Eliminar persona</Boton>}
            </header>

            <PersonaForm
              id={index}
              persona={p}
              onChange={(siguiente) => handleChangePersona(index, siguiente)}
              rolesDisponibles={rolesDisponibles}
              parte="basica"
            />

            <FotoIdentificacion
              fotos={p.fotos || []}
              onChange={(fotos) => handleChangePersona(index, { ...p, fotos })}
            />
          </section>
        ))}

        <button type="button" className="rgp-agregar" onClick={handleAddPersona}>
          <PersonAddAltOutlinedIcon fontSize="small" /> Añadir otra persona
        </button>

        <div className="rgp-final">
          {mensaje && <p className={`rgp-aviso ${guardadoId ? "ok" : ""}`} role="status">{mensaje}</p>}
          {subiendoFotos && <p className="rgp-nota">Subiendo fotos de identificación…</p>}
          {!subiendoFotos && fotosPendientes.length > 0 && (
            <div className="rgp-aviso">
              Los datos se guardaron, pero no se subieron {fotosPendientes.length} foto(s) de{" "}
              {[...new Set(fotosPendientes.map((f) => f.nombre))].join(", ")}.{" "}
              <Boton tipo="borde" onClick={() => subirFotos(fotosPendientes)}>Reintentar</Boton>
            </div>
          )}
          {guardadoId && (
            <div className="rgp-aviso ok">
              Listo. El abogado completa el resto del cliente #{guardadoId} en "Expedientes" → Complemento del abogado,
              y ahí mismo sube sus documentos.{" "}
              {onIrExpediente && <Boton tipo="borde" onClick={() => onIrExpediente(guardadoId)}>Ir a su expediente</Boton>}
            </div>
          )}
          <div className="rgp-botones">
            <Boton tipo="borde" grande disabled={guardando} onClick={limpiarCaptura} sx={{ '&.MuiButton-root': { height: 48, fontSize: 16, borderRadius: '12px' } }}>Borrar lo capturado</Boton>
            <Boton tipo="primario" grande type="submit" ocupado={guardando} disabled={loadingClientes} sx={{ '&.MuiButton-root': { height: 48, minWidth: '320px !important', fontSize: 16, borderRadius: '12px' } }}>
              {guardando ? "Guardando..." : "Guardar datos generales"}
            </Boton>
          </div>
        </div>
      </form>
    </div>
  );
}
