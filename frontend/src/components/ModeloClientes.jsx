// Configuración del modelo de riesgo por cliente (fracc. IV, solo admin).
import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { LinearProgress } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import SaveIcon from '@mui/icons-material/Save';
import Boton from './ui/Boton';
import CampoTexto from './ui/CampoTexto';
import Cifra from './ui/Cifra';
import ListaEditable from './ui/ListaEditable';
import { Flotante } from './ui/flotantes';
import Nota from './ui/Nota';
import Segmentos from './ui/Segmentos';
import useDireccion from './ui/useDireccion';
import { confirmar } from './ui/dialogos';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const BASE = `${API}/consolidado/modelo`;
// Qué significa cada valor; los calcula el sistema con estos criterios.
const CRITERIOS = {
  acto: ['Según el valor del acto en la metodología', 'Según el valor del acto en la metodología', 'Según el valor del acto en la metodología'],
  perfil: ['Sin señales', 'Persona moral o fideicomiso, representante, o falta actividad u origen', 'Actividad de riesgo'],
  historial: ['Hasta 2 actos en 12 meses', '3 a 5 actos', 'Más de 5, o rebasa lo declarado'],
  monto: ['Bajo el umbral y sin efectivo', 'Desde el umbral, o efectivo, o pago sin capturar', 'Efectivo desde el umbral, o 3 veces el umbral'],
  area: ['Mexicano con domicilio en Chihuahua', 'Otro estado o extranjero', 'País de las listas'],
  pep: ['Sin alertas', 'PEP mexicana', 'PEP extranjera o coincidencia en listas'],
};
const lineas = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean);

