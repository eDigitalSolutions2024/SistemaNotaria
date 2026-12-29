// frontend/src/components/PersonaForm.jsx
// Captura del expediente de identificación de UNA persona (Anexos 3 y 5:
// física, 4 y 6: moral, 8: fideicomiso). Lo usan "Registrar datos generales" y la edición desde
// "Consultar datos generales". La validación definitiva la hace el backend
// (Backend/utils/expedienteIdentificacion.js).
import React from "react";
import "../css/RegistrarGenerales.css";
import { useGeo, CampoLista, esMexico as esPaisMexico, estadosMx, municipiosMx, localidadesMx, ciudadesDeEstado } from "./GeoCampos";
import CalendarioForm from './ui/CalendarioForm';
import SelectorForm from './ui/SelectorForm';
import { OCUPACIONES, esTextoCoherente } from './listasFrecuentes';
import RiesgoSeccion, { RIESGO_VACIO } from "./RiesgoSeccion";
import FotoIdentificacion from "./FotoIdentificacion";
import { confirmar } from './ui/dialogos';

export const TIPOS_ACTO = [
  "Compraventa de inmueble",
  "Donación de inmueble",
  "Adjudicación",
  "Mutuo o crédito con garantía",
  "Constitución de persona moral",
  "Modificación patrimonial de persona moral",
  "Fusión",
  "Escisión",
  "Compraventa de acciones o partes sociales",
  "Fideicomiso traslativo de dominio o de garantía",
  "Cesión de derechos de fideicomiso",
  "Poder irrevocable",
  "Poder revocable",
  "Poder general para pleitos y cobranzas",
  "Poder general para pleitos, cobranzas y actos de administración",
  "Poder para juicio sucesorio o repudio",
  "Poder especial",
  "Poder",
  "Testamento",
  "Ratificación de firmas",
];

const INE = "Credencial para votar (INE)";
const TARJETA_RESIDENTE = "Tarjeta de residente (INM)";

// Autoridad emisora de cada identificación. Vacía = depende del documento
// (la licencia la expide cada estado).
const AUTORIDADES = {
  [INE]: "Instituto Nacional Electoral",
  "Pasaporte mexicano": "Secretaría de Relaciones Exteriores",
  "Pasaporte extranjero": "",
  "Licencia de conducir": "",
  [TARJETA_RESIDENTE]: "Instituto Nacional de Migración",
  "Cartilla militar": "Secretaría de la Defensa Nacional",
};
const IDENTIFICACIONES = Object.keys(AUTORIDADES);

// Cambios al elegir una identificación: llena la autoridad y borra el número,
// que pertenecía al documento anterior.
const elegirIdentificacion = (nombre) => ({
  identificacion_nombre: nombre,
  identificacion_autoridad: AUTORIDADES[nombre] || "",
  identificacion_numero: "",
});

// Identificación más probable según la nacionalidad. Solo reemplaza si está
// vacía o si era la sugerida para la otra nacionalidad; lo que se eligió a mano
// se respeta.
const sugerirIdentificacion = (persona, pais) => {
  if (!pais) return {};
  const sugerida = esPaisMexico(pais) ? INE : TARJETA_RESIDENTE;
  const actual = persona.identificacion_nombre;
  if (actual && ![INE, TARJETA_RESIDENTE].includes(actual)) return {};
  return actual === sugerida ? {} : elegirIdentificacion(sugerida);
};

const DOMICILIO_VACIO = {
  calle: "", num_exterior: "", num_interior: "", colonia: "",
  municipio: "", ciudad: "", entidad_federativa: "", codigo_postal: "",
};

const REPRESENTANTE_VACIO = {
  nombres: "", primer_apellido: "", segundo_apellido: "", fecha_nacimiento: "",
  rfc: "", curp: "",
  identificacion_nombre: INE, identificacion_autoridad: AUTORIDADES[INE], identificacion_numero: "",
};

