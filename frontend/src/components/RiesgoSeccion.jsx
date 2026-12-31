// frontend/src/components/RiesgoSeccion.jsx
// Grado de riesgo y debida diligencia reforzada (arts. 23 Ter 3 y 4). Uso
// interno: solo abogados, asistentes y administrador; cerrado por defecto para
// que no quede a la vista del cliente. Nada es obligatorio para guardar.
import React, { useState } from 'react';
import { Collapse } from '@mui/material';
import { useAuth } from '../auth/AuthContext';
import CalendarioForm from './ui/CalendarioForm';
import SelectorForm from './ui/SelectorForm';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';

const LISTAS = {
  PEP: 'Personas Políticamente Expuestas (Consulta PEP 2.0, UIF)',
  SAT69B: 'Artículo 69-B (SAT)',
  OFAC: 'OFAC',
  ONU: 'Naciones Unidas',
  BLOQUEADOS: 'Personas Bloqueadas (UIF)',
  OTRA: 'Otra',
};

export const RIESGO_VACIO = {
  actividad_detalle: '', origen_recursos: '', destino_recursos: '', sin_familiares: false,
  familiares: [], vinculos: [], accionistas: [], se_fecha: '', se_resultado: '',
};

export const puedeVerRiesgo = (user) => ['ADMIN', 'ABOGADO', 'ASISTENTE'].includes(String(user?.role || '').toUpperCase());

function Texto({ label, value, onChange, type = 'text' }) {
  return (
    <div className="form-group">
      <label>{label}</label>
      <input type={type} value={value || ''} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

// Lista de renglones con las mismas columnas.
function Renglones({ titulo, boton, columnas, lista = [], onChange }) {
  const cambiar = (i, campo, v) => onChange(lista.map((x, j) => (j === i ? { ...x, [campo]: v } : x)));
  return (
    <>
      <p style={{ margin: '8px 0 4px', fontWeight: 600 }}>{titulo}</p>
      {lista.map((x, i) => (
        <div className="form-row" key={i}>
          {columnas.map(([campo, etiqueta, tipo]) => (
            <Texto key={campo} label={etiqueta} type={tipo} value={x[campo]} onChange={(v) => cambiar(i, campo, v)} />
          ))}
          <button type="button" className="btn-remove-persona" onClick={() => onChange(lista.filter((_, j) => j !== i))}>Quitar</button>
        </div>
      ))}
      <button type="button" className="btn-add-persona" onClick={() => onChange([...lista, {}])}>{boton}</button>
    </>
  );
}

const NIVELES = { 1: '1 - Bajo', 2: '2 - Medio', 3: '3 - Alto' };
const COLORES = { BAJO: '#15803d', MEDIO: '#b45309', ALTO: '#b91c1c' };
const TONOS = { 1: ['#dcfce7', '#15803d'], 2: ['#fef3c7', '#b45309'], 3: ['#fee2e2', '#b91c1c'] };
const TRAMOS = [['#4d9a5b', 33], ['#e0a32e', 34], ['#cf5c5c', 33]];

// Resultado del modelo de la notaría: suma ponderada de sus factores.
function GradoAutomatico({ calculo: c, vigente }) {
  if (!c) return <p className="help-text">El grado se calcula solo al guardar el expediente.</p>;
  const posicion = Math.min(100, Math.max(0, ((c.puntaje - 1) / 2) * 100));
  return (
    <div style={{ border: '1px solid var(--t16)', borderRadius: 10, padding: 14, marginBottom: 12, background: 'var(--t3)' }}>
      <strong style={{ fontSize: 15 }}>Evaluación de riesgo del compareciente</strong>
      {(c.factores || []).map((f) => (
        <div key={f.nombre} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--t15)' }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>{f.nombre}</div>
            <div style={{ fontSize: 12, color: 'var(--t10)' }}>{f.peso != null ? `Ponderación: ${f.peso}% · ` : ''}{f.detalle}</div>
          </div>
          <span style={{ background: TONOS[f.valor]?.[0], color: TONOS[f.valor]?.[1], borderRadius: 8, padding: '4px 10px', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>{NIVELES[f.valor] || f.valor}</span>
        </div>
      ))}
      {!!c.minimos?.length && <div style={{ fontSize: 13, color: '#b91c1c', marginTop: 8 }}><strong>Alerta crítica:</strong> {c.minimos.join('; ')}.</div>}
      {!!c.faltan?.length && <div style={{ fontSize: 13, color: '#b45309', marginTop: 8 }}><strong>Información indispensable sin capturar:</strong> {c.faltan.join(', ')}.</div>}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 12 }}>
        <div>
          <div style={{ fontSize: 12, color: 'var(--t10)' }}>Riesgo calculado</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: COLORES[vigente] || 'var(--t54)' }}>{vigente || 'SIN DETERMINAR'}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 12, color: 'var(--t10)' }}>Puntuación ponderada</div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{c.puntaje != null ? `${c.puntaje.toFixed(2)} / 3` : '—'}</div>
        </div>
      </div>
      {c.puntaje != null && (
        <div style={{ position: 'relative', marginTop: 10 }}>
          <div style={{ display: 'flex', gap: 3 }}>
            {TRAMOS.map(([color, ancho]) => <div key={color} style={{ width: `${ancho}%`, height: 12, borderRadius: 4, background: color }} />)}
          </div>
          <div style={{ position: 'absolute', top: -5, left: `${posicion}%`, transform: 'translateX(-50%)', width: 4, height: 22, borderRadius: 2, background: 'var(--t55)' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--t10)', marginTop: 6 }}>
            <span>1.00 Bajo</span><span>2.00 Medio</span><span>3.00 Alto</span>
          </div>
        </div>
      )}
      <p style={{ fontSize: 12, color: 'var(--t10)', margin: '8px 0 0' }}>Suma ponderada de los factores. Los que aún no aplican (por ejemplo, sin operación) no cuentan.</p>
    </div>
  );
}

