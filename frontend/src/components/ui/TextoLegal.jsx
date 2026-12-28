// components/ui/TextoLegal.jsx — referencias a artículos con vista previa al pasar el cursor.
// <TextoLegal texto="… (art. 32)" /> marca solo los artículos de la lista de abajo;
// <Articulo clave="32" nota="…">etiqueta</Articulo> hace lo mismo con una etiqueta.
// Son resúmenes en palabras sencillas, no el texto literal de la ley.
import React from 'react';
import { Tooltip } from '@mui/material';
import './base.css';

const ARTICULOS = {
  17: ['LFPIORPI', 'Actividades vulnerables', 'Las actividades que obligan a identificar al cliente y, según el monto, a presentar aviso. La fracción XII es la de la fe pública (notarios y corredores).'],
  32: ['LFPIORPI', 'Límites al efectivo y metales preciosos', 'Prohíbe pagar o recibir pagos en efectivo o metales preciosos en ciertas operaciones. En la notaría aplica sobre todo a: inmuebles desde 8,025 UMA y acciones o partes sociales desde 3,210 UMA.'],
  33: ['LFPIORPI', 'La forma de pago en el instrumento', 'En las operaciones del art. 32 de 8,025 UMA o más, el instrumento debe identificar cómo se pagó.'],
  '69-B': ['Código Fiscal de la Federación', 'Operaciones inexistentes', 'El SAT señala a quien emite facturas sin tener activos, personal o capacidad para respaldarlas. Primero lo publica como presunto y, si no lo aclara, como definitivo.'],
  '23 Bis 3': ['Reglas de la LFPIORPI', 'Personas políticamente expuestas', 'Se avisa cuando una persona políticamente expuesta mexicana opera más de lo que explican sus ingresos.'],
  '23 Ter 1': ['Reglas de la LFPIORPI', 'Evaluación del perfil', 'El perfil transaccional del cliente se revisa cada seis meses. Con un solo acto, se integra con lo de ese acto.'],
  '23 Ter 2': ['Reglas de la LFPIORPI', 'Actos fuera de lo habitual', 'Se revisan los actos que se apartan de lo que el cliente había hecho antes.'],
};
const REFERENCIA = /(art(?:\.|[ií]culo) ?(\d+(?:-B)?(?: (?:Bis|Ter) \d)?))/i;

export function Articulo({ clave, nota, className = '', children }) {
  const dato = ARTICULOS[clave];
  if (!dato) return <span className={className}>{children}</span>;
  const [ley, tema, resumen] = dato;
  return (
    <Tooltip
      placement="top" enterTouchDelay={0} leaveTouchDelay={8000}
      slotProps={{ tooltip: { sx: { maxWidth: 380, p: 0 } } }}
      title={(
        <div className="ui-ley">
          <strong>Art. {clave}: {tema}</strong>
          <small>{ley} · resumen</small>
          <p>{resumen}</p>
          {nota && <p><b>En este caso:</b> {nota}</p>}
        </div>
      )}
    >
      <span className={`ui-articulo ${className}`} tabIndex={0}>{children}</span>
    </Tooltip>
  );
}

export default function TextoLegal({ texto }) {
  if (typeof texto !== 'string') return texto ?? null;
  // al partir con dos grupos quedan: texto, referencia, número, texto, …
  const trozos = texto.split(new RegExp(REFERENCIA.source, 'gi'));
  return trozos.map((t, i) => {
    if (i % 3 === 2) return null;
    return i % 3 === 1 ? <Articulo key={i} clave={trozos[i + 1]} className="ui-referencia">{t}</Articulo> : t;
  });
}