export function crearPersonaVacia() {
  return {
    tipo_persona: "FISICA",
    condicion_estancia: "",
    tiene_documento_migratorio: false,
    num_identificacion_fiscal: "",
    fideicomiso_numero: "",
    nombre_completo: "",
    nombres: "",
    primer_apellido: "",
    segundo_apellido: "",
    denominacion: "",
    fecha_constitucion: "",
    representante: { ...REPRESENTANTE_VACIO },
    poderes_en_acta: false,
    rol: "",
    lugar_nacimiento_estado: "",
    lugar_nacimiento_ciudad: "",
    pais_nacimiento: "México",
    pais_nacionalidad: "México",
    fecha_nacimiento: "",
    ocupacion: "",
    estado_civil: "",
    estado_civil_con_quien: "",
    estado_civil_lugar_fecha: "",
    estado_civil_regimen: "",
    ...DOMICILIO_VACIO,
    municipio: "Juárez",
    ciudad: "Ciudad Juárez",
    entidad_federativa: "Chihuahua",
    pais_domicilio: "México",
    domicilio_mexico: { ...DOMICILIO_VACIO },
    domicilio_coincide_id: false,
    telefono_principal: "",
    telefono_secundario: "",
    correo_electronico: "",
    curp: "",
    rfc: "",
    identificacion_nombre: INE,
    identificacion_autoridad: AUTORIDADES[INE],
    identificacion_numero: "",
    actua_como_apoderado: false,
    conoce_beneficiario_controlador: "",
    beneficiarios_controladores: [],
    bc_procedimiento: "",
    bc_excepcion: "",
    bc_clave_pizarra: "",
    monto_mensual_estimado: "",
    actos_mensuales_estimados: "",
    origen_recursos: "",
    destino_recursos: "",
    proposito_relacion: "",
    pep_mexicana: false,
    pep_cargo: "",
    pep_ingresos: "",
    motivo_operar_mexico: "",
    grado_riesgo: "",
    justificacion_riesgo: "",
    pep_extranjera: false,
    consultas_listas: [],
    riesgo_alto: { ...RIESGO_VACIO },
  };
}

// El registro se llena en dos momentos: recepción captura hasta "Contacto" y el
// abogado completa lo demás en Expedientes → "Complemento del abogado".
const CAMPOS_COMPLEMENTO = [
  "monto_mensual_estimado", "actos_mensuales_estimados", "origen_recursos", "destino_recursos", "proposito_relacion",
  "representante", "poderes_en_acta",
  "identificacion_nombre", "identificacion_autoridad", "identificacion_numero", "domicilio_coincide_id",
  "actua_como_apoderado", "conoce_beneficiario_controlador",
  "beneficiarios_controladores", "bc_procedimiento", "bc_excepcion", "bc_clave_pizarra",
  "pep_mexicana", "pep_cargo", "pep_ingresos", "motivo_operar_mexico", "grado_riesgo", "justificacion_riesgo",
  "pep_extranjera", "consultas_listas", "riesgo_alto", "tiene_documento_migratorio",
];
const SOLO_FISICA = ["identificacion_nombre", "identificacion_autoridad", "identificacion_numero", "domicilio_coincide_id", "actua_como_apoderado", "conoce_beneficiario_controlador", "tiene_documento_migratorio"];
const SOLO_MORAL = ["representante", "poderes_en_acta"];

export const datosBasicos = (p) =>
  Object.fromEntries(Object.entries(p).filter(([campo]) => !CAMPOS_COMPLEMENTO.includes(campo)));

export function datosComplemento(p) {
  const ajenos = esEntidad(p) ? SOLO_FISICA : SOLO_MORAL;
  return Object.fromEntries(CAMPOS_COMPLEMENTO.filter((c) => !ajenos.includes(c)).map((c) => [c, p[c]]));
}

// Persona moral o fideicomiso: actúan por medio de un representante
const esEntidad = (p) => p.tipo_persona === "MORAL" || p.tipo_persona === "FIDEICOMISO";

const soloFecha = (v) => (v ? String(v).slice(0, 10) : "");

const crearBeneficiarioVacio = () => ({
  nombres: "", primer_apellido: "", segundo_apellido: "", fecha_nacimiento: "",
  pais_nacimiento: "", pais_nacionalidad: "México", curp: "", rfc: "",
  criterio: "", porcentaje: "", ocupacion: "", ...DOMICILIO_VACIO, pais_domicilio: "México",
  telefono_principal: "", correo_electronico: "",
  identificacion_nombre: "", identificacion_autoridad: "", identificacion_numero: "",
});