export default function RiesgoSeccion({ persona: p, onChange, siempreAbierto = false }) {
  const { user } = useAuth();
  const [desplegado, setAbierto] = useState(false);
  const abierto = siempreAbierto || desplegado;
  if (!puedeVerRiesgo(user)) return null;

  const a = { ...RIESGO_VACIO, ...(p.riesgo_alto || {}) };
  const alto = (cambios) => onChange({ riesgo_alto: { ...a, ...cambios } });
  const moral = p.tipo_persona === 'MORAL' || p.tipo_persona === 'FIDEICOMISO';
  const consultas = p.consultas_listas || [];
  const cambiarConsulta = (i, campo, v) => onChange({ consultas_listas: consultas.map((x, j) => (j === i ? { ...x, [campo]: v } : x)) });

  return (
    <div className="pf-beneficiario">
      {!siempreAbierto && (
        <button type="button" className="pf-btn" onClick={() => setAbierto((v) => !v)}>
          {abierto ? <ExpandLessIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} /> : <ExpandMoreIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />}Uso interno de la notaría: grado de riesgo
        </button>
      )}
      <Collapse in={!!abierto} unmountOnExit>
        <div>
          <GradoAutomatico calculo={p.riesgo_calculado} vigente={p.grado_efectivo} />
          <div className="form-row">
            <SelectorForm
              label="Ajuste manual (solo si no está de acuerdo)" value={p.grado_riesgo} limpiable={false} texto={{ BAJO: 'Bajo', MEDIO: 'Medio', ALTO: 'Alto' }[p.grado_riesgo] || 'Automático'}
              onChange={(v) => onChange({ grado_riesgo: v })}
              opciones={[{ valor: '', texto: 'Automático' }, { valor: 'BAJO', texto: 'Bajo' }, { valor: 'MEDIO', texto: 'Medio' }, { valor: 'ALTO', texto: 'Alto' }]}
            />
            <Texto label="Justificación (obligatoria para bajar el grado calculado)" value={p.justificacion_riesgo} onChange={(v) => onChange({ justificacion_riesgo: v })} />
          </div>

          <label className="pf-casilla">
            <input type="checkbox" checked={!!p.pep_extranjera} onChange={(e) => onChange({ pep_extranjera: e.target.checked })} />
            <span>Es Persona Políticamente Expuesta extranjera</span>
          </label>
          <label className="pf-casilla">
            <input type="checkbox" checked={!!p.pep_mexicana} onChange={(e) => onChange({ pep_mexicana: e.target.checked })} />
            <span>Es Persona Políticamente Expuesta mexicana</span>
          </label>
          {p.pep_mexicana && (
            <div className="form-row">
              <Texto label="Cargo y dependencia" value={p.pep_cargo} onChange={(v) => onChange({ pep_cargo: v })} />
              <Texto label="Ingresos mensuales aproximados por su función (pesos)" value={p.pep_ingresos} onChange={(v) => onChange({ pep_ingresos: v })} />
            </div>
          )}
          {p.pais_domicilio && !/^m[eé]xico$/i.test(p.pais_domicilio) && (
            <div className="form-row">
              <Texto label="¿Por qué realiza el acto en México?" value={p.motivo_operar_mexico} onChange={(v) => onChange({ motivo_operar_mexico: v })} />
            </div>
          )}

          <p style={{ margin: '8px 0 4px', fontWeight: 600 }}>Consultas realizadas en listas</p>
          {consultas.map((x, i) => (
            <div className="form-row" key={i}>
              <SelectorForm
                label="Lista" value={x.lista} limpiable onChange={(v) => cambiarConsulta(i, 'lista', v)}
                opciones={Object.entries(LISTAS).map(([v, t]) => ({ valor: v, texto: t }))}
              />
              <CalendarioForm label="Fecha" value={x.fecha} onChange={(v) => cambiarConsulta(i, 'fecha', v)} />
              <SelectorForm
                label="Resultado" value={x.resultado} onChange={(v) => cambiarConsulta(i, 'resultado', v)}
                opciones={[{ valor: 'SIN_COINCIDENCIA', texto: 'Sin coincidencia' }, { valor: 'COINCIDENCIA', texto: 'Con coincidencia' }]}
              />
              <Texto label="Notas" value={x.notas} onChange={(v) => cambiarConsulta(i, 'notas', v)} />
              <button type="button" className="btn-remove-persona" onClick={() => onChange({ consultas_listas: consultas.filter((_, j) => j !== i) })}>Quitar</button>
            </div>
          ))}
          <button type="button" className="btn-add-persona" onClick={() => onChange({ consultas_listas: [...consultas, { lista: '', fecha: '', resultado: '', notas: '' }] })}>+ Registrar consulta</button>

          {(p.grado_riesgo === 'ALTO' || p.grado_efectivo === 'ALTO') && (
            <>
              <h4 className="pf-titulo">Información adicional de riesgo alto</h4>
              <div className="form-row">
                <Texto label="Detalle de la actividad preponderante" value={a.actividad_detalle} onChange={(v) => alto({ actividad_detalle: v })} />
              </div>
              <div className="form-row">
                <Texto label="Origen de los recursos" value={a.origen_recursos} onChange={(v) => alto({ origen_recursos: v })} />
                <Texto label="Destino de los recursos" value={a.destino_recursos} onChange={(v) => alto({ destino_recursos: v })} />
              </div>
              {moral ? (
                <>
                  <Renglones
                    titulo="Principales accionistas o socios" boton="+ Agregar accionista" lista={a.accionistas}
                    columnas={[['nombre', 'Nombre'], ['rfc', 'RFC'], ['porcentaje', 'Porcentaje', 'number']]}
                    onChange={(v) => alto({ accionistas: v })}
                  />
                  <div className="form-row">
                    <CalendarioForm label="Fecha de verificación en la Secretaría de Economía" value={a.se_fecha} onChange={(v) => alto({ se_fecha: v })} />
                    <Texto label="Resultado de la verificación (folio, observaciones)" value={a.se_resultado} onChange={(v) => alto({ se_resultado: v })} />
                  </div>
                </>
              ) : (
                <>
                  <Renglones
                    titulo="Cónyuge y dependientes económicos" boton="+ Agregar familiar" lista={a.familiares}
                    columnas={[['nombre', 'Nombre completo'], ['parentesco', 'Parentesco'], ['fecha_nacimiento', 'Fecha de nacimiento', 'date'], ['rfc', 'RFC o CURP']]}
                    onChange={(v) => alto({ familiares: v })}
                  />
                  <label className="pf-casilla">
                    <input type="checkbox" checked={!!a.sin_familiares} onChange={(e) => alto({ sin_familiares: e.target.checked })} />
                    <span>Declara no tener cónyuge ni dependientes económicos</span>
                  </label>
                  <Renglones
                    titulo="Sociedades o asociaciones con vínculos patrimoniales (si las hay)" boton="+ Agregar sociedad" lista={a.vinculos}
                    columnas={[['nombre', 'Nombre'], ['rfc', 'RFC'], ['relacion', 'Relación']]}
                    onChange={(v) => alto({ vinculos: v })}
                  />
                </>
              )}
              {(p.pep_mexicana || p.pep_extranjera) && (
                <>
                  <h4 className="pf-titulo">Constancia de aprobación (persona políticamente expuesta)</h4>
                  <div className="form-row">
                    <Texto label="Motivos para realizar el acto" value={a.aprobacion_motivos} onChange={(v) => alto({ aprobacion_motivos: v })} />
                  </div>
                  <div className="form-row">
                    <Texto label="Aprobó (notario)" value={a.aprobacion_nombre} onChange={(v) => alto({ aprobacion_nombre: v })} />
                    <CalendarioForm label="Fecha de aprobación" value={a.aprobacion_fecha} onChange={(v) => alto({ aprobacion_fecha: v })} />
                  </div>
                </>
              )}
              <p className="help-text">El cuestionario para firma se descarga desde "Consultar datos generales"; súbalo en "Expedientes de clientes".</p>
            </>
          )}
        </div>
      </Collapse>
    </div>
  );
}
