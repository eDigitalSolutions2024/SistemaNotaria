// components/ui/SelectorForm.jsx — selector para formularios: nombre arriba, buscador,
// botón para quitar y aviso del navegador cuando es obligatorio y está vacío.
// opciones: [{ valor, texto }]. permitirOtro deja usar un valor que no está en la lista.
import React from 'react';
import Desplegable from './Desplegable';

export default function SelectorForm({
  label, value, onChange, opciones, texto, marcada, required = false, disabled = false, permitirOtro = false,
  validar, limpiable = true, placeholder = 'Selecciona…', sinBusqueda,
}) {
  const actual = value || '';
  const visible = texto ?? opciones.find((o) => o.valor === actual)?.texto ?? actual;
  return (
    <div className="form-group">
      <label>{label}{required ? ' *' : ''}</label>
      <div className="ui-lista">
        <Desplegable
          nombre={label} opciones={opciones} texto={visible} placeholder={placeholder} deshabilitado={disabled} bloqueado={disabled}
          permitirOtro={permitirOtro} sinBusqueda={sinBusqueda} mayusculas validar={validar} sx={{ width: '100%' }}
          marcada={marcada || ((v) => v === actual)} onElegir={onChange}
          onLimpiar={limpiable && actual && !disabled ? () => onChange('') : undefined}
        />
        {required && !disabled && (
          <input className="ui-lista-requerido" tabIndex={-1} aria-hidden="true" autoComplete="off" required value={actual} onChange={() => {}} />
        )}
      </div>
    </div>
  );
}