// Registro guardado -> estado del formulario. No parte nombres automáticamente:
// en registros anteriores los apellidos quedan vacíos para capturarlos a mano.
export function personaDesdeRegistro(r) {
  const base = crearPersonaVacia();
  const esAnterior = !r.calle;
  const p = { ...base };
  for (const campo of Object.keys(base)) {
    if (r[campo] !== undefined && r[campo] !== null) p[campo] = r[campo];
  }
  p.tipo_persona = r.tipo_persona || "FISICA";
  // solo para mostrar: el servidor los calcula y los ignora al guardar
  p.grado_efectivo = r.grado_efectivo || "";
  p.riesgo_calculado = r.riesgo_calculado || null;
  // sin identificación capturada todavía: se propone la más común
  if (!p.identificacion_nombre) Object.assign(p, elegirIdentificacion(INE));
  p.fecha_nacimiento = soloFecha(r.fecha_nacimiento);
  p.fecha_constitucion = soloFecha(r.fecha_constitucion);
  p.representante = { ...REPRESENTANTE_VACIO, ...(r.representante || {}) };
  p.representante.fecha_nacimiento = soloFecha(p.representante.fecha_nacimiento);
  p.domicilio_mexico = { ...DOMICILIO_VACIO, ...(r.domicilio_mexico || {}) };
  p.beneficiarios_controladores = (r.beneficiarios_controladores || []).map((b) => ({
    ...crearBeneficiarioVacio(), ...b, fecha_nacimiento: soloFecha(b.fecha_nacimiento), porcentaje: b.porcentaje ?? "",
  }));
  p.riesgo_alto = { ...RIESGO_VACIO, ...(r.riesgo_alto || {}) };
  if (esAnterior) {
    p.calle = r.domicilio || "";
    p.municipio = "";
    p.ciudad = "";
    p.entidad_federativa = "";
    p.pais_nacimiento = "";
    p.pais_nacionalidad = "";
    p.pais_domicilio = "";
  }
  return p;
}

const sinAcentos = (v) => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase();
const esMexico = (pais) => ["", "MEXICO", "MX"].includes(sinAcentos(pais));

// Respuestas frecuentes del perfil; siempre se puede escribir otra.
const opcionesDe = (...textos) => textos.map((t) => ({ valor: t, texto: t }));
const ORIGENES = opcionesDe('SUELDO', 'NEGOCIO PROPIO', 'AHORROS', 'VENTA DE UN BIEN', 'CRÉDITO BANCARIO O INFONAVIT', 'HERENCIA O DONACIÓN', 'PENSIÓN');
const DESTINOS = opcionesDe('COMPRA DE CASA HABITACIÓN', 'COMPRA DE TERRENO', 'LOCAL O NEGOCIO', 'INVERSIÓN', 'PAGO DE DEUDAS', 'PATRIMONIO FAMILIAR', 'NO APLICA');
const PROPOSITOS = opcionesDe('COMPRAVENTA DE INMUEBLE', 'OTORGAR UN PODER', 'TESTAMENTO', 'DONACIÓN', 'SUCESIÓN', 'CONSTITUIR UNA SOCIEDAD', 'RATIFICACIÓN DE DOCUMENTOS', 'CARTA O CONSTANCIA');

function Campo(props) {
  return props.type === 'date' ? <CalendarioForm {...props} /> : <CampoDeTexto {...props} />;
}

function CampoDeTexto({ label, value, onChange, required = false, type = "text", ...rest }) {
  return (
    <div className="form-group">
      <label>{label}{required ? " *" : ""}</label>
      <input type={type} value={value || ""} onChange={(e) => onChange(e.target.value)} required={required} {...rest} />
    </div>
  );
}

function Lista({ label, value, onChange, opciones, required = false }) {
  return (
    <SelectorForm
      label={label} value={value} onChange={onChange} required={required}
      opciones={opciones.map((o) => {
        const [v, t] = Array.isArray(o) ? o : [o, o];
        return { valor: v, texto: t };
      })}
    />
  );
}

