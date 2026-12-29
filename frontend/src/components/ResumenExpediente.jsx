// src/components/ResumenExpediente.jsx
// Pestaña "Resumen" del expediente: de un vistazo, qué falta de cada persona.
import React, { useState } from 'react';
import { Chip } from '@mui/material';
import Boton from './ui/Boton';
import Paginacion from './ui/Paginacion';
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
      <span>{d.etiqueta}{d.opcional ? <small className="exp-tenue"> · opcional</small> : null}</span>
    </div>
  ));
}

function Persona({ p, puedeEditar, onCompletar, onSubir, onHistorial }) {
  const faltan = datosPendientes(p);
  const docs = (p.documentos || []).filter((d) => !d.opcional);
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
          <Boton tipo="borde" startIcon={<HistoryIcon />} onClick={onHistorial} title={textoUltimoCambio(p.ultimaActualizacion)}>Historial generales</Boton>
        )}
      </div>

      {/* un renglón por tema: nombre del tema, lo que hay y su acción */}
      <div className="exp-fila">
        <div className="exp-fila-nombre">
          <span>Datos</span>
          <span className={`exp-contador ${faltan.length ? 'falta' : 'ok'}`}>{faltan.length ? `Faltan ${faltan.length}` : 'Completos'}</span>
        </div>
        <div className="exp-chips">
          {faltan.map((f) => (
            <div key={f} className="exp-item falta"><ErrorOutlineIcon fontSize="small" /><span>{f}</span></div>
          ))}
          {!faltan.length && <span className="exp-tenue">No falta ningún dato</span>}
        </div>
        {puedeEditar && (
          <Boton tipo={faltan.length ? 'primario' : 'borde'} onClick={onCompletar}>
            {faltan.length ? 'Completar datos' : 'Editar datos'}
          </Boton>
        )}
      </div>

      <div className="exp-fila">
        <div className="exp-fila-nombre">
          <span>Documentos</span>
          <span className={`exp-contador ${listos < docs.length ? 'falta' : 'ok'}`}>{listos} de {docs.length}</span>
        </div>
        <div>
          <div className="exp-chips"><Documentos lista={p.documentos || []} /></div>
          {(p.beneficiarios || []).map((b) => (
            <div key={b.id} style={{ marginTop: 8 }}>
              <div className="exp-tenue" style={{ marginBottom: 4 }}>Beneficiario Controlador: <b>{b.nombre}</b></div>
              <div className="exp-chips"><Documentos lista={b.documentos} /></div>
            </div>
          ))}
        </div>
        <Boton onClick={onSubir}>Subir documento</Boton>
      </div>
    </div>
  );
}

