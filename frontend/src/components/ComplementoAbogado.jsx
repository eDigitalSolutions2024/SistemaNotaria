// src/components/ComplementoAbogado.jsx
// Pestaña "Completar datos" del expediente: el abogado termina por pasos lo que
// recepción no captura.
import React, { useCallback, useEffect, useState } from 'react';
import { Flotante } from './ui/flotantes';
import axios from 'axios';
import { Alert, Button } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';

import API_URL from '../api';
import Boton from './ui/Boton';
import PersonaForm, { personaDesdeRegistro, datosComplemento } from './PersonaForm';
import SolicitanteInstrumento from './SolicitanteInstrumento';
import BeneficiariosActo from './BeneficiariosActo';
import { MotivoCambio, MOTIVO_VACIO, motivoCompleto } from './HistorialExpediente';
import '../css/RegistrarGenerales.css';
import { confirmar } from './ui/dialogos';

const PERFIL = ['monto_mensual_estimado', 'actos_mensuales_estimados', 'origen_recursos', 'destino_recursos', 'proposito_relacion'];
const esPreguntaBC = (f) => f.startsWith('¿Conoce');
const cuantos = (n) => (n ? `Faltan ${n}` : 'Listo');

// Pasos que se llenan por persona
const PASOS_PERSONA = [
  {
    id: 'identificacion', titulo: 'Identificación', ayuda: 'El documento con el que se identificó.',
    faltan: (r) => (r.faltantes_complemento || []).filter((f) => !esPreguntaBC(f)).length,
  },
  {
    id: 'beneficiario', titulo: 'Beneficiario Controlador', ayuda: '¿Alguien más se beneficia de este acto o lo controla?',
    faltan: (r) => (r.faltantes_complemento || []).filter(esPreguntaBC).length + (r.bc_pendientes?.length || 0),
  },
  {
    id: 'operaciones', titulo: 'Operaciones', ayuda: 'Cuánto espera operar el cliente y de dónde vienen sus recursos.',
    faltan: (r) => PERFIL.filter((c) => r[c] === undefined || r[c] === null || r[c] === '').length,
  },
  {
    id: 'riesgo', titulo: 'Grado de riesgo', ayuda: 'Uso interno de la notaría. El cliente no lo ve.',
    faltan: (r) => r.riesgo_pendientes?.length || 0,
  },
];

// Las fotos viajan aparte: no son datos del expediente.
const sinFotos = (persona) => ({
  ...persona,
  beneficiarios_controladores: (persona.beneficiarios_controladores || []).map(({ fotos, ...b }) => b),
});
const hayFotos = (persona) => !!persona?.beneficiarios_controladores?.some((b) => b.fotos?.length);
// mismo criterio con el que el servidor descarta beneficiarios vacíos
const conDatos = (b) => Object.entries(b).some(([k, v]) => k !== '_id' && k !== 'fotos' && String(v ?? '').trim());

