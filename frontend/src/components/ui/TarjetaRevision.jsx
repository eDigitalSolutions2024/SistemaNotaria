// components/ui/TarjetaRevision.jsx — algo que hay que revisar (alerta, aviso, coincidencia):
// etiquetas arriba, el mensaje, datos sueltos, historial y abajo las acciones.
// etiquetas: [{ texto, clase }]   datos: [[nombre, valor]]
import React from 'react';
import Historial from './Historial';
import TextoLegal from './TextoLegal';
import './base.css';

export default function TarjetaRevision({ ref, tono = '', etiquetas = [], fecha, motivo, datos = [], historial, resaltada, children, acciones }) {
  const conDato = datos.filter(([, valor]) => valor);
  return (
    <article ref={ref} className={`ui-revision ${tono}${resaltada ? ' ui-foco' : ''} datos-entrada`}>
      <header>
        {etiquetas.filter(Boolean).map((e) => <span key={e.texto} className={e.clase || 'ui-accion'}>{e.texto}</span>)}
        {fecha && <time>{fecha}</time>}
      </header>
      {children}
      {motivo && <div className="ui-motivo"><strong>¿Por qué aparece?</strong><p><TextoLegal texto={motivo} /></p></div>}
      {conDato.length > 0 && (
        <dl>
          {conDato.map(([nombre, valor]) => <div key={nombre}><dt>{nombre}</dt><dd><TextoLegal texto={valor} /></dd></div>)}
        </dl>
      )}
      <Historial entradas={historial} />
      {acciones && <footer>{acciones}</footer>}
    </article>
  );
}
