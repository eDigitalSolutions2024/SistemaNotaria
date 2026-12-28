// frontend/src/components/ConsultarGenerales.jsx
import React, { useEffect, useState } from "react";
import axios from "axios";
import { io } from "socket.io-client";
import API_URL from "../api";
import "../css/ConsultarGenerales.css";
import PersonaForm, { personaDesdeRegistro, datosBasicos, TIPOS_ACTO } from "./PersonaForm";
import { MotivoCambio, MOTIVO_VACIO, motivoCompleto, HistorialExpediente, textoUltimoCambio } from "./HistorialExpediente";
import { pedirTexto } from './ui/dialogos';
import Boton from './ui/Boton';
import Selector from './ui/Selector';
import Tarjeta from './ui/Tarjeta';
import Ventana from './ui/Ventana';
import "../css/ConsultarGeneralesFichas.css";

// 🔹 Helper para mostrar fecha_nacimiento sin desfase
const formatDate = (date) => {
  if (!date) return "";
  const d = new Date(date);
  const iso = d.toISOString().slice(0, 10); // "YYYY-MM-DD"
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
};

const isCasado = (estadoCivil = "") => String(estadoCivil || "").trim() === "Casado/a";


const composeLugarNacimiento = (ciudad = "", estado = "") => {
  const c = String(ciudad || "").trim();
  const e = String(estado || "").trim();
  if (c && e) return `${c}, ${e}`;
  if (c) return c;
  if (e) return e;
  return "";
};

const getLugarNacimientoDisplay = (p) => {
  const display = composeLugarNacimiento(p.lugar_nacimiento_ciudad, p.lugar_nacimiento_estado);
  return display || p.lugar_nacimiento || "";
};


