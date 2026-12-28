// frontend/src/components/GeoCampos.jsx
// Listas desplegables de país → estado → municipio → ciudad para el expediente
// de identificación. Catálogo de México: INEGI (src/data/geoMexico.json, con
// forma { estado: { municipio: [localidades urbanas] } }). Para otros países,
// estado y ciudad se escriben a mano.
import React, { useEffect, useState } from "react";
import SelectorForm from "./ui/SelectorForm";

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

// permitirOtro: deja escribir un valor que no está en la lista (p. ej. una
// localidad pequeña). El valor ya guardado se muestra aunque no esté en ella.
export function CampoLista({ label, value, onChange, opciones, required = false, permitirOtro = false, disabled = false, placeholder }) {
  const mayus = (v) => String(v || "").toLocaleUpperCase("es-MX");
  return (
    <SelectorForm
      label={label} value={value} required={required} permitirOtro={permitirOtro} disabled={disabled}
      placeholder={placeholder || "Selecciona o escribe para buscar..."}
      texto={mayus(value)}
      opciones={opciones.map((o) => ({ valor: o, texto: mayus(o) }))}
      marcada={(v) => mayus(v) === mayus(value)}
      onChange={(v) => onChange(mayus(v))}
    />
  );
}
