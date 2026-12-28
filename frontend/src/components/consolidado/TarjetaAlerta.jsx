// Una alerta, con lo necesario para resolverla.
import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import Boton from '../ui/Boton';
import CampoTexto from '../ui/CampoTexto';
import Nota from '../ui/Nota';
import TarjetaRevision from '../ui/TarjetaRevision';
import TextoLegal from '../ui/TextoLegal';
import { confirmar } from '../ui/dialogos';
import { notificar } from '../ui/flotantes';
import { BASE, ESTADOS, TIPOS, fechaHora, mensajeError } from './comun';

export default function TarjetaAlerta({ alerta: a, onCambio, resaltada }) {
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const caja = useRef(null);
  useEffect(() => { if (resaltada) caja.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [resaltada]);

  const deLista = a.tipo === 'COINCIDENCIA_LISTA';
  const parcial = deLista && a.coincidencia?.por === 'nombre parcial';
  const tono = a.estado !== 'ABIERTA' ? 'gris' : parcial ? 'naranja' : 'rojo';

  const enviar = async (peticion, listo, fallo) => {
    setEnviando(true);
    setError('');
    try {
      await peticion();
      notificar(listo);
      onCambio();
    } catch (e) {
      setError(mensajeError(e, fallo));
      setEnviando(false);
    }
  };

  const atender = async (accion) => {
    if (!nota.trim()) { setError('Escriba qué se revisó o por qué se descarta.'); return; }
    if (deLista && accion === 'ATENDIDA' && !await confirmar('¿Confirma que es la misma persona? Se anotará en su expediente y quedará como cliente de riesgo alto.')) return;
    enviar(() => axios.post(`${BASE}/alertas/${a._id}/atender`, { accion, nota }), accion === 'ATENDIDA' ? 'Alerta atendida.' : 'Alerta descartada.', 'No se pudo guardar.');
  };

  const generarAvisos = async () => {
    const aviso = 'Las escrituras de esta alerta quedarán como avisos pendientes en el módulo PLD.'
      + (a.porConfirmar ? ' Atención: se agruparon solo por nombre; confirme que sea la misma persona.' : '') + ' ¿Continuar?';
    if (!await confirmar(aviso)) return;
    enviar(() => axios.post(`${BASE}/alertas/${a._id}/generar-avisos`), 'Avisos pendientes generados.', 'No se pudieron generar los avisos.');
  };

  const resultado = (h) => ESTADOS[h.accion] || h.accion.charAt(0) + h.accion.slice(1).toLowerCase().replace('_', ' ');
  return (
    <TarjetaRevision
      ref={caja}
      tono={tono}
      resaltada={resaltada}
      fecha={fechaHora(a.createdAt)}
      etiquetas={[
        { texto: parcial ? 'Coincidencia parcial de nombre' : TIPOS[a.tipo] || a.tipo, clase: `ui-accion${tono === 'rojo' ? ' alerta' : ''}` },
        { texto: deLista && a.estado === 'ATENDIDA' ? 'Confirmada' : ESTADOS[a.estado] || a.estado, clase: `ui-estado${a.estado === 'ATENDIDA' ? ' si' : ''}` },
        a.porConfirmar && { texto: 'Agrupado solo por nombre: confirmar', clase: 'ui-accion alerta' },
      ]}
      motivo={deLista ? a.coincidencia?.motivo : ''}
      datos={deLista && a.coincidencia ? [['En la lista', a.coincidencia.detalle], ['RFC en la lista', a.coincidencia.rfc?.join(', ')], ...(a.coincidencia.datos || []).map((d) => [d.nombre, d.valor])] : []}
      historial={(a.historial || []).map((h) => ({
        titulo: resultado(h),
        fecha: fechaHora(h.fecha),
        quien: h.usuario,
        texto: h.accion !== 'GENERADA' && h.accion !== 'REABIERTA' ? h.nota : '',
        tono: h.accion === 'ATENDIDA' ? 'exito' : h.accion === 'REABIERTA' ? 'alerta' : '',
      }))}
      acciones={a.estado === 'ABIERTA' || error ? (
        <>
          {a.estado === 'ABIERTA' && (
            <div className="ui-fila" style={{ alignItems: 'flex-end' }}>
              <CampoTexto label="Qué se revisó / conclusión" value={nota} onChange={setNota} sx={{ flex: 1, minWidth: 240 }} />
              {a.tipo === 'ACUMULACION' && <Boton tipo="aviso" grande disabled={enviando} onClick={generarAvisos}>Generar avisos pendientes</Boton>}
              <Boton tipo={deLista ? 'peligro' : 'primario'} grande disabled={enviando} onClick={() => atender('ATENDIDA')}>{deLista ? 'Confirmar coincidencia' : 'Marcar atendida'}</Boton>
              {a.tipo !== 'EVALUACION_RIESGO' && a.tipo !== 'EFECTIVO_PROHIBIDO' && <Boton tipo="borde" grande disabled={enviando} onClick={() => atender('DESCARTADA')}>{deLista ? 'Descartar (es otra persona)' : 'Descartar'}</Boton>}
            </div>
          )}
          {error && <Nota tono="error">{error}</Nota>}
        </>
      ) : null}
    >
      <p><TextoLegal texto={a.mensaje} /></p>
    </TarjetaRevision>
  );
}