function Casilla({ label, checked, onChange }) {
  return (
    <label className="pf-casilla">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

// onChange recibe solo los campos que cambian. Al cambiar un nivel se limpian
// los que dependen de él.
function Domicilio({ valor, onChange, geo, conPais = false, required = true, regionOpcional = false }) {
  const c = (campo) => (v) => onChange({ [campo]: v });
  const enMexico = !conPais || esPaisMexico(valor.pais_domicilio);
  const hijos = { entidad_federativa: "", municipio: "", ciudad: "" };

  return (
    <>
      <div className="form-row">
        {conPais && (
          <CampoLista
            label="País" value={valor.pais_domicilio} opciones={geo.paises} required={required}
            onChange={(v) => onChange({ pais_domicilio: v, ...(valor.pais_domicilio ? hijos : {}) })}
          />
        )}
        {enMexico ? (
          <>
            <CampoLista
              label="Estado" value={valor.entidad_federativa} opciones={estadosMx(geo.mx)} required={required}
              onChange={(v) => onChange({ entidad_federativa: v, municipio: "", ciudad: "" })}
            />
            <CampoLista
              label="Municipio o demarcación" value={valor.municipio} opciones={municipiosMx(geo.mx, valor.entidad_federativa)}
              required={required} disabled={!valor.entidad_federativa} placeholder={valor.entidad_federativa ? undefined : "Primero elige el estado"}
              onChange={(v) => onChange({ municipio: v, ciudad: "" })}
            />
            <CampoLista
              label="Ciudad o población" value={valor.ciudad} opciones={localidadesMx(geo.mx, valor.entidad_federativa, valor.municipio)}
              required={required} permitirOtro disabled={!valor.municipio} placeholder={valor.municipio ? undefined : "Primero elige el municipio"}
              onChange={c("ciudad")}
            />
          </>
        ) : (
          <>
            <Campo label="Estado o provincia" value={valor.entidad_federativa} onChange={c("entidad_federativa")} required={required && !regionOpcional} />
            <Campo label="Municipio o demarcación" value={valor.municipio} onChange={c("municipio")} required={required && !regionOpcional} />
            <Campo label="Ciudad o población" value={valor.ciudad} onChange={c("ciudad")} required={required} />
          </>
        )}
      </div>
      <div className="form-row">
        <Campo label="Calle" value={valor.calle} onChange={c("calle")} required={required} />
        <Campo label="Colonia" value={valor.colonia} onChange={c("colonia")} required={required} />
        <Campo label="Código postal" value={valor.codigo_postal} onChange={c("codigo_postal")} required={required} />
      </div>
      <div className="form-row">
        <Campo label="Número exterior" value={valor.num_exterior} onChange={c("num_exterior")} required={required} placeholder="S/N si no tiene" />
        <Campo label="Número interior" value={valor.num_interior} onChange={c("num_interior")} />
      </div>
    </>
  );
}

function Identificacion({ valor, onChange, required = true }) {
  return (
    <div className="form-row">
      <CampoLista
        label="Nombre de la identificación" value={valor.identificacion_nombre} opciones={IDENTIFICACIONES} required={required} permitirOtro
        onChange={(v) => onChange(elegirIdentificacion(v))}
      />
      <Campo label="Autoridad que la emite" value={valor.identificacion_autoridad} onChange={(v) => onChange({ identificacion_autoridad: v })} required={required} />
      <Campo label="Número de la identificación" value={valor.identificacion_numero} onChange={(v) => onChange({ identificacion_numero: v })} required={required} />
    </div>
  );
}

// Ningún campo es obligatorio: lo que falte se avisa en el expediente sin
// impedir el guardado.
function Beneficiarios({ persona: p, onChange, geo, conFoto }) {
  const moral = esEntidad(p);
  const fideicomiso = p.tipo_persona === "FIDEICOMISO";
  const lista = p.beneficiarios_controladores || [];
  const set = (campo) => (v) => onChange({ [campo]: v });
  const cambiar = (i, cambios) => onChange({ beneficiarios_controladores: lista.map((b, j) => (j === i ? { ...b, ...cambios } : b)) });
  const quitar = async (i) => {
    if (await confirmar("¿Quitar este Beneficiario Controlador? Al guardar quedará registrado en el historial.")) {
      onChange({ beneficiarios_controladores: lista.filter((_, j) => j !== i) });
    }
  };
  const exceptuado = moral && !fideicomiso && !!p.bc_excepcion;

  return (
    <>
      <h4 className="pf-titulo">Beneficiario Controlador</h4>
      <p className="help-text">
        {fideicomiso
          ? "Persona(s) física(s) que se benefician del fideicomiso o lo controlan."
          : moral
          ? "Persona(s) física(s) detrás de la empresa, en este orden: quien tenga 25 % o más del capital; si no, quien la controle por otros medios; en su defecto, el administrador o directivo de mayor grado."
          : "Persona que realmente se beneficia de la operación o decide sobre ella. Capture los datos con los que cuente."}
      </p>
      {moral && !fideicomiso && (
        <div className="form-row">
          <Lista
            label="Excepción (no se recaba)" value={p.bc_excepcion} onChange={set("bc_excepcion")}
            opciones={[["BOLSA", "Cotiza en bolsa de valores"], ["DERECHO_PUBLICO", "Persona moral de derecho público"]]}
          />
          {p.bc_excepcion === "BOLSA" && <Campo label="Clave de pizarra" value={p.bc_clave_pizarra} onChange={set("bc_clave_pizarra")} />}
        </div>
      )}
      {!exceptuado && (
        <>
          {lista.map((b, i) => (
            <div key={b._id || i} className="pf-beneficiario">
              <strong>Beneficiario {i + 1}</strong>
              <div className="form-row">
                <Campo label="Nombre(s)" value={b.nombres} onChange={(v) => cambiar(i, { nombres: v })} />
                <Campo label="Primer apellido" value={b.primer_apellido} onChange={(v) => cambiar(i, { primer_apellido: v })} />
                <Campo label="Segundo apellido" value={b.segundo_apellido} onChange={(v) => cambiar(i, { segundo_apellido: v })} />
              </div>
              <div className="form-row">
                <Campo label="Fecha de nacimiento" type="date" value={b.fecha_nacimiento} onChange={(v) => cambiar(i, { fecha_nacimiento: v })} />
                <CampoLista label="País de nacionalidad" value={b.pais_nacionalidad} opciones={geo.paises} onChange={(v) => cambiar(i, { pais_nacionalidad: v })} />
                <Campo label="CURP (si cuenta con ella)" value={b.curp} onChange={(v) => cambiar(i, { curp: v.toUpperCase() })} maxLength={18} />
                <Campo label="RFC (si cuenta con él)" value={b.rfc} onChange={(v) => cambiar(i, { rfc: v.toUpperCase() })} maxLength={13} />
              </div>
              {moral ? (
                <div className="form-row">
                  <Lista
                    label="¿Por qué es Beneficiario Controlador?" value={b.criterio} onChange={(v) => cambiar(i, { criterio: v })}
                    opciones={[["ACCIONES", "Tiene 25 % o más del capital"], ["CONTROL", "Controla por otros medios"], ["ADMINISTRADOR", "Administrador o alta dirección"]]}
                  />
                  {b.criterio === "ACCIONES" && (
                    <Campo label="Porcentaje que tiene" type="number" min={0} max={100} step="any" value={String(b.porcentaje ?? "")} onChange={(v) => cambiar(i, { porcentaje: v })} />
                  )}
                </div>
              ) : (
                <>
                  <div className="form-row">
                    <CampoLista label="País de nacimiento" value={b.pais_nacimiento} opciones={geo.paises} onChange={(v) => cambiar(i, { pais_nacimiento: v })} />
                    <SelectorForm label="Actividad u ocupación" value={b.ocupacion} onChange={(v) => cambiar(i, { ocupacion: v.toUpperCase() })} permitirOtro sinBusqueda={false} validar={esTextoCoherente} opciones={OCUPACIONES} />
                    <Campo label="Teléfono" value={b.telefono_principal} onChange={(v) => cambiar(i, { telefono_principal: v })} />
                    <Campo label="Correo electrónico" type="email" value={b.correo_electronico} onChange={(v) => cambiar(i, { correo_electronico: v })} />
                  </div>
                  <Domicilio valor={b} onChange={(c) => cambiar(i, c)} geo={geo} conPais required={false} />
                  <Identificacion valor={b} onChange={(c) => cambiar(i, c)} required={false} />
                </>
              )}
              {conFoto && <FotoIdentificacion fotos={b.fotos || []} onChange={(fotos) => cambiar(i, { fotos })} />}
              <button type="button" className="btn-remove-persona" onClick={() => quitar(i)}>Quitar beneficiario</button>
            </div>
          ))}
          <button type="button" className="btn-add-persona" onClick={() => onChange({ beneficiarios_controladores: [...lista, crearBeneficiarioVacio()] })}>
            + Agregar Beneficiario Controlador
          </button>
          {moral && (
            <div className="form-row">
              <Campo
                label="¿Cómo se identificó? (documentos revisados)" value={p.bc_procedimiento} onChange={set("bc_procedimiento")}
                placeholder="Ej. Libro de registro de acciones y acta de asamblea del 10/03/2025"
              />
            </div>
          )}
        </>
      )}
    </>
  );
}

// parte: "basica" (recepción), "complemento" (abogado) o sin indicar (todo).
export default function PersonaForm({ persona: p, onChange, rolesDisponibles = [], riesgo = false, parte, seccion, fotosBC = false, sinFideicomiso = false }) {
  // seccion: dentro del complemento, muestra solo ese paso
  const ver = (s) => !seccion || seccion === s;
  const verBasica = parte !== "complemento";
  const verComplemento = parte !== "basica";
  const exigir = !parte; // el complemento se puede guardar a medias
  const set = (campo) => (v) => onChange({ ...p, [campo]: v });
  const setCampo = (campo, v) => onChange({ ...p, [campo]: v });
  const geo = useGeo();
  const setVarios = (cambios) => onChange({ ...p, ...cambios });
  const setRepVarios = (cambios) => onChange({ ...p, representante: { ...p.representante, ...cambios } });
  const setRep = (campo, v) => setRepVarios({ [campo]: v });
  const setDomMx = (cambios) => onChange({ ...p, domicilio_mexico: { ...p.domicilio_mexico, ...cambios } });
  const setEstadoCivil = (v) =>
    onChange({
      ...p,
      estado_civil: v,
      ...(v === "Casado/a" ? {} : { estado_civil_con_quien: "", estado_civil_lugar_fecha: "", estado_civil_regimen: "" }),
    });

  const fideicomiso = p.tipo_persona === "FIDEICOMISO";
  const moral = esEntidad(p);
  const resideFuera = !esMexico(p.pais_domicilio);
  const extranjero = !esPaisMexico(p.pais_nacionalidad) && !!p.pais_nacionalidad;
  const visitante = !moral && extranjero && p.condicion_estancia === "VISITANTE";
  const moralExtranjera = p.tipo_persona === "MORAL" && extranjero;
  const setEstancia = (v) => {
    const actual = p.identificacion_nombre;
    const sugerida = v === "VISITANTE" ? "Pasaporte extranjero" : TARJETA_RESIDENTE;
    const reemplazar = !actual || [INE, TARJETA_RESIDENTE, "Pasaporte extranjero"].includes(actual);
    setVarios({ condicion_estancia: v, ...(reemplazar && actual !== sugerida ? elegirIdentificacion(sugerida) : {}) });
  };

  return (
    <>
      {verBasica && (
      <>
      <div className="form-row">
        <Lista
          label="Tipo de persona" value={p.tipo_persona} required
          // el fideicomiso no lleva domicilio propio (Anexo 8): se quitan los valores propuestos
          onChange={(v) => setVarios({ tipo_persona: v, ...(v === "FIDEICOMISO" ? { municipio: "", ciudad: "", entidad_federativa: "", pais_domicilio: "" } : {}) })}
          opciones={[["FISICA", "Persona física"], ["MORAL", "Persona moral (empresa o asociación)"], ...(sinFideicomiso ? [] : [["FIDEICOMISO", "Fideicomiso"]])]}
        />
        {rolesDisponibles.length > 0 && (
          <div className="form-group">
            <label>Rol en el trámite *</label>
            <div className="rol-selector">
              {rolesDisponibles.map((rol) => (
                <label key={rol.value} className={`rol-pill${p.rol === rol.value ? " activo" : ""}`}>
                  <input type="checkbox" checked={p.rol === rol.value} onChange={() => setCampo("rol", p.rol === rol.value ? "" : rol.value)} />
                  {rol.label} <span style={{ fontSize: 12, opacity: 0.7 }}>{rol.sub}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {fideicomiso ? (
        <>
          <h4 className="pf-titulo">Datos del fideicomiso</h4>
          <div className="form-row">
            <Campo label="Denominación o razón social del fiduciario" value={p.denominacion} onChange={set("denominacion")} required />
            <Campo label="Número o identificador del fideicomiso" value={p.fideicomiso_numero} onChange={set("fideicomiso_numero")} required />
            <Campo label="RFC del fideicomiso (si cuenta con él)" value={p.rfc} onChange={(v) => setCampo("rfc", v.toUpperCase())} maxLength={13} />
          </div>
        </>
      ) : moral ? (
        <>
          <h4 className="pf-titulo">Datos de la persona moral</h4>
          <div className="form-row">
            <Campo label="Denominación o razón social" value={p.denominacion} onChange={set("denominacion")} required />
            <Campo label="Fecha de constitución" type="date" value={p.fecha_constitucion} onChange={set("fecha_constitucion")} required />
            <CampoLista label="País de nacionalidad" value={p.pais_nacionalidad} onChange={set("pais_nacionalidad")} opciones={geo.paises} required />
          </div>
          <div className="form-row">
            <Campo label="Actividad, giro u objeto social" value={p.ocupacion} onChange={set("ocupacion")} required />
            <Campo label="RFC (si cuenta con él)" value={p.rfc} onChange={(v) => setCampo("rfc", v.toUpperCase())} maxLength={13} />
            {moralExtranjera && <Campo label="Número fiscal de su país (si cuenta con él)" value={p.num_identificacion_fiscal} onChange={set("num_identificacion_fiscal")} />}
          </div>
        </>
      ) : (
        <>
          <h4 className="pf-titulo">Datos personales</h4>
          <div className="form-row">
            <Campo label="Nombre(s)" value={p.nombres} onChange={set("nombres")} required />
            <Campo label="Primer apellido" value={p.primer_apellido} onChange={set("primer_apellido")} required />
            <Campo label="Segundo apellido" value={p.segundo_apellido} onChange={set("segundo_apellido")} />
          </div>
          <div className="form-row">
            <Campo label="Fecha de nacimiento" type="date" value={p.fecha_nacimiento} onChange={set("fecha_nacimiento")} required />
            <CampoLista
              label="País de nacimiento" value={p.pais_nacimiento} opciones={geo.paises} required
              onChange={(v) => setVarios({ pais_nacimiento: v, ...(p.pais_nacimiento ? { lugar_nacimiento_estado: "", lugar_nacimiento_ciudad: "" } : {}) })}
            />
            <CampoLista
              label="País de nacionalidad" value={p.pais_nacionalidad} opciones={geo.paises} required
              onChange={(v) => setVarios({ pais_nacionalidad: v, ...(esPaisMexico(v) ? { condicion_estancia: "" } : {}), ...sugerirIdentificacion(p, v) })}
            />
            {extranjero && (
              <Lista
                label="Condición de estancia en México" value={p.condicion_estancia} onChange={setEstancia} required
                opciones={[["RESIDENTE", "Residente temporal o permanente"], ["VISITANTE", "Visitante u otra estancia"]]}
              />
            )}
          </div>
          <div className="form-row">
            {esPaisMexico(p.pais_nacimiento) ? (
              <>
                <CampoLista
                  label="Estado de nacimiento" value={p.lugar_nacimiento_estado} opciones={estadosMx(geo.mx)} required
                  onChange={(v) => setVarios({ lugar_nacimiento_estado: v, lugar_nacimiento_ciudad: "" })}
                />
                <CampoLista
                  label="Ciudad o municipio de nacimiento" value={p.lugar_nacimiento_ciudad} opciones={ciudadesDeEstado(geo.mx, p.lugar_nacimiento_estado)}
                  required permitirOtro disabled={!p.lugar_nacimiento_estado} placeholder={p.lugar_nacimiento_estado ? undefined : "Primero elige el estado"}
                  onChange={set("lugar_nacimiento_ciudad")}
                />
              </>
            ) : (
              <>
                <Campo label="Estado o provincia de nacimiento" value={p.lugar_nacimiento_estado} onChange={set("lugar_nacimiento_estado")} />
                <Campo label="Ciudad de nacimiento" value={p.lugar_nacimiento_ciudad} onChange={set("lugar_nacimiento_ciudad")} />
              </>
            )}
            <SelectorForm label="Actividad u ocupación" value={p.ocupacion} onChange={(v) => setCampo("ocupacion", v.toUpperCase())} required permitirOtro sinBusqueda={false} validar={esTextoCoherente} opciones={OCUPACIONES} />
          </div>
          <div className="form-row">
            <Lista
              label="Estado civil" value={p.estado_civil} onChange={setEstadoCivil} required
              opciones={["Soltero/a", "Casado/a", "Viudo/a", "Divorciado/a", "Separado/a", "Concubinato/Union de Hecho"]}
            />
            <Campo label="CURP (si cuenta con ella)" value={p.curp} onChange={(v) => setCampo("curp", v.toUpperCase())} maxLength={18} />
            <Campo label="RFC (si cuenta con él)" value={p.rfc} onChange={(v) => setCampo("rfc", v.toUpperCase())} maxLength={13} />
          </div>
          {p.estado_civil === "Casado/a" && (
            <div className="form-row">
              <Campo label="Con quién se casó" value={p.estado_civil_con_quien} onChange={set("estado_civil_con_quien")} required />
              <Campo label="Lugar y fecha" value={p.estado_civil_lugar_fecha} onChange={set("estado_civil_lugar_fecha")} required placeholder="Ej. Cd. Juárez, Chih, 15/01/2020" />
              <Lista label="Régimen" value={p.estado_civil_regimen} onChange={set("estado_civil_regimen")} required opciones={["Bienes separados", "Conyugal"]} />
            </div>
          )}
        </>
      )}

      {!fideicomiso && (
        <>
          <h4 className="pf-titulo">Domicilio</h4>
          <Domicilio valor={p} onChange={setVarios} geo={geo} conPais regionOpcional={visitante || moralExtranjera} />
        </>
      )}
      {!moral && resideFuera && (
        <>
          <h4 className="pf-titulo">Domicilio en México (solo si tiene uno para recibir correspondencia)</h4>
          <Domicilio valor={p.domicilio_mexico} onChange={setDomMx} geo={geo} required={false} />
        </>
      )}

      <h4 className="pf-titulo">Contacto</h4>
      <div className="form-row">
        <Campo label={moral && !fideicomiso ? "Teléfono del domicilio" : "Teléfono principal"} value={p.telefono_principal} onChange={set("telefono_principal")} />
        <Campo label="Teléfono secundario" value={p.telefono_secundario} onChange={set("telefono_secundario")} />
        <Campo label="Correo electrónico (si cuenta con él)" type="email" value={p.correo_electronico} onChange={set("correo_electronico")} />
      </div>
      </>
      )}

      {verComplemento && (
      <>
      {riesgo && ver("operaciones") && (
        <>
          <h4 className="pf-titulo">Sus operaciones en la notaría</h4>
          <div className="form-row">
            <Campo label="¿Cuánto estima operar como máximo al mes? (pesos)" type="number" value={p.monto_mensual_estimado ?? ""} onChange={set("monto_mensual_estimado")} />
            <Campo label="¿Cuántos actos estima realizar como máximo al mes?" type="number" value={p.actos_mensuales_estimados ?? ""} onChange={set("actos_mensuales_estimados")} />
          </div>
          <div className="form-row">
            <SelectorForm
              label="¿De dónde provienen los recursos?" value={p.origen_recursos} onChange={set("origen_recursos")}
              permitirOtro sinBusqueda opciones={ORIGENES}
            />
            <SelectorForm
              label="¿Para qué se destinan los recursos o bienes?" value={p.destino_recursos} onChange={set("destino_recursos")}
              permitirOtro sinBusqueda opciones={DESTINOS}
            />
          </div>
          <div className="form-row">
            <SelectorForm
              label="¿Para qué acude a la notaría? (propósito de la relación)" value={p.proposito_relacion} onChange={set("proposito_relacion")}
              permitirOtro sinBusqueda opciones={PROPOSITOS}
            />
          </div>
        </>
      )}

      {moral ? (
        <>
          {ver("identificacion") && (
          <>
          <h4 className="pf-titulo">{fideicomiso ? "Delegado fiduciario o apoderado legal" : "Representante, apoderado o quien realiza el acto"}</h4>
          <div className="form-row">
            <Campo label="Nombre(s)" value={p.representante.nombres} onChange={(v) => setRep("nombres", v)} required={exigir} />
            <Campo label="Primer apellido" value={p.representante.primer_apellido} onChange={(v) => setRep("primer_apellido", v)} required={exigir} />
            <Campo label="Segundo apellido" value={p.representante.segundo_apellido} onChange={(v) => setRep("segundo_apellido", v)} />
          </div>
          <div className="form-row">
            <Campo label="Fecha de nacimiento" type="date" value={p.representante.fecha_nacimiento} onChange={(v) => setRep("fecha_nacimiento", v)} required={exigir} />
            <Campo label="RFC (RFC o CURP)" value={p.representante.rfc} onChange={(v) => setRep("rfc", v.toUpperCase())} maxLength={13} required={exigir && !moralExtranjera && !p.representante.curp} />
            <Campo label="CURP (RFC o CURP)" value={p.representante.curp} onChange={(v) => setRep("curp", v.toUpperCase())} maxLength={18} required={exigir && !moralExtranjera && !p.representante.rfc} />
          </div>
          <Identificacion valor={p.representante} onChange={setRepVarios} required={exigir} />
          <Casilla label={fideicomiso ? "Los poderes constan en el instrumento del fideicomiso" : "Los poderes del representante constan en el acta constitutiva"} checked={p.poderes_en_acta} onChange={set("poderes_en_acta")} />
          </>
          )}
          {ver("beneficiario") && <Beneficiarios persona={p} onChange={setVarios} geo={geo} conFoto={fotosBC} />}
        </>
      ) : (
        <>
          {ver("identificacion") && (
          <>
          <h4 className="pf-titulo">Identificación presentada</h4>
          <Identificacion valor={p} onChange={setVarios} required={exigir} />
          <Casilla label="El domicilio declarado coincide con el de la identificación (si no, se requiere comprobante)" checked={p.domicilio_coincide_id} onChange={set("domicilio_coincide_id")} />
          {visitante && <Casilla label="Cuenta con documento del Instituto Nacional de Migración" checked={p.tiene_documento_migratorio} onChange={set("tiene_documento_migratorio")} />}
          <Casilla label="Actúa como apoderado de otra persona (se requiere carta poder o poder notarial)" checked={p.actua_como_apoderado} onChange={set("actua_como_apoderado")} />
          </>
          )}
          {ver("beneficiario") && (
          <>
          <div className="form-row">
            <Lista
              label="¿Conoce la existencia de un Beneficiario Controlador?" value={p.conoce_beneficiario_controlador}
              onChange={set("conoce_beneficiario_controlador")} required={exigir} opciones={[["SI", "Sí"], ["NO", "No"]]}
            />
          </div>
          {p.conoce_beneficiario_controlador === "SI" && <Beneficiarios persona={p} onChange={setVarios} geo={geo} conFoto={fotosBC} />}
          </>
          )}
        </>
      )}

      {riesgo && ver("riesgo") && <RiesgoSeccion persona={p} onChange={setVarios} siempreAbierto={seccion === "riesgo"} />}
      </>
      )}
    </>
  );
}