const API = process.env.REACT_APP_API_URL || 'http://localhost:8010/api';
const pesos = (n) => (Number(n) || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

// Un cliente puede juntar decenas de renglones: se ven de 10 en 10 (o 15).
function usePaginas(lista) {
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(10);
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const actual = Math.min(pagina, paginas);
  return {
    visibles: lista.slice((actual - 1) * porPagina, actual * porPagina),
    pie: lista.length > 10 && { total: lista.length, pagina: actual, paginas, onPagina: setPagina, porPagina, onPorPagina: (n) => { setPorPagina(n); setPagina(1); } },
  };
}

function Tramites({ lista }) {
  const { visibles, pie } = usePaginas(lista);
  return (
    <div className="exp-card">
      <div className="exp-bloque-titulo">
        <span>Trámites</span>
        {lista.length > 0 && <span className="exp-tenue">{lista.length}</span>}
      </div>
      {!lista.length && <div className="exp-tenue">Aún no tiene escritura ni protocolito.</div>}
      {lista.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="exp-tabla">
            <thead><tr><th>Tipo</th><th>Número</th><th>Trámite</th><th>Documentos</th></tr></thead>
            <tbody>
              {visibles.map((t) => (
                <tr key={`${t.tipo}:${t.control}`}>
                  <td><span className={`exp-tipo ${t.tipo === 'Escritura' ? 'escritura' : 'protocolito'}`}>{t.tipo}</span></td>
                  <td><b>{t.control}</b></td>
                  <td className="ancha">{t.tramite || '—'}</td>
                  <td>{t.docs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pie && <Paginacion nombre="trámites" {...pie} />}
    </div>
  );
}

function Presupuestos({ lista }) {
  const { visibles, pie } = usePaginas(lista);
  return (
    <div className="exp-card">
      <div className="exp-bloque-titulo">
        <span>Presupuestos</span>
        {lista.length > 0 && <span className="exp-tenue">{lista.length}</span>}
      </div>
      {!lista.length && <div className="exp-tenue">Este cliente no tiene presupuestos creados.</div>}
      {lista.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--t10)' }}>
                {['Fecha', 'Trámite', 'Total', 'Creado por', 'Estado', ''].map((t) => <th key={t} style={{ padding: '6px 8px' }}>{t}</th>)}
              </tr>
            </thead>
            <tbody>
              {visibles.map((p) => (
                <tr key={p._id} style={{ borderTop: '1px solid var(--t43)' }}>
                  <td style={{ padding: '6px 8px' }}>{new Date(p.createdAt || p.fecha).toLocaleDateString('es-MX')}</td>
                  <td style={{ padding: '6px 8px' }}>{p.tipoTramite || '—'}</td>
                  <td style={{ padding: '6px 8px', fontWeight: 600 }}>{pesos(p.totalPresupuesto)}</td>
                  <td style={{ padding: '6px 8px' }}>{p.responsable || '—'}</td>
                  <td style={{ padding: '6px 8px' }}>{p.usadoEnEscritura ? 'Usado en escritura' : 'Sin usar'}</td>
                  <td style={{ padding: '6px 8px' }}>
                    <Boton tipo="borde" onClick={() => window.open(`${API}/presupuestos/${p._id}/pdf`, '_blank')}>
                      Ver PDF
                    </Boton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pie && <Paginacion nombre="presupuestos" {...pie} />}
    </div>
  );
}

// Documentos pendientes de todas las personas del expediente, con nombre y papel.
function documentosFaltantes(exp) {
  const todos = [
    ...exp.personas.flatMap((p) => [
      { ...p, papel: p.rol || 'Cliente' },
      ...(p.beneficiarios || []).map((b) => ({ ...b, papel: 'Beneficiario Controlador' })),
    ]),
    ...(exp.beneficiarios || []).map((b) => ({ ...b, papel: 'Beneficiario designado' })),
  ];
  return todos
    .map((p) => ({ id: p.id, nombre: p.nombre, papel: p.papel, faltan: (p.documentos || []).filter((d) => !d.ok && !d.opcional).map((d) => d.etiqueta) }))
    .filter((p) => p.faltan.length);
}

export default function ResumenExpediente({ exp, puedeEditar, onCompletar, onSubir, onHistorial, onRegistrar }) {
  return (
    <div className="exp-resumen">
      {exp.cliente?.sinRequisitos && (
        <div className="exp-card">
          <span className="exp-tenue">Contrato privado: no necesita datos generales ni documentos, solo su recibo.</span>
        </div>
      )}

      {!exp.personas.length && !exp.cliente?.sinRequisitos && (
        <div className="exp-card exp-sin-datos">
          <span className="exp-tenue">Este cliente todavía no tiene datos generales registrados.</span>
          {puedeEditar && onRegistrar && <Boton tipo="primario" grande onClick={onRegistrar}>Registrar sus datos generales</Boton>}
        </div>
      )}

      {exp.reglaTramite && (
        <div className="exp-card">
          <div className="exp-bloque-titulo"><span>{exp.reglaTramite.titulo}</span></div>
          {(exp.reglaTramite.documentos || []).filter((d) => !d.ok && !d.opcional).map((d) => (
            <div key={d.etiqueta} className="exp-item falta"><ErrorOutlineIcon fontSize="small" /><span>Falta del trámite: {d.etiqueta}</span></div>
          ))}
          <div className="exp-tenue">{exp.reglaTramite.nota}</div>
        </div>
      )}

      {documentosFaltantes(exp).length > 0 && (
        <div className="exp-card">
          <div className="exp-bloque-titulo"><span>Documentos que faltan</span></div>
          {documentosFaltantes(exp).map((p) => (
            <div key={p.id} style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 14 }}><b>{p.nombre}</b> <span className="exp-tenue">· {p.papel}</span></div>
              {p.faltan.map((f) => (
                <div key={f} className="exp-item falta"><ErrorOutlineIcon fontSize="small" /><span>{f}</span></div>
              ))}
            </div>
          ))}
          {puedeEditar && <Boton tipo="primario" onClick={onSubir}>Subir documento</Boton>}
        </div>
      )}

      {exp.personas.map((p) => (
        <Persona
          key={p.id} p={p} puedeEditar={puedeEditar} onSubir={onSubir}
          onCompletar={() => onCompletar(p.id)}
          onHistorial={() => onHistorial({ _id: p.id, nombre_completo: p.nombre })}
        />
      ))}

      {exp.beneficiarios?.length > 0 && (
        <div className="exp-card">
          <div className="exp-bloque-titulo"><span>Beneficiarios designados</span></div>
          {exp.beneficiarios.map((b) => (
            <div key={b.id} style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 14 }}><b>{b.nombre}</b> <span className="exp-tenue">· {b.presentado ? 'Se presentó' : 'Pendiente de presentarse'}</span></div>
              <div className="exp-chips"><Documentos lista={b.documentos} /></div>
            </div>
          ))}
          <Boton onClick={onSubir} sx={{ mt: 1 }}>Subir documento</Boton>
        </div>
      )}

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

      <Tramites lista={exp.tramites} />

      <Presupuestos lista={exp.presupuestos || []} />
    </div>
  );
}
