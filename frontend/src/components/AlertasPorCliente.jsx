// Utilidades de alertas por cliente. Cuando un cliente tiene varias coincidencias en listas
// abiertas, se pueden confirmar o descartar todas juntas con una sola conclusión.
import React, { useState } from 'react';
import axios from 'axios';
import Boton from './ui/Boton';
import CampoTexto from './ui/CampoTexto';
import Nota from './ui/Nota';
import { confirmar } from './ui/dialogos';
import { notificar } from './ui/flotantes';
import './ui/base.css';

export const porCliente = (alertas) => {
  const grupos = new Map();
  alertas.forEach((a) => grupos.set(a.nombre, [...(grupos.get(a.nombre) || []), a]));
  return [...grupos];
};

export function VariasJuntas({ base, alertas, onCambio }) {
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const n = alertas.length;

  const atender = async (accion) => {
    if (!nota.trim()) { setError('Escriba qué se revisó o por qué se descartan.'); return; }
    const pregunta = accion === 'ATENDIDA'
      ? `¿Confirma que las ${n} coincidencias SÍ son de «${alertas[0].nombre}»? Se anotarán en su expediente y quedará como cliente de riesgo alto.`
      : `Las ${n} coincidencias de «${alertas[0].nombre}» se van a descartar como si fueran de otra persona. ¿Continuar?`;
    if (!await confirmar(pregunta)) return;
    setEnviando(true);
    setError('');
    let hechas = 0;
    try {
      for (const a of alertas) {
        await axios.post(`${base}/alertas/${a._id}/atender`, { accion, nota });
        hechas += 1;
      }
      notificar(`${n} coincidencias ${accion === 'ATENDIDA' ? 'confirmadas' : 'descartadas'}.`);
    } catch (e) {
      setError(`${e?.response?.data?.message || 'No se pudo guardar.'} (se guardaron ${hechas} de ${n})`);
      setEnviando(false);
    }
    onCambio();
  };

  return (
    <div className="ui-juntas">
      <strong>Resolver las {n} coincidencias juntas</strong>
      <div className="ui-fila">
        <CampoTexto label="Qué se revisó / conclusión (se anota en todas)" value={nota} onChange={setNota} sx={{ flex: 1, minWidth: 260 }} />
        <Boton tipo="peligro" grande disabled={enviando} onClick={() => atender('ATENDIDA')}>Sí son: confirmar las {n}</Boton>
        <Boton tipo="borde" grande disabled={enviando} onClick={() => atender('DESCARTADA')}>No son: descartar las {n}</Boton>
      </div>
      {error && <Nota tono="error">{error}</Nota>}
    </div>
  );
}