const ConsultarGenerales = ({ onIrExpediente }) => {
  const [clientes, setClientes] = useState([]);
  const [loadingClientes, setLoadingClientes] = useState(true);
  const [errorClientes, setErrorClientes] = useState("");

  const [clienteSeleccionado, setClienteSeleccionado] = useState(null);
  const [datosCliente, setDatosCliente] = useState(null);

  const [generales, setGenerales] = useState([]);
  const [loadingGenerales, setLoadingGenerales] = useState(false);
  const [errorGenerales, setErrorGenerales] = useState("");

  const [descargandoPDF, setDescargandoPDF] = useState(false);
  const [errorPDF, setErrorPDF] = useState("");

  // edición de un registro (para completar expedientes anteriores)
  const [edicion, setEdicion] = useState(null); // { id, persona, anterior }
  const [guardando, setGuardando] = useState(false);
  const [errorEdicion, setErrorEdicion] = useState("");
  const [motivo, setMotivo] = useState(MOTIVO_VACIO);
  const [puedeEditar, setPuedeEditar] = useState(false);
  const [historialDe, setHistorialDe] = useState(null); // registro cuyo historial se ve

  const cambiarBaja = async (r, accion) => {
    const texto = await pedirTexto(`Motivo para ${accion === "baja" ? "dar de baja" : "reactivar"} a "${r.nombre_completo}":`);
    if (!texto || !texto.trim()) return;
    try {
      await axios.post(`${API_URL}/clientes-generales/${r._id}/${accion}`, { motivo: texto.trim() });
      setEdicion(null);
      await fetchGenerales(clienteSeleccionado);
    } catch (error) {
      setErrorGenerales(error?.response?.data?.message || "No se pudo completar la operación.");
    }
  };

  const abrirEdicion = (r) => {
    setErrorEdicion("");
    setMotivo({ ...MOTIVO_VACIO, motivo_cambio: r.faltantes?.length ? "Completar expediente" : "" });
    setEdicion({ id: r._id, persona: { ...personaDesdeRegistro(r), tipo_acto: r.tipo_acto || datosCliente?.motivo || "" }, anterior: r });
  };

  const guardarEdicion = async (e) => {
    e.preventDefault();
    if (!motivoCompleto(motivo)) {
      setErrorEdicion("Indique el motivo de la actualización.");
      return;
    }
    setGuardando(true);
    setErrorEdicion("");
    try {
      await axios.put(`${API_URL}/clientes-generales/${edicion.id}`, { ...datosBasicos(edicion.persona), ...motivo });
      setEdicion(null);
      await fetchGenerales(clienteSeleccionado);
    } catch (error) {
      setErrorEdicion(error?.response?.data?.message || "No se pudieron guardar los cambios.");
    } finally {
      setGuardando(false);
    }
  };

  const descargarCuestionario = async (r) => {
    try {
      const res = await axios.get(`${API_URL}/clientes-generales/cuestionario/${r._id}`, { responseType: "blob" });
      const link = document.createElement("a");
      link.href = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      link.download = `cuestionario-${r.clienteId}.pdf`;
      link.click();
      window.URL.revokeObjectURL(link.href);
    } catch (error) {
      setErrorGenerales("No se pudo generar el cuestionario.");
    }
  };

  const rolesDe = (motivo = "") => {
    const m = String(motivo).toUpperCase();
    if (m.includes("PODER")) return [{ value: "Apoderado", label: "Apoderado" }, { value: "Poderdante", label: "Poderdante" }];
    if (m.includes("RATIF") || m.includes("TESTAMENTO")) return [{ value: "Compareciente", label: "Compareciente" }, { value: "Testigo", label: "Testigo" }];
    return [];
  };

  // Cargar clientes al montar
  useEffect(() => {
    const fetchClientes = async (silencioso = false) => {
      try {
        if (!silencioso) setLoadingClientes(true);
        const res = await axios.get(`${API_URL}/clientes/mis-clientes`, {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        // res.data ya viene con: id, nombre, numero_telefono, estado, servicio, tieneCita...
        // Filtramos solo Asignado / Finalizado (igual que en RegistrarGenerales)
        const filtrados = res.data.filter(
          (c) => c.estado === "Asignado" || c.estado === "Finalizado"
        );
        setClientes(filtrados);
        setErrorClientes("");
      } catch (error) {
        console.error("Error al obtener clientes:", error);
        setErrorClientes("Error al cargar la lista de clientes.");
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

  // Cargar datos generales cuando se elige un cliente
  const fetchGenerales = async (clienteId) => {
    if (!clienteId) return;
    try {
      setLoadingGenerales(true);
      setErrorGenerales("");
      setGenerales([]);
      setPuedeEditar(false);
      axios.get(`${API_URL}/clientes-generales/permiso/${clienteId}`)
        .then((r) => setPuedeEditar(!!r.data?.puedeEditar))
        .catch(() => setPuedeEditar(false));

      const res = await axios.get(
        `${API_URL}/clientes-generales/por-cliente/${clienteId}`
      );
      setGenerales(res.data || []);
    } catch (error) {
      console.error("Error al obtener datos generales:", error);
      setErrorGenerales(
        error?.response?.data?.message ||
          "Error al obtener los datos generales del cliente."
      );
    } finally {
      setLoadingGenerales(false);
    }
  };

  const clientesOrdenados = [...clientes].sort((a, b) => {
    const idA = Number(a.id || a._id || 0);
    const idB = Number(b.id || b._id || 0);
    return idB - idA;
  });

  // Options para react-select
  const clienteOptions = clientesOrdenados.map((c) => {
    const idCliente = c._id ?? c.id;
    const motivo = c.motivo && c.motivo.trim() !== '' ? c.motivo : 'Sin motivo';
    const telefono = c.numero_telefono || '';

    return {
      value: idCliente,
      label: `${c.nombre} - ${motivo} (${idCliente})${telefono ? ` · ${telefono}` : ''}`,
    };
  });


  // Manejar cambio en el select
  const handleChangeCliente = (option) => {
    setEdicion(null);
    if (!option) {
      setClienteSeleccionado(null);
      setDatosCliente(null);
      setGenerales([]);
      return;
    }

    const id = option.value;
    setClienteSeleccionado(id);

    // Buscar datos del cliente en el arreglo original
    const cli = clientes.find((c) => (c._id ?? c.id) === id) || null;
    setDatosCliente(cli);

    // Traer datos generales del backend
    fetchGenerales(id);
  };

    const handleDescargarPDF = async () => {
    if (!clienteSeleccionado) return;
    if (!generales || generales.length === 0) return;

    try {
      setDescargandoPDF(true);
      setErrorPDF("");

      const url = `${API_URL}/clientes-generales/pdf/${clienteSeleccionado}`;

      // Usamos axios para traer el PDF como blob
      const res = await axios.get(url, {
        responseType: "blob",
      });

      const blob = new Blob([res.data], { type: "application/pdf" });
      const blobUrl = window.URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = blobUrl;
      link.setAttribute(
        "download",
        `datos-generales-${clienteSeleccionado}.pdf`
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (error) {
      console.error("Error al descargar PDF:", error);
      setErrorPDF(
        error?.response?.data?.message ||
          "Ocurrió un error al generar o descargar el PDF."
      );
    } finally {
      setDescargandoPDF(false);
    }
  };


  // grupo de datos de una ficha; lo vacío se muestra con una raya para que se note que falta
  const grupo = (titulo, filas) => (
    <section>
      <h4>{titulo}</h4>
      <dl>
        {filas.map(([nombre, valor]) => (
          <div key={nombre}><dt>{nombre}</dt><dd className={valor ? '' : 'vacio'}>{valor || '—'}</dd></div>
        ))}
      </dl>
    </section>
  );

  const ficha = (p, idx) => (
    <article key={p._id || idx} className={`cg-ficha${p.dado_de_baja ? ' baja' : ''}`}>
      <header>
        <span className="cg-num">{idx + 1}</span>
        <div className="cg-quien">
          <strong>{p.nombre_completo}</strong>
          {p.rol && <span>{p.rol}</span>}
        </div>
        <div className="cg-acciones">
          {p.grado_efectivo === "ALTO" && <Boton tipo="borde" onClick={() => descargarCuestionario(p)}>Cuestionario</Boton>}
          {puedeEditar && (
            <>
              {!p.dado_de_baja && (
                <Boton
                  tipo="primario"
                  title={p.faltantes_complemento?.length ? `Faltan: ${p.faltantes_complemento.join(", ")}` : undefined}
                  onClick={() => {
                    // Lo que falta (identificación, etc.) se llena en el expediente, no en este
                    // formulario de datos básicos: ahí mandamos directo a esa persona.
                    if (onIrExpediente && p.faltantes_complemento?.length) onIrExpediente(p.clienteId, p._id);
                    else abrirEdicion(p);
                  }}
                >
                  {p.faltantes?.length ? "Completar" : "Editar"}
                </Boton>
              )}
              <Boton tipo="borde" onClick={() => setHistorialDe(p)}>Ver historial</Boton>
              <Boton tipo={p.dado_de_baja ? "exito" : "peligro"} onClick={() => cambiarBaja(p, p.dado_de_baja ? "reactivar" : "baja")}>
                {p.dado_de_baja ? "Reactivar" : "Dar de baja"}
              </Boton>
            </>
          )}
        </div>
      </header>

      <div className="cg-estados">
        <span className={p.faltantes?.length ? 'mal' : 'bien'} title={(p.faltantes || []).join(", ")}>
          {p.faltantes?.length ? `Expediente incompleto (${p.faltantes.length})` : "Expediente completo"}
        </span>
        {p.grado_efectivo && (
          <span className={p.grado_efectivo === "ALTO" ? 'mal' : 'neutro'} title={(p.riesgo_pendientes || []).join(" · ")}>
            Riesgo {p.grado_efectivo.toLowerCase()}{p.riesgo_pendientes?.length ? ` · faltan ${p.riesgo_pendientes.length}` : ""}
          </span>
        )}
        {p.bc_pendientes?.length > 0 && <span className="ojo" title={p.bc_pendientes.join(" · ")}>Falta Beneficiario Controlador</span>}
        {p.alerta_riesgo?.length > 0 && <span className="mal">Riesgo alto en cliente #{p.alerta_riesgo.join(", #")}</span>}
        {p.revision_pendiente && <span className="ojo">Revisión anual pendiente</span>}
        {p.dado_de_baja && <span className="mal">Dado de baja: {p.baja?.motivo}</span>}
      </div>

      <div className="cg-datos">
        {grupo('Datos personales', [
          ['Lugar de nacimiento', getLugarNacimientoDisplay(p)],
          ['Fecha de nacimiento', formatDate(p.fecha_nacimiento)],
          ['Ocupación', p.ocupacion],
          ['Estado civil', p.estado_civil],
          ...(isCasado(p.estado_civil)
            ? [['Con quién', p.estado_civil_con_quien], ['Lugar y fecha', p.estado_civil_lugar_fecha], ['Régimen', p.estado_civil_regimen]]
            : []),
        ])}
        {grupo('Domicilio y contacto', [
          ['Domicilio', p.domicilio],
          ['Colonia', p.colonia],
          ['Teléfono principal', p.telefono_principal],
          ['Teléfono secundario', p.telefono_secundario],
          ['Correo electrónico', p.correo_electronico],
        ])}
        {grupo('Identificación', [['CURP', p.curp], ['RFC', p.rfc]])}
      </div>

      <footer>
        {textoUltimoCambio(p.ultima_actualizacion)}
        {!puedeEditar && <div>Solo lectura: modifica el abogado asignado, sus asistentes o el administrador.</div>}
      </footer>
    </article>
  );

  return (
    <div className="cg">
      {errorClientes && <p className="cg-error">{errorClientes}</p>}

      <Tarjeta>
        <div className={`cg-elegir${datosCliente ? ' con-cliente' : ''}`}>
          <Selector
            label="Buscar cliente" sinBusqueda={false} maximo={60} pie="Escriba nombre, trámite, número o teléfono"
            value=""
            placeholder={loadingClientes ? 'Cargando clientes…' : datosCliente ? 'Cambiar de cliente…' : 'Nombre o teléfono'}
            opciones={clienteOptions.map((o) => ({ valor: String(o.value), texto: o.label }))}
            onChange={(v) => handleChangeCliente(clienteOptions.find((o) => String(o.value) === v) || null)}
            sx={{ width: '100%' }}
          />
          {datosCliente && (
            <div className="cg-cliente">
              <span className="cg-inicial">{String(datosCliente.nombre || '').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('')}</span>
              <div className="cg-quien">
                <strong>{datosCliente.nombre}</strong>
                <span>{datosCliente.motivo?.trim() || 'Sin motivo'} · Cliente #{datosCliente.id}</span>
              </div>
              <dl>
                <div><dt>Teléfono</dt><dd>{datosCliente.numero_telefono || '—'}</dd></div>
                <div><dt>Estado</dt><dd className={`cg-punto ${datosCliente.estado === 'Finalizado' ? 'bien' : 'ojo'}`}>{datosCliente.estado || '—'}</dd></div>
                <div><dt>Servicio</dt><dd>{datosCliente.servicio || '—'}</dd></div>
                <div><dt>Tiene cita</dt><dd>{datosCliente.tieneCita ? 'Sí' : 'No'}</dd></div>
              </dl>
            </div>
          )}
        </div>
      </Tarjeta>

      {!clienteSeleccionado && <p className="cg-guia">Elija un cliente para ver las personas registradas en su trámite.</p>}

      {clienteSeleccionado && (
        <>
          <div className="cg-titulo">
            <h3>Personas registradas{generales.length ? ` (${generales.length})` : ''}</h3>
            <Boton
              tipo="suave" grande ocupado={descargandoPDF}
              disabled={!generales || generales.length === 0}
              onClick={handleDescargarPDF}
              title={!generales || generales.length === 0 ? "Primero registra datos generales para este cliente." : "Descargar PDF de datos generales"}
            >
              {descargandoPDF ? "Generando PDF..." : "Descargar PDF"}
            </Boton>
          </div>
          {loadingGenerales && <p className="cg-guia">Cargando datos generales...</p>}
          {errorGenerales && <p className="cg-error">{errorGenerales}</p>}
          {errorPDF && <p className="cg-error">{errorPDF}</p>}
          {!loadingGenerales && !errorGenerales && generales.length === 0 && (
            <p className="cg-guia">No hay datos generales registrados para este cliente.</p>
          )}
          {!loadingGenerales && generales.map(ficha)}
        </>
      )}

      <HistorialExpediente persona={historialDe} onClose={() => setHistorialDe(null)} />

      <Ventana
        abierta={!!edicion} onCerrar={() => setEdicion(null)} ancho="lg"
        titulo={edicion ? `Expediente de ${edicion.anterior.nombre_completo}` : ''}
        acciones={<Boton tipo="primario" type="submit" form="cg-edicion" ocupado={guardando}>{guardando ? "Guardando..." : "Guardar cambios"}</Boton>}
      >
        {edicion && (
          <div className="registrar-generales-container pf-edicion cg-ventana">
            <form id="cg-edicion" onSubmit={guardarEdicion}>
            {!edicion.anterior.primer_apellido && edicion.persona.tipo_persona === "FISICA" && (
              <div className="pf-aviso">
                Registro anterior. Nombre capturado: <strong>{edicion.anterior.nombre_completo}</strong>.
                Sepárelo en nombre(s) y apellidos, y revise el domicilio.
              </div>
            )}
            <div className="form-group">
              <label>Tipo de acto u operación *</label>
              <input
                list="cg-tipos-acto" required value={edicion.persona.tipo_acto}
                onChange={(e) => setEdicion({ ...edicion, persona: { ...edicion.persona, tipo_acto: e.target.value } })}
              />
              <datalist id="cg-tipos-acto">
                {TIPOS_ACTO.map((t) => <option key={t} value={t} />)}
              </datalist>
            </div>
            <div className="pf-aviso">
              Aquí se editan los datos básicos. Identificación, Beneficiario Controlador y lo demás se
              completan en "Expedientes" → Complemento del abogado.
            </div>
            <div className="persona-block">
              <PersonaForm
                parte="basica"
                id="edicion"
                persona={edicion.persona}
                onChange={(persona) => setEdicion((a) => ({ ...a, persona }))}
                rolesDisponibles={rolesDe(datosCliente?.motivo)}
              />
            </div>
            <MotivoCambio value={motivo} onChange={setMotivo} />
            {errorEdicion && <p className="mensaje-error">{errorEdicion}</p>}
            </form>
          </div>
        )}
      </Ventana>
    </div>
  );
};

export default ConsultarGenerales;
