// frontend/src/components/RiesgoSeccion.jsx
// Grado de riesgo y debida diligencia reforzada (arts. 23 Ter 3 y 4). Uso
// interno: solo abogados, asistentes y administrador; cerrado por defecto para
// que no quede a la vista del cliente. Nada es obligatorio para guardar.
import React, { useState } from 'react';
import { useAuth } from '../auth/AuthContext';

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

export default function RiesgoSeccion({ persona: p, onChange, siempreAbierto = false }) {
  const { user } = useAuth();
  const [desplegado, setAbierto] = useState(false);
  const abierto = siempreAbierto || desplegado;
  if (!puedeVerRiesgo(user)) return null;

  const a = { ...RIESGO_VACIO, ...(p.riesgo_alto || {}) };
  const alto = (cambios) => onChange({ riesgo_alto: { ...a, ...cambios } });
  const moral = p.tipo_persona === 'MORAL';
  const consultas = p.consultas_listas || [];
  const cambiarConsulta = (i, campo, v) => onChange({ consultas_listas: consultas.map((x, j) => (j === i ? { ...x, [campo]: v } : x)) });

  return (
    <div className="pf-beneficiario">
      {!siempreAbierto && (
        <button type="button" className="pf-btn" onClick={() => setAbierto((v) => !v)}>
          {abierto ? '▲' : '▼'} Uso interno de la notaría: grado de riesgo
        </button>
      )}
      {abierto && (
        <>
          <div className="form-row">
            <div className="form-group">
              <label>Ajuste manual del grado{p.grado_efectivo ? ` (vigente: ${p.grado_efectivo.toLowerCase()})` : ""}</label>
              <select value={p.grado_riesgo || ''} onChange={(e) => onChange({ grado_riesgo: e.target.value })}>
                <option value="">Automático</option>
                <option value="BAJO">Bajo</option>
                <option value="MEDIO">Medio</option>
                <option value="ALTO">Alto</option>
              </select>
            </div>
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
              <Texto label="Ingresos aproximados por su función" value={p.pep_ingresos} onChange={(v) => onChange({ pep_ingresos: v })} />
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
              <div className="form-group">
                <label>Lista</label>
                <select value={x.lista || ''} onChange={(e) => cambiarConsulta(i, 'lista', e.target.value)}>
                  <option value="">Selecciona...</option>
                  {Object.entries(LISTAS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              </div>
              <Texto label="Fecha" type="date" value={x.fecha} onChange={(v) => cambiarConsulta(i, 'fecha', v)} />
              <div className="form-group">
                <label>Resultado</label>
                <select value={x.resultado || ''} onChange={(e) => cambiarConsulta(i, 'resultado', e.target.value)}>
                  <option value="">Selecciona...</option>
                  <option value="SIN_COINCIDENCIA">Sin coincidencia</option>
                  <option value="COINCIDENCIA">Con coincidencia</option>
                </select>
              </div>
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
                    <Texto label="Fecha de verificación en la Secretaría de Economía" type="date" value={a.se_fecha} onChange={(v) => alto({ se_fecha: v })} />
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
              <p className="help-text">El cuestionario para firma se descarga desde "Consultar datos generales"; súbalo en "Expedientes de clientes".</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
