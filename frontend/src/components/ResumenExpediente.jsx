// src/components/ResumenExpediente.jsx
// Pestaña "Resumen" del expediente: de un vistazo, qué falta de cada persona.
import React from 'react';
import { Button, Chip } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import HistoryIcon from '@mui/icons-material/History';

import { textoUltimoCambio } from './HistorialExpediente';

export const datosPendientes = (p) => [...(p.faltantes || []), ...(p.bcPendientes || []), ...(p.riesgoPendientes || [])];

const iniciales = (nombre) => String(nombre || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

function Documentos({ lista }) {
  return lista.map((d) => (
    <div key={d.etiqueta} className={`exp-item ${d.ok ? 'ok' : ''}`}>
      {d.ok ? <CheckCircleIcon fontSize="small" /> : <RadioButtonUncheckedIcon fontSize="small" />}
      <span>{d.etiqueta}</span>
    </div>
  ));
}

function Persona({ p, puedeEditar, onCompletar, onSubir, onHistorial }) {
  const faltan = datosPendientes(p);
  const docs = p.documentos || [];
  const listos = docs.filter((d) => d.ok).length;
  return (
    <div className="exp-card">
      <div className="exp-persona-cab">
        <div className="exp-avatar chico">{iniciales(p.nombre)}</div>
        <div style={{ flex: 1, minWidth: 180 }}>
          <div className="exp-persona-nombre">{p.nombre}</div>
          <div className="exp-tenue">{p.tipo === 'MORAL' ? 'Persona moral' : 'Persona física'}{p.rol ? ` · ${p.rol}` : ''}</div>
        </div>
        {p.gradoRiesgo && (
          <Chip size="small" color={p.gradoRiesgo === 'ALTO' ? 'error' : p.gradoRiesgo === 'MEDIO' ? 'warning' : 'success'} variant="outlined" label={`Riesgo ${p.gradoRiesgo.toLowerCase()}`} />
        )}
        {p.revisionPendiente && <Chip size="small" color="warning" label="Revisión anual pendiente" />}
        {puedeEditar && (
          <Button size="small" startIcon={<HistoryIcon />} onClick={onHistorial} title={textoUltimoCambio(p.ultimaActualizacion)}>Historial</Button>
        )}
      </div>

      <div className="exp-dos">
        <div className="exp-bloque">
          <div className="exp-bloque-titulo">
            <span>Datos</span>
            <span className={`exp-contador ${faltan.length ? 'falta' : 'ok'}`}>{faltan.length ? `Faltan ${faltan.length}` : 'Completos'}</span>
          </div>
          {faltan.map((f) => (
            <div key={f} className="exp-item falta"><ErrorOutlineIcon fontSize="small" /><span>{f}</span></div>
          ))}
          {!faltan.length && <div className="exp-item ok"><CheckCircleIcon fontSize="small" /><span>No falta ningún dato</span></div>}
          {puedeEditar && (
            <Button size="small" variant={faltan.length ? 'contained' : 'outlined'} onClick={onCompletar} sx={{ mt: 1 }}>
              {faltan.length ? 'Completar datos' : 'Editar datos'}
            </Button>
          )}
        </div>

        <div className="exp-bloque">
          <div className="exp-bloque-titulo">
            <span>Documentos</span>
            <span className={`exp-contador ${listos < docs.length ? 'falta' : 'ok'}`}>{listos} de {docs.length}</span>
          </div>
          <Documentos lista={docs} />
          {(p.beneficiarios || []).map((b) => (
            <div key={b.id} style={{ marginTop: 8 }}>
              <div className="exp-tenue">Beneficiario Controlador: <b>{b.nombre}</b></div>
              <Documentos lista={b.documentos} />
            </div>
          ))}
          <Button size="small" variant="outlined" onClick={onSubir} sx={{ mt: 1 }}>Subir documento</Button>
        </div>
      </div>
    </div>
  );
}

export default function ResumenExpediente({ exp, puedeEditar, onCompletar, onSubir, onHistorial, etiquetaTramite }) {
  return (
    <>
      {!exp.personas.length && (
        <div className="exp-card exp-tenue">Este cliente todavía no tiene datos generales registrados.</div>
      )}

      {exp.personas.map((p) => (
        <Persona
          key={p.id} p={p} puedeEditar={puedeEditar} onSubir={onSubir}
          onCompletar={() => onCompletar(p.id)}
          onHistorial={() => onHistorial({ _id: p.id, nombre_completo: p.nombre })}
        />
      ))}

      <div className="exp-dos">
        {exp.solicitante && (
          <div className="exp-card">
            <div className="exp-bloque-titulo"><span>Quién solicita el instrumento</span></div>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{exp.solicitante.nombre || 'Sin indicar'}</div>
            {exp.solicitante.pendientes.map((x) => (
              <div key={x} className="exp-item falta"><ErrorOutlineIcon fontSize="small" /><span>{x}</span></div>
            ))}
            {!exp.solicitante.pendientes.length && <div className="exp-item ok"><CheckCircleIcon fontSize="small" /><span>Identificación completa</span></div>}
          </div>
        )}

        <div className="exp-card">
          <div className="exp-bloque-titulo"><span>Trámites</span></div>
          {!exp.tramites.length && <div className="exp-tenue">Aún no tiene escritura ni protocolito.</div>}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {exp.tramites.map((t) => (
              <Chip
                key={`${t.tipo}:${t.control}`} size="small" color={t.tipo === 'Escritura' ? 'primary' : 'secondary'} variant="outlined"
                label={`${etiquetaTramite(t)} · ${t.docs} doc.`}
              />
            ))}
          </div>
        </div>
      </div>

      {exp.beneficiarios?.length > 0 && (
        <div className="exp-card">
          <div className="exp-bloque-titulo"><span>Beneficiarios designados</span></div>
          {exp.beneficiarios.map((b) => (
            <div key={b.id} style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 14 }}><b>{b.nombre}</b> <span className="exp-tenue">· {b.presentado ? 'Se presentó' : 'Pendiente de presentarse'}</span></div>
              <Documentos lista={b.documentos} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
