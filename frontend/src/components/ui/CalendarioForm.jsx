// components/ui/CalendarioForm.jsx — fecha dentro de un formulario: nombre arriba,
// se puede teclear o elegir en el calendario. Mismo valor 'AAAA-MM-DD'.
import React from 'react';
import Calendario from './Calendario';

export default function CalendarioForm({ label, value, onChange, required = false }) {
  return (
    <div className="form-group">
      <label>{label}{required ? ' *' : ''}</label>
      <div className="ui-fecha">
        <Calendario nombre={label} escribir required={required} value={String(value || '').slice(0, 10)} onChange={onChange} sx={{ width: '100%' }} />
      </div>
    </div>
  );
}
