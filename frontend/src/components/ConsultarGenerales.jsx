// frontend/src/components/ConsultarGenerales.jsx
import React, { useEffect, useState } from "react";
import axios from "axios";
import { io } from "socket.io-client";
import Select from "react-select";
import API_URL from "../api";
import "../css/ConsultarGenerales.css";
import PersonaForm, { personaDesdeRegistro, datosBasicos, TIPOS_ACTO } from "./PersonaForm";
import { MotivoCambio, MOTIVO_VACIO, motivoCompleto, HistorialExpediente, textoUltimoCambio } from "./HistorialExpediente";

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
    const texto = window.prompt(`Motivo para ${accion === "baja" ? "dar de baja" : "reactivar"} a "${r.nombre_completo}":`);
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
      label: `${c.nombre} - ${motivo} (${idCliente})`,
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


  return (
    <div className="consultar-generales-container">
      <h2>Consultar datos generales del cliente</h2>

      {loadingClientes && <p>Cargando clientes...</p>}
      {errorClientes && <p className="mensaje-error">{errorClientes}</p>}

      {/* BLOQUE 1: Select de cliente */}
      <div className="cg-card">
        <div className="form-group">
          <label>Cliente</label>
          <Select
            options={clienteOptions}
            isSearchable
            placeholder="Selecciona un cliente..."
            noOptionsMessage={() => "No se encontraron clientes"}
            value={
              clienteSeleccionado
                ? clienteOptions.find((opt) => opt.value === clienteSeleccionado)
                : null
            }
            onChange={handleChangeCliente}
          />
          <small className="help-text">
            Escribe el nombre o teléfono para filtrar.
          </small>
        </div>
      </div>

      {/* BLOQUE 2: Resumen del cliente */}
      {datosCliente && (
        <div className="cg-card cg-resumen">
          <h3>Datos del cliente</h3>
          <div className="cg-resumen-grid">
            <div>
              <span className="cg-label">ID:</span>
              <span>{datosCliente.id}</span>
            </div>
            <div>
              <span className="cg-label">Nombre:</span>
              <span>{datosCliente.nombre}</span>
            </div>
            <div>
              <span className="cg-label">Teléfono:</span>
              <span>{datosCliente.numero_telefono}</span>
            </div>
            <div>
              <span className="cg-label">Estado:</span>
              <span>{datosCliente.estado}</span>
            </div>
            <div>
              <span className="cg-label">Servicio:</span>
              <span>{datosCliente.servicio || "—"}</span>
            </div>
            <div>
              <span className="cg-label">Tiene cita:</span>
              <span>{datosCliente.tieneCita ? "Sí" : "No"}</span>
            </div>
          </div>
        </div>
      )}

      {/* BLOQUE 3: Tabla de personas / datos generales */}
      {clienteSeleccionado && (
        <div className="cg-card">
          <div className="cg-card-header">
            <h3>Personas registradas</h3>
            <button
                type="button"
                className="cg-btn-pdf"
                disabled={
                descargandoPDF ||
                !generales ||
                generales.length === 0 ||
                !clienteSeleccionado
                }
                onClick={handleDescargarPDF}
                title={
                !generales || generales.length === 0
                    ? "Primero registra datos generales para este cliente."
                    : "Descargar PDF de datos generales"
                }
            >
                {descargandoPDF ? "Generando PDF..." : "Descargar PDF"}
            </button>
            </div>

          {loadingGenerales && <p>Cargando datos generales...</p>}
          {errorGenerales && (
            <p className="mensaje-error">{errorGenerales}</p>
            )}
          {errorPDF && (
            <p className="mensaje-error">{errorPDF}</p>
            )}


          {!loadingGenerales && !errorGenerales && generales.length === 0 && (
            <p>No hay datos generales registrados para este cliente.</p>
          )}

          {!loadingGenerales && generales.length > 0 && (
            <div className="cg-table-wrapper">
              <table className="cg-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Rol</th>
                    <th>Nombre o razón social</th>
                    <th>Lugar de nacimiento</th>
                    <th>Fecha de nacimiento</th>
                    <th>Ocupación</th>
                    <th>Estado civil</th>
                    <th>Domicilio</th>
                    <th>Colonia</th>
                    <th>Teléfono principal</th>
                    <th>Teléfono secundario</th>
                    <th>Correo electrónico</th>
                    <th>CURP</th>
                    <th>RFC</th>
                    <th>Expediente</th>
                  </tr>
                </thead>
                <tbody>
                  {generales.map((p, idx) => (
                    <tr key={p._id || idx}>
                      <td>{idx + 1}</td>
                      <td>{p.rol || "—"}</td>
                      <td>{p.nombre_completo}</td>
                      <td>{getLugarNacimientoDisplay(p)}</td>
                      <td>{formatDate(p.fecha_nacimiento)}</td>
                      <td>{p.ocupacion}</td>
                      <td>
                        <div>{p.estado_civil}</div>

                        {isCasado(p.estado_civil) && (
                          <div className="cg-ec-extra">
                            <div>
                              <strong>Con quién:</strong> {p.estado_civil_con_quien || "—"}
                            </div>
                            <div>
                              <strong>Lugar y fecha:</strong> {p.estado_civil_lugar_fecha || "—"}
                            </div>
                            <div>
                              <strong>Régimen:</strong> {p.estado_civil_regimen || "—"}
                            </div>
                          </div>
                        )}
                      </td>
                      <td>{p.domicilio}</td>
                      <td>{p.colonia}</td>
                      <td>{p.telefono_principal}</td>
                      <td>{p.telefono_secundario || ""}</td>
                      <td>{p.correo_electronico}</td>
                      <td>{p.curp}</td>
                      <td>{p.rfc}</td>
                      <td>
                        <div style={{ color: p.faltantes?.length ? "#b91c1c" : "#15803d" }} title={(p.faltantes || []).join(", ")}>
                          {p.faltantes?.length ? `Incompleto (${p.faltantes.length})` : "Completo"}
                        </div>
                        {p.bc_pendientes?.length > 0 && (
                          <div style={{ color: "#b45309" }} title={p.bc_pendientes.join(" · ")}>⚠ Falta Beneficiario Controlador</div>
                        )}
                        {p.grado_efectivo && (
                          <div style={{ color: p.grado_efectivo === "ALTO" ? "#b91c1c" : "#374151" }} title={(p.riesgo_pendientes || []).join(" · ")}>
                            Riesgo {p.grado_efectivo.toLowerCase()}{p.riesgo_pendientes?.length ? ` · faltan ${p.riesgo_pendientes.length}` : ""}
                          </div>
                        )}
                        {p.alerta_riesgo?.length > 0 && (
                          <div style={{ color: "#b91c1c" }}>⚠ Riesgo alto en cliente #{p.alerta_riesgo.join(", #")}</div>
                        )}
                        {p.grado_efectivo === "ALTO" && (
                          <button type="button" onClick={() => descargarCuestionario(p)}>Cuestionario</button>
                        )}
                        <div className="cg-ec-extra">{textoUltimoCambio(p.ultima_actualizacion)}</div>
                        {p.revision_pendiente && <div style={{ color: "#b45309", fontWeight: 600 }}>Revisión anual pendiente</div>}
                        {p.dado_de_baja && <div style={{ color: "#b91c1c", fontWeight: 600 }}>DADO DE BAJA: {p.baja?.motivo}</div>}
                        {puedeEditar ? (
                          <>
                            {!p.dado_de_baja && (
                              <button
                                type="button"
                                className="pf-btn"
                                title={p.faltantes_complemento?.length ? `Faltan: ${p.faltantes_complemento.join(", ")}` : undefined}
                                onClick={() => {
                                  // Lo que falta (identificación, etc.) se llena en el expediente, no en este
                                  // formulario de datos básicos: ahí mandamos directo a esa persona.
                                  if (onIrExpediente && p.faltantes_complemento?.length) onIrExpediente(p.clienteId, p._id);
                                  else abrirEdicion(p);
                                }}
                              >
                                {p.faltantes?.length ? "Completar" : "Editar"}
                              </button>
                            )}
                            <button type="button" className="pf-btn" onClick={() => setHistorialDe(p)}>Ver historial</button>
                            <button type="button" className="pf-btn" onClick={() => cambiarBaja(p, p.dado_de_baja ? "reactivar" : "baja")}>
                              {p.dado_de_baja ? "Reactivar" : "Dar de baja"}
                            </button>
                          </>
                        ) : (
                          <div className="cg-ec-extra">Solo lectura: modifica el abogado asignado, sus asistentes o el administrador.</div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

            </div>
          )}
        </div>
      )}

      <HistorialExpediente persona={historialDe} onClose={() => setHistorialDe(null)} />

      {edicion && (
        <div className="registrar-generales-container pf-edicion">
          <form onSubmit={guardarEdicion}>
            <h3>Expediente de {edicion.anterior.nombre_completo}</h3>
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
            <button type="submit" disabled={guardando}>{guardando ? "Guardando..." : "Guardar cambios"}</button>
            <button type="button" className="pf-btn" onClick={() => setEdicion(null)}>Cancelar</button>
          </form>
        </div>
      )}
    </div>
  );
};

export default ConsultarGenerales;