export default function ModeloClientes() {
  const [d, setD] = useState(null);
  const [c, setC] = useState(null);
  const [paises, setPaises] = useState('');
  const [actividades, setActividades] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [cambios, setCambios] = useState(false);
  const [seccion, setSeccion] = useState('factores');
  const anim = useDireccion(seccion === 'factores' ? 0 : 1);

  const cargar = useCallback(async () => {
    try {
      const { data } = await axios.get(BASE);
      setD(data);
      // si hay un borrador guardado se sigue trabajando sobre él
      const actual = { ...data.config, ...data.borrador?.parametros };
      setC(actual);
      setPaises(actual.paises.join('\n'));
      setActividades(actual.actividades.join('\n'));
      setCambios(false);
    } catch (e) {
      setError(e?.response?.data?.message || 'No se pudo consultar.');
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const parametros = () => ({ ...c, paises: lineas(paises), actividades: lineas(actividades) });
  const editar = (poner) => (valor) => { poner(valor); setCambios(true); setAviso(''); };
  const borrador = async (peticion, listo) => {
    setError('');
    setAviso('');
    try {
      await peticion();
      await cargar();
      setAviso(listo);
    } catch (e) {
      // un 404 sin mensaje es un servidor que todavía no se reinició con la función nueva
      setError(e?.response?.data?.message || (e?.response?.status === 404 ? 'El servidor todavía no tiene esta función: hay que reiniciarlo.' : 'No se pudo completar.'));
    }
  };
  const guardarBorrador = () => borrador(() => axios.put(`${BASE}/borrador`, parametros()), 'Borrador guardado. Todavía no se aplica.');
  const descartar = async () => {
    if (!await confirmar('¿Quitar el borrador y volver a lo que está aprobado?')) return;
    borrador(() => axios.delete(`${BASE}/borrador`), 'Borrador descartado.');
  };
  const aprobar = async () => {
    if (!await confirmar('El modelo quedará aprobado a su nombre como versión nueva y los clientes se reclasificarán. ¿Continuar?')) return;
    setError('');
    setAviso('');
    try {
      await axios.put(BASE, parametros());
      await cargar();
      setAviso('Modelo aprobado. Los clientes se reclasificaron.');
    } catch (e) {
      setError(e?.response?.data?.message || 'No se pudo guardar.');
    }
  };

  if (!c) return error ? <Nota tono="error">{error}</Nota> : <LinearProgress />;
  const total = Object.keys(d.factores).reduce((s, id) => s + Number(c.pesos[id] || 0), 0);

  return (
    <div className="ui-bloque">
      <Flotante mensaje={aviso} />
      <Segmentos label="Sección" value={seccion} onChange={setSeccion} opciones={[
        { valor: 'factores', texto: 'Factores y pesos' },
        { valor: 'listas', texto: 'Países y actividades de riesgo' },
      ]} />

      <div key={seccion} className={`ui-interior ${anim}`}>
        {error && <Nota tono="error">{error}</Nota>}
        
        {!lineas(paises).length && <Nota tono="alerta">La lista de países está vacía: no se detectará el riesgo alto obligatorio por país.</Nota>}

        {seccion === 'factores' && (
          <>
            <div className="ui-cifras compacta">
              <Cifra nombre="Clientes con expediente" tono="azul" valor={d.resumen.total} />
              <Cifra nombre="Riesgo alto" tono="alto" valor={d.resumen.ALTO} />
              <Cifra nombre="Riesgo medio" tono="medio" valor={d.resumen.MEDIO} />
              <Cifra nombre="Riesgo bajo" tono="bajo" valor={d.resumen.BAJO} />
              <Cifra nombre="Incompletos" valor={d.resumen.incompletos} />
            </div>
            <div className="ui-table-wrap ui-estira">
              <table className="ui-table ui-compacta">
                <colgroup><col style={{ width: 120 }} /><col style={{ width: 170 }} /><col /><col /><col /><col style={{ width: 105 }} /></colgroup>
                <thead><tr><th>Grupo</th><th>Factor</th><th>1 Bajo</th><th>2 Medio</th><th>3 Alto</th><th>Peso %</th></tr></thead>
                <tbody>
                  {Object.entries(d.factores).map(([id, [grupo, nombre]]) => (
                    <tr key={id}>
                      <td>{grupo}</td>
                      <td><strong>{nombre}</strong></td>
                      {[0, 1, 2].map((n) => <td key={n} style={{ fontSize: 12.5 }}>{CRITERIOS[id]?.[n]}</td>)}
                      <td>
                        <input className="ui-num" type="number" min="0" max="100" aria-label={`Peso de ${nombre}`} value={c.pesos[id] ?? ''}
                          onChange={(e) => editar(setC)({ ...c, pesos: { ...c.pesos, [id]: Number(e.target.value) } })} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ui-cortes">
              <strong className="ui-tarjeta-titulo">Puntaje → nivel</strong>
              <CampoTexto label="Bajo hasta" type="number" value={c.corteBajo} onChange={(v) => editar(setC)({ ...c, corteBajo: v })} sx={{ width: 100 }} />
              <CampoTexto label="Medio hasta" type="number" value={c.corteMedio} onChange={(v) => editar(setC)({ ...c, corteMedio: v })} sx={{ width: 100 }} />
              <p>
                El puntaje es la suma ponderada de los factores, de 1.00 a 3.00. Siempre en alto: PEP extranjera, no residente ligado a un país de la lista y coincidencia confirmada en listas.
                Sin la información indispensable no se concluye que el riesgo es bajo. Reevaluación: bajo cada 6 meses, medio cada 4, alto cada 3.
              </p>
            </div>
          </>
        )}

        {seccion === 'listas' && (
          <div className="ui-etiquetas-par ui-estira">
            <ListaEditable
              titulo="Países de riesgo" columna="País" ayuda="GAFI y regímenes fiscales preferentes." placeholder="Escriba un país y presione Enter"
              vacio="Todavía no hay países. Escríbalos arriba o pegue una lista."
              valores={lineas(paises)} onChange={(v) => editar(setPaises)(v.join('\n'))}
            />
            <ListaEditable
              titulo="Actividades u ocupaciones de riesgo" columna="Actividad u ocupación" ayuda="Se comparan con la actividad del cliente." placeholder="Escriba una actividad y presione Enter"
              vacio="Todavía no hay actividades. Escríbalas arriba o pegue una lista (una por renglón)."
              valores={lineas(actividades)} onChange={(v) => editar(setActividades)(v.join('\n'))}
            />
          </div>
        )}
      </div>

      {Math.abs(total - 100) > 0.01 && <Nota tono="alerta">Las ponderaciones suman {total}; deben sumar 100.</Nota>}
      <div className="ui-acciones">
        <span className="ui-conteo">
          {d.config.version ? (
            <>
              <strong>Modelo aprobado: versión {d.config.version}</strong>, por {d.config.guardadoPor || '—'}
              {d.config.createdAt ? `, el ${new Date(d.config.createdAt).toLocaleDateString('es-MX')}` : ''}.
            </>
          ) : <>Versión vigente: inicial. <strong>Pendiente de aprobación.</strong></>}
          {cambios ? ' Hay cambios sin guardar.' : d.borrador ? ' Hay un borrador guardado que aún no se aplica.' : ''}
        </span>
        {d.borrador && <Boton tipo="borde" onClick={descartar}>Descartar borrador</Boton>}
        <Boton tipo="primario" startIcon={<SaveIcon />} onClick={guardarBorrador} disabled={!cambios}>Guardar borrador</Boton>
        <Boton tipo="exito" startIcon={<CheckCircleIcon />} onClick={aprobar} listo={aviso.startsWith('Modelo aprobado')}>Aprobar modelo</Boton>
      </div>
    </div>
  );
}