export default function ComplementoAbogado({ clienteId, personaInicial, solicitante, onGuardado, onRegistrar }) {
  const [personas, setPersonas] = useState(null);
  const [edicion, setEdicion] = useState(null); // { id, persona, cambiada }
  const [paso, setPaso] = useState('identificacion');
  const [motivo, setMotivo] = useState(MOTIVO_VACIO);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');

  const abrir = useCallback((r) => {
    setError('');
    setMotivo({ ...MOTIVO_VACIO, motivo_cambio: r.faltantes_complemento?.length ? 'Completar expediente' : '' });
    setEdicion({ id: r._id, persona: personaDesdeRegistro(r), cambiada: false });
  }, []);

  const cargar = useCallback(async () => {
    try {
      const { data } = await axios.get(`${API_URL}/clientes-generales/por-cliente/${clienteId}`);
      const lista = (data || []).filter((r) => !r.dado_de_baja);
      setPersonas(lista);
      return lista;
    } catch (e) {
      setPersonas([]);
      setError(e?.response?.data?.message || 'No se pudieron cargar las personas del cliente.');
      return [];
    }
  }, [clienteId]);

  useEffect(() => {
    cargar().then((lista) => { if (lista.length) abrir(lista[0]); });
  }, [cargar, abrir]);

  const elegirPersona = useCallback(async (r) => {
    if (edicion?.id === r._id) return;
    if ((edicion?.cambiada || hayFotos(edicion?.persona)) && !await confirmar('Hay cambios sin guardar. ¿Descartarlos?')) return;
    setExito('');
    abrir(r);
  }, [edicion, abrir]);

  // se llegó desde el botón "Completar datos" de una persona en el resumen
  useEffect(() => {
    const r = personas?.find((x) => x._id === personaInicial?.id);
    if (r) { elegirPersona(r); setPaso(personaInicial.paso || 'identificacion'); }
    // solo cuando se vuelve a pedir una persona
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personaInicial]);

  if (personas === null) return <div className="exp-card">Cargando…</div>;
  if (!personas.length) {
    return (
      <div className="exp-card exp-sin-datos">
        <span>{error || 'Primero registre sus datos generales.'}</span>
        {!error && onRegistrar && <Boton tipo="primario" grande onClick={onRegistrar}>Registrar sus datos generales</Boton>}
      </div>
    );
  }

  const actual = personas.find((r) => r._id === edicion?.id) || personas[0];
  const pasos = [
    ...PASOS_PERSONA.map((p) => {
      const n = p.faltan(actual);
      return { ...p, estado: cuantos(n), listo: !n };
    }),
    {
      id: 'solicitante', titulo: 'Solicitante', ayuda: 'Quién vino a pedir el instrumento.',
      estado: cuantos(solicitante?.pendientes?.length || 0), listo: !solicitante?.pendientes?.length,
    },
    { id: 'beneficiarios', titulo: 'Beneficiarios', ayuda: 'Herederos, legatarios o fideicomisarios.', estado: 'Si aplica', opcional: true },
  ];
  const indice = pasos.findIndex((p) => p.id === paso);
  const info = pasos[indice];
  const dePersona = PASOS_PERSONA.some((p) => p.id === paso);
  const siguiente = pasos[indice + 1];

  const guardar = async (e) => {
    e.preventDefault();
    setExito('');
    const conFotos = hayFotos(edicion.persona);
    if (!edicion.cambiada && !conFotos) { setPaso(siguiente.id); return; }
    if (edicion.cambiada && !motivoCompleto(motivo)) { setError('Indique el motivo de la actualización.'); return; }
    setGuardando(true);
    setError('');
    try {
      if (edicion.cambiada) {
        await axios.put(`${API_URL}/clientes-generales/${edicion.id}`, {
          ...datosComplemento(sinFotos(edicion.persona)), ...motivo, seccion: 'COMPLEMENTO',
        });
      }
      const lista = await cargar();
      const guardada = lista.find((r) => r._id === edicion.id);
      if (guardada) abrir(guardada);

      // ya guardados, los beneficiarios nuevos tienen identificador: se suben sus fotos
      const fallidas = [];
      const enviados = (edicion.persona.beneficiarios_controladores || []).filter(conDatos);
      for (let i = 0; i < enviados.length; i += 1) {
        const bcId = guardada?.beneficiarios_controladores?.[i]?._id;
        for (const foto of enviados[i].fotos || []) {
          try {
            if (!bcId) throw new Error('Sin beneficiario');
            const fd = new FormData();
            fd.append('beneficiarioId', bcId);
            fd.append('foto', foto.file);
            await axios.post(`${API_URL}/clientes-generales/${edicion.id}/identificacion`, fd);
            URL.revokeObjectURL(foto.url);
          } catch (err) {
            fallidas.push({ i, foto });
          }
        }
      }
      if (fallidas.length) {
        // se quedan en pantalla para reintentar con "Guardar"
        setEdicion((a) => ({
          ...a,
          persona: {
            ...a.persona,
            beneficiarios_controladores: a.persona.beneficiarios_controladores.map((b, i) => ({
              ...b, fotos: fallidas.filter((x) => x.i === i).map((x) => x.foto),
            })),
          },
        }));
        setError(`No se pudieron subir ${fallidas.length} foto(s). Vuelva a presionar Guardar para reintentar.`);
      } else {
        setExito(conFotos ? 'Guardado. Las fotos quedaron en la pestaña Documentos.' : 'Guardado.');
        setPaso(siguiente.id);
      }
      onGuardado?.();
    } catch (err) {
      setError(err?.response?.data?.message || 'No se pudieron guardar los cambios.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      {personas.length > 1 && (
        <div className="exp-selector">
          {personas.map((r) => (
            <button key={r._id} type="button" className={r._id === actual._id ? 'activo' : ''} onClick={() => elegirPersona(r)}>
              {r.nombre_completo}
            </button>
          ))}
        </div>
      )}

      <div className="exp-pasos">
        {pasos.map((p, i) => (
          <button
            key={p.id} type="button" onClick={() => { setPaso(p.id); setError(''); setExito(''); }}
            className={`exp-paso ${p.id === paso ? 'activo' : ''} ${p.listo ? 'listo' : ''} ${p.opcional ? 'opcional' : ''}`}
          >
            <span className="exp-paso-num">{p.listo ? <CheckCircleIcon fontSize="small" /> : i + 1}</span>
            <span>
              <span className="exp-paso-titulo">{p.titulo}</span>
              <span className="exp-paso-estado">{p.estado}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="exp-card">
        <div className="exp-paso-cab">
          <h3>{info.titulo}</h3>
          <span className="exp-tenue">{info.ayuda}</span>
        </div>

        <Flotante mensaje={exito} />

        {dePersona && edicion && (
          <div className="registrar-generales-container exp-form">
            <form onSubmit={guardar}>
              <div className="persona-block">
                <PersonaForm
                  key={edicion.id}
                  parte="complemento"
                  seccion={paso}
                  riesgo
                  persona={edicion.persona}
                  fotosBC
                  onChange={(persona) => setEdicion((a) => ({
                    ...a, persona,
                    cambiada: a.cambiada || JSON.stringify(sinFotos(persona)) !== JSON.stringify(sinFotos(a.persona)),
                  }))}
                />
              </div>
              {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
              <div className="exp-pie">
                {edicion.cambiada && <MotivoCambio value={motivo} onChange={setMotivo} />}
                <div className="exp-pie-botones">
                  {indice > 0 && <Button onClick={() => setPaso(pasos[indice - 1].id)}>Anterior</Button>}
                  <Button type="submit" variant="contained" disabled={guardando} sx={{ whiteSpace: 'nowrap' }}>
                    {guardando ? 'Guardando…' : edicion.cambiada || hayFotos(edicion.persona) ? 'Guardar y continuar' : 'Continuar'}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        )}

        {paso === 'solicitante' && <SolicitanteInstrumento clienteId={clienteId} version={personas.length} onGuardado={onGuardado} />}
        {paso === 'beneficiarios' && <BeneficiariosActo clienteId={clienteId} />}
      </div>
    </>
  );
}
