// Pestaña "Documentos": lo básico, la cola de subida y el historial de escaneos.
import React, { useState } from 'react';
import { IconButton, LinearProgress } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import Boton from '../ui/Boton';
import Buscador from '../ui/Buscador';
import CampoTexto from '../ui/CampoTexto';
import Paginacion from '../ui/Paginacion';
import Selector from '../ui/Selector';
import Tarjeta from '../ui/Tarjeta';
import coincide from '../ui/coincide';
import CheckIcon from '@mui/icons-material/Check';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';

// Documentos que normalmente integran el expediente (el resto de categorías es opcional).
const BASICAS = ['Identificación', 'CURP', 'Acta de nacimiento', 'Const. Sit. Fiscal', 'Predial'];
const fmtSize = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtDT = (v) => {
  const d = v ? new Date(v) : null;
  return !d || Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
};
const claveTramite = (t) => `${t.tipo}:${t.control}`;

export default function Documentos({ exp, cola, onCambiar, onQuitar, nota, onNota, onSubir, progreso, abiertos, onAbrirLote, filtro, onFiltro, etiquetaTramite, esAdmin, onVer, onAnular, onElegir }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const subiendo = progreso !== null;

  // lotes filtrados por destino y por lo escrito (un lote puede mezclar destinos)
  const visible = (d, l) => (filtro === 'TODOS' ? true : filtro === 'GENERAL' ? d.general : !d.general && `${d.tramiteTipo}:${d.control}` === filtro)
    && (!q || coincide(q, d.nombre, d.categoria, d.persona, d.general ? 'general' : `${d.tramiteTipo} ${d.control}`, l.subidoPor, l.nota, fmtDT(l.fecha)));
  const lotes = exp.lotes.map((l, i) => ({ ...l, numero: exp.lotes.length - i, documentos: l.documentos.filter((d) => visible(d, l)) })).filter((l) => l.documentos.length);
  const paginas = Math.max(1, Math.ceil(lotes.length / limit));
  const actual = Math.min(page, paginas);

  const destinos = [{ valor: 'GENERAL', texto: 'Solo generales del cliente' }, ...exp.tramites.map((t) => ({ valor: claveTramite(t), texto: etiquetaTramite(t) }))];
  const personas = [
    ...(exp.solicitante?.id ? [{ valor: exp.solicitante.id, texto: `Solicitante: ${exp.solicitante.nombre}` }] : []),
    ...(exp.beneficiarios || []).map((b) => ({ valor: b.id, texto: `Beneficiario: ${b.nombre}` })),
    ...exp.personas.flatMap((p) => [{ valor: p.id, texto: p.nombre }, ...(p.beneficiarios || []).map((b) => ({ valor: b.id, texto: `↳ Benef. Controlador: ${b.nombre}` }))]),
  ];

  return (
    <div className="ui-pila">
      {exp.cliente?.sinRequisitos ? (
        <Tarjeta titulo="Documentos básicos del trámite">
          <span className="ui-conteo">Contrato privado: no necesita documentos, solo su recibo.</span>
        </Tarjeta>
      ) : (
      <Tarjeta titulo={`Documentos básicos del trámite${exp.reglaTramite ? ` · ${exp.reglaTramite.titulo}` : ''}`}>
        {!exp.reglaTramite && (
          <div className="ui-fila">
            {BASICAS.map((c) => {
              const n = exp.cobertura[c] || 0;
              return <span key={c} className={`ui-estado${n ? ' si' : ''}`}>{n ? <CheckIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} /> : <CloseIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />}{c}{n > 1 ? ` (${n})` : ''}</span>;
            })}
          </div>
        )}
        {/* con regla del trámite: lo que le toca a cada persona y lo del asunto */}
        {exp.reglaTramite && [
          ...exp.personas.map((p) => ({ id: p.id, nombre: p.rol ? `${p.nombre} · ${p.rol}` : p.nombre, documentos: (p.documentos || []).filter((d) => !d.opcional || d.delTipo) })),
          { id: 'solicitante', nombre: 'Quien hace el trámite', documentos: exp.reglaTramite.porPersona || [] },
          { id: 'tramite', nombre: 'Del trámite', documentos: exp.reglaTramite.documentos || [] },
        ].filter((g) => g.documentos.length).map((g) => (
          <div key={g.id} className="ui-fila">
            <span className="ui-conteo" style={{ minWidth: 220 }}>{g.nombre}</span>
            {/* primero lo obligatorio; lo opcional va aparte, punteado, y no cuenta como faltante */}
            {[...g.documentos].sort((x, y) => Number(!!x.opcional) - Number(!!y.opcional)).map((d) => (
              <span
                key={d.etiqueta} className={`ui-estado${d.ok ? ' si' : ''}`}
                style={d.opcional && !d.ok ? { background: 'transparent', border: '1px dashed var(--t7)', fontWeight: 400 } : undefined}
              >
                {d.ok ? <CheckIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} /> : d.opcional ? <RadioButtonUncheckedIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} /> : <CloseIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />}{d.etiqueta}{d.opcional ? ' (opcional)' : ''}
              </span>
            ))}
          </div>
        ))}
        {exp.personas.length > 0 && <span className="ui-conteo">Al subir un documento, elija la «Persona» para que cuente en su expediente.</span>}
      </Tarjeta>
      )}

      {cola.length > 0 && (
        <Tarjeta titulo={`Por subir (${cola.length})`}>
          {cola.map((c, i) => (
            <div key={`${c.file.name}-${i}`} className="ui-fila" style={{ alignItems: 'flex-end' }}>
              <span className="exp-archivo" title={c.file.name}>{c.file.name} <small>· {fmtSize(c.file.size)}</small></span>
              <Selector label="Tipo" value={c.categoria} onChange={(v) => onCambiar(i, { categoria: v })} sx={{ width: 190 }} opciones={exp.categorias.map((k) => ({ valor: k, texto: k }))} />
              <Selector label="Persona" textoVacio="— Sin persona —" value={c.persona} onChange={(v) => onCambiar(i, { persona: v })} sx={{ width: 220 }} opciones={personas} />
              <Selector label="Aplica a" textoVacio="General del cliente" value={c.tramite} onChange={(v) => onCambiar(i, { tramite: v })} sx={{ width: 230 }} opciones={exp.tramites.map((t) => ({ valor: claveTramite(t), texto: etiquetaTramite(t) }))} />
              <IconButton size="small" aria-label="Quitar" disabled={subiendo} onClick={() => onQuitar(i)}><CloseIcon fontSize="small" /></IconButton>
            </div>
          ))}
          <div className="ui-fila" style={{ alignItems: 'flex-end' }}>
            <CampoTexto label="Nota del escaneo (opcional)" value={nota} onChange={onNota} disabled={subiendo} inputProps={{ maxLength: 300, 'aria-label': 'Nota del escaneo' }} sx={{ flex: 1, minWidth: 220 }} />
            <Boton tipo="primario" grande disabled={subiendo} onClick={onSubir}>{subiendo ? `Subiendo ${progreso}%` : `Subir ${cola.length}`}</Boton>
          </div>
          {subiendo && <LinearProgress variant="determinate" value={progreso} />}
        </Tarjeta>
      )}

      <Tarjeta titulo="Historial de escaneos">
        <div className="ui-fila" style={{ alignItems: 'flex-end' }}>
          <Buscador label="Buscar" placeholder="Ej. INE, predial, Juan, escritura 48…" value={q} onChange={(v) => { setQ(v); setPage(1); }} sx={{ flex: 1, minWidth: 220 }} />
          <Selector label="Ver" textoVacio="Todo el expediente" value={filtro === 'TODOS' ? '' : filtro} onChange={(v) => { onFiltro(v || 'TODOS'); setPage(1); }} sx={{ width: 280 }} opciones={destinos} />
          <Boton tipo="primario" grande startIcon={<UploadFileIcon />} onClick={onElegir} disabled={subiendo}>Agregar documentos</Boton>
        </div>
        {!lotes.length && <span className="ui-conteo">{exp.lotes.length ? 'Ningún documento coincide con los filtros.' : 'Aún no hay documentos digitalizados.'}</span>}
        {lotes.slice((actual - 1) * limit, actual * limit).map((l) => {
          const abierto = !!abiertos[l.lote] || !!q;
          return (
            <div key={l.lote} className={`exp-lote${abierto ? ' abierto' : ''}`}>
              <button type="button" aria-expanded={abierto} onClick={() => onAbrirLote(l.lote)}>
                <span><b>Escaneo #{l.numero}</b> · {fmtDT(l.fecha)} · {l.subidoPor || '—'}{l.nota ? ` — ${l.nota}` : ''}</span>
                <span className="ui-conteo">{l.documentos.length} archivo(s)</span>
                <ExpandMoreIcon className="flecha" />
              </button>
              {abierto && l.documentos.map((d) => (
                <div key={d.id} className={`exp-doc-fila${d.anulado ? ' anulado' : ''}`}>
                  <span className="ui-accion">{d.categoria}</span>
                  <span className="ui-estado">{d.general ? 'General' : `${d.tramiteTipo} #${d.control}`}</span>
                  {d.persona && <span className="ui-estado">{d.persona}</span>}
                  <span className="exp-archivo" title={d.nombre}>{d.nombre} <small>· {fmtSize(d.bytes)}</small></span>
                  {d.anulado ? <span className="ui-accion alerta" title={d.anuladoMotivo}>Anulado: {d.anuladoMotivo}</span> : (
                    <>
                      <Boton tipo="suave" onClick={() => onVer(d)}>Ver</Boton>
                      <Boton tipo="borde" onClick={() => onVer(d, true)}>Descargar</Boton>
                      {esAdmin && <Boton tipo="peligro" onClick={() => onAnular(d)}>Anular</Boton>}
                    </>
                  )}
                </div>
              ))}
            </div>
          );
        })}
        {lotes.length > 10 && <Paginacion total={lotes.length} nombre="escaneos" pagina={actual} paginas={paginas} onPagina={setPage} porPagina={limit} onPorPagina={(n) => { setLimit(n); setPage(1); }} />}
      </Tarjeta>
    </div>
  );
}
