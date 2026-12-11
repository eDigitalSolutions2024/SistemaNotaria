// frontend/src/components/GeoCampos.jsx
// Listas desplegables de país → estado → municipio → ciudad para el expediente
// de identificación. Catálogo de México: INEGI (src/data/geoMexico.json, con
// forma { estado: { municipio: [localidades urbanas] } }). Para otros países,
// estado y ciudad se escriben a mano.
import React, { useEffect, useState } from "react";
import Select from "react-select";
import CreatableSelect from "react-select/creatable";

let cache = null;
const cargarCatalogos = () => {
  if (!cache) {
    cache = Promise.all([import("../data/geoMexico.json"), import("../data/paises.json")])
      .then(([mx, paises]) => ({ mx: mx.default, paises: paises.default }))
      .catch((e) => { cache = null; throw e; });
  }
  return cache;
};

export function useGeo() {
  const [geo, setGeo] = useState({ mx: null, paises: [] });
  useEffect(() => {
    let vivo = true;
    cargarCatalogos()
      .then((g) => { if (vivo) setGeo(g); })
      .catch((e) => console.error("No se pudo cargar el catálogo geográfico:", e));
    return () => { vivo = false; };
  }, []);
  return geo;
}

const norm = (v) => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toUpperCase();
export const esMexico = (pais) => ["MEXICO", "MX"].includes(norm(pais));

// Busca una clave sin distinguir acentos ni mayúsculas (registros ya capturados)
const buscar = (obj, nombre) => {
  if (!obj) return undefined;
  const k = Object.keys(obj).find((x) => norm(x) === norm(nombre));
  return k ? obj[k] : undefined;
};
const ordenar = (lista) => [...new Set(lista)].sort((a, b) => a.localeCompare(b, "es"));

export const estadosMx = (mx) => (mx ? Object.keys(mx) : []);
export const municipiosMx = (mx, estado) => Object.keys(buscar(mx, estado) || {});
export const localidadesMx = (mx, estado, municipio) => buscar(buscar(mx, estado), municipio) || [];
// Para el lugar de nacimiento: ciudades y municipios de todo el estado
export const ciudadesDeEstado = (mx, estado) => {
  const e = buscar(mx, estado);
  return e ? ordenar([...Object.keys(e), ...Object.values(e).flat()]) : [];
};

const estilos = {
  control: (base, s) => ({
    ...base,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 2,
    background: s.isFocused ? "#fff" : "#f9fafb",
    borderColor: s.isFocused ? "#3b82f6" : "#e5e7eb",
    boxShadow: s.isFocused ? "0 0 0 3px rgba(59,130,246,0.1)" : "none",
    fontSize: 14,
  }),
  menu: (base) => ({ ...base, zIndex: 30, fontSize: 14 }),
};

// permitirOtro: deja escribir un valor que no está en la lista (p. ej. una
// localidad pequeña). El valor ya guardado se muestra aunque no esté en ella.
export function CampoLista({ label, value, onChange, opciones, required = false, permitirOtro = false, disabled = false, placeholder }) {
  const Componente = permitirOtro ? CreatableSelect : Select;
  return (
    <div className="form-group">
      <label>{label}{required ? " *" : ""}</label>
      <Componente
        classNamePrefix="geo"
        styles={estilos}
        aria-label={label}
        options={opciones.map((o) => ({ value: o, label: o }))}
        value={value ? { value, label: value } : null}
        onChange={(o) => onChange(o ? o.value : "")}
        required={required}
        isDisabled={disabled}
        isClearable
        placeholder={placeholder || "Selecciona o escribe para buscar..."}
        noOptionsMessage={() => "Sin coincidencias"}
        formatCreateLabel={(t) => `Usar "${t}"`}
      />
    </div>
  );
}
