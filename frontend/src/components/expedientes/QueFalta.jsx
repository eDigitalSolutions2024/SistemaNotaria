// Cliente de riesgo alto: qué hay que hacer, qué falta y dónde se hace.
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import PriorityHighIcon from '@mui/icons-material/PriorityHigh';
import Boton from '../ui/Boton';
import Nota from '../ui/Nota';
import Pasos from '../ui/Pasos';
import Ventana from '../ui/Ventana';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const DOCUMENTOS = ['Cuestionario de origen y destino firmado', 'Comprobante de consulta en listas', 'Verificación en la Secretaría de Economía', 'Documentos de familiares y sociedades vinculadas'];
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export default function QueFalta({ personas, editable, onLlenar, onSubir, onVerAlertas, recargar }) {
  const altos = personas.filter((p) => p.gradoRiesgo === 'ALTO');
  const [alertas, setAlertas] = useState(null); // null: no se pudieron consultar
  const [abierta, setAbierta] = useState(false);
  const [error, setError] = useState('');
  const hayAltos = altos.length > 0;

  useEffect(() => {
    if (!hayAltos) return undefined;
    let vivo = true;
    axios.get(`${API}/consolidado/alertas`, { params: { estado: 'ABIERTA' } })
      .then(({ data }) => { if (vivo) setAlertas(data.filter((a) => a.tipo === 'SEGUIMIENTO')); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [hayAltos, recargar]);

  if (!hayAltos) return null;

  const cuestionario = async (p) => {
    setError('');
    try {
      const { data } = await axios.get(`${API}/clientes-generales/cuestionario/${p.id}`, { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cuestionario-${p.nombre}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('No se pudo generar el cuestionario.');
    }
  };
  const ir = (accion) => () => { setAbierta(false); accion(); };

  const pasosDe = (p) => {
    const pendientes = p.riesgoPendientes || [];
    const datos = pendientes.filter((x) => !x.startsWith('Constancia'));
    const esPep = pendientes.some((x) => x.startsWith('Constancia'));
    const llenar = editable ? [{ texto: 'Llenar', onClick: ir(() => onLlenar(p.id)) }] : [];
    const seguimientos = alertas?.filter((a) => norm(a.nombre) === norm(p.nombre));
    return [
      { titulo: 'Llenar los datos de riesgo', hecho: !datos.length, detalle: datos.length ? `Falta: ${datos.join(', ')}` : 'Completos', acciones: llenar },
      esPep && { titulo: 'Constancia de aprobación (persona políticamente expuesta)', hecho: false, detalle: 'Se llena en la sección de riesgo.', acciones: llenar },
      ...(p.documentos || []).filter((d) => DOCUMENTOS.includes(d.etiqueta)).map((d) => ({
        titulo: d.etiqueta,
        hecho: d.ok,
        detalle: d.ok ? 'Ya está en el expediente' : d.etiqueta === DOCUMENTOS[0] ? 'Descárguelo, que lo firme el cliente y súbalo.' : 'Falta subirlo al expediente.',
        acciones: [
          ...(d.etiqueta === DOCUMENTOS[0] ? [{ texto: 'Descargar', onClick: () => cuestionario(p) }] : []),
          ...(editable && !d.ok ? [{ texto: 'Subir', onClick: ir(onSubir) }] : []),
        ],
      })),
      seguimientos && {
        titulo: 'Revisar sus operaciones',
        hecho: !seguimientos.length,
        detalle: seguimientos.length ? `${seguimientos.length} operación(es) por revisar; anote qué se revisó.` : 'Sin operaciones por revisar.',
        acciones: seguimientos.length && onVerAlertas ? [{ texto: 'Ver alertas', onClick: ir(() => onVerAlertas(p.nombre)) }] : [],
      },
    ].filter(Boolean);
  };

  const listas = altos.map((p) => ({ p, pasos: pasosDe(p) }));
  const faltan = listas.reduce((n, x) => n + x.pasos.filter((s) => !s.hecho).length, 0);

  return (
    <>
      <div className={`exp-riesgo${faltan ? '' : ' listo'}`}>
        <PriorityHighIcon />
        <span>
          <strong>Cliente de riesgo alto</strong>
          <small>{faltan ? `Faltan ${faltan} paso(s) por hacer` : 'Todo lo requerido está hecho'}</small>
        </span>
        <Boton tipo={faltan ? 'peligro' : 'borde'} grande onClick={() => setAbierta(true)}>Ver qué falta</Boton>
      </div>
      <Ventana abierta={abierta} onCerrar={() => setAbierta(false)} ancho="md" Icono={PriorityHighIcon} tono={faltan ? 'rojo' : 'verde'}
        titulo="Cliente de riesgo alto: qué hacer" subtitulo="Se puede seguir con el trámite, pero hay que dejar esto completo.">
        <div className="ui-pila">
          {error && <Nota tono="error">{error}</Nota>}
          {listas.map(({ p, pasos }) => (
            <div key={p.id}>
              <strong className="ui-may">{p.nombre}</strong>
              <Pasos pasos={pasos} />
            </div>
          ))}
          <Nota>Además se vuelve a evaluar cada 3 meses (riesgo medio cada 4, bajo cada 6).</Nota>
        </div>
      </Ventana>
    </>
  );
}
