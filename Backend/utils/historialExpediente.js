// Backend/utils/historialExpediente.js
// Motivos de actualización, comparación antes/después y revisión anual
// (artículo 21 de las Reglas LFPIORPI).

const MOTIVOS = [
  'Corrección de captura',
  'Completar expediente',
  'Actualización de domicilio',
  'Nueva identificación',
  'Cambio de estado civil',
  'Actualización de contacto',
  'Revisión anual',
  'Otro',
];

const txt = (v) => String(v ?? '').trim();

// Devuelve { motivo, detalle } o { error }.
function leerMotivo(body = {}) {
  const motivo = txt(body.motivo_cambio ?? body.motivo);
  const detalle = txt(body.detalle_cambio ?? body.detalle).slice(0, 500);
  if (!MOTIVOS.includes(motivo)) return { error: 'Seleccione el motivo de la actualización.' };
  if (motivo === 'Otro' && !detalle) return { error: 'Describa el motivo en el campo de detalle.' };
  return { motivo, detalle };
}

const ETIQUETAS = {
  condicion_estancia: 'Condición de estancia', tiene_documento_migratorio: 'Documento de Migración',
  num_identificacion_fiscal: 'Número de identificación fiscal extranjero', fideicomiso_numero: 'Número de fideicomiso',
  tipo_persona: 'Tipo de persona', tipo_acto: 'Tipo de acto u operación', nombre_completo: 'Nombre completo',
  nombres: 'Nombre(s)', primer_apellido: 'Primer apellido', segundo_apellido: 'Segundo apellido',
  denominacion: 'Denominación o razón social', fecha_constitucion: 'Fecha de constitución',
  fecha_nacimiento: 'Fecha de nacimiento', pais_nacimiento: 'País de nacimiento', pais_nacionalidad: 'País de nacionalidad',
  lugar_nacimiento_estado: 'Estado de nacimiento', lugar_nacimiento_ciudad: 'Ciudad de nacimiento',
  ocupacion: 'Actividad u ocupación', estado_civil: 'Estado civil', estado_civil_con_quien: 'Con quién se casó',
  estado_civil_lugar_fecha: 'Lugar y fecha de matrimonio', estado_civil_regimen: 'Régimen matrimonial',
  calle: 'Calle', num_exterior: 'Número exterior', num_interior: 'Número interior', colonia: 'Colonia',
  municipio: 'Municipio', ciudad: 'Ciudad', entidad_federativa: 'Entidad federativa', codigo_postal: 'Código postal',
  pais_domicilio: 'País del domicilio', rol: 'Rol', telefono_principal: 'Teléfono principal',
  telefono_secundario: 'Teléfono secundario', correo_electronico: 'Correo electrónico', curp: 'CURP', rfc: 'RFC',
  identificacion_nombre: 'Identificación', identificacion_autoridad: 'Autoridad emisora', identificacion_numero: 'Número de identificación',
  domicilio_coincide_id: 'Domicilio coincide con identificación', actua_como_apoderado: 'Actúa como apoderado',
  poderes_en_acta: 'Poderes en el acta', conoce_beneficiario_controlador: 'Conoce Beneficiario Controlador',
  representante: 'Representante', domicilio_mexico: 'Domicilio en México', comparecientes: 'Compareciente',
  datosActividad: 'Actividad', beneficiarios_controladores: 'Beneficiario Controlador', beneficiariosControladores: 'Beneficiario Controlador',
  criterio: 'Criterio', porcentaje: 'Porcentaje', porcentajeParticipacion: 'Porcentaje', paisNacionalidad: 'Nacionalidad',
  solicitante: 'Solicitante', identificacionNombre: 'Identificación', identificacionAutoridad: 'Autoridad emisora', identificacionNumero: 'Número de identificación',
  tipo_beneficiario: 'Tipo de beneficiario', presentado: 'Se presentó', datos: 'Expediente',
  monto_mensual_estimado: 'Monto mensual estimado', actos_mensuales_estimados: 'Actos mensuales estimados',
  proposito_relacion: 'Propósito de la relación', pep_mexicana: 'PEP mexicana', pep_cargo: 'Cargo (PEP)', pep_ingresos: 'Ingresos (PEP)', motivo_operar_mexico: 'Motivo de operar en México',
  grado_riesgo: 'Grado de riesgo', justificacion_riesgo: 'Justificación del riesgo', pep_extranjera: 'PEP extranjera', consultas_listas: 'Consulta en listas',
  lista: 'Lista', fecha: 'Fecha', resultado: 'Resultado', notas: 'Notas', riesgo_alto: 'Riesgo alto', actividad_detalle: 'Actividad preponderante',
  origen_recursos: 'Origen de los recursos', destino_recursos: 'Destino de los recursos', familiares: 'Familiar', vinculos: 'Sociedad vinculada',
  accionistas: 'Accionista', parentesco: 'Parentesco', sin_familiares: 'Sin cónyuge ni dependientes', se_fecha: 'Verificación SE', se_resultado: 'Resultado SE',
  aprobacion_motivos: 'Motivos de la aprobación', aprobacion_nombre: 'Aprobó', aprobacion_fecha: 'Fecha de aprobación',
  bc_procedimiento: 'Procedimiento de identificación del Beneficiario', bc_excepcion: 'Excepción de Beneficiario Controlador', bc_clave_pizarra: 'Clave de pizarra', nombreCompleto: 'Nombre completo', apellidoPaterno: 'Apellido paterno',
  apellidoMaterno: 'Apellido materno', nombre: 'Nombre', nacionalidad: 'Nacionalidad',
};

// Metadatos y campos que se componen a partir de otros
const IGNORAR = new Set(['_id', 'id', '__v', 'createdAt', 'updatedAt', 'clienteId', 'domicilio', 'lugar_nacimiento',
  'ultima_actualizacion', 'dado_de_baja', 'baja']);

function formatear(v) {
  if (v === undefined || v === null || v === false) return '';
  if (v === true) return 'Sí';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
  return String(v).trim();
}

function aplanar(obj, prefijo = [], salida = new Map()) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (!prefijo.length && IGNORAR.has(k)) continue;
    if (k === '_id') continue;
    const ruta = [...prefijo, k];
    if (v && typeof v === 'object' && !(v instanceof Date) && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype)) {
      aplanar(v, ruta, salida);
    } else {
      salida.set(ruta.join('.'), formatear(v));
    }
  }
  return salida;
}

const etiquetar = (ruta) => ruta.split('.')
  .map((p) => (/^\d+$/.test(p) ? `#${Number(p) + 1}` : ETIQUETAS[p] || p))
  .join(' · ');

// Cambios entre dos objetos planos (usar toObject() de mongoose).
function diferencias(antes, despues) {
  const a = aplanar(antes);
  const b = aplanar(despues);
  const cambios = [];
  for (const campo of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(campo) || '';
    const y = b.get(campo) || '';
    if (x !== y) cambios.push({ campo, etiqueta: etiquetar(campo), antes: x, despues: y });
  }
  return cambios;
}

const UN_ANIO = 365 * 24 * 60 * 60 * 1000;
// Artículo 21: el expediente se verifica al menos una vez al año. Cuenta
// desde la última actualización o, si no la hay, desde el alta.
function revisionPendiente(p, ahora = Date.now()) {
  const ref = p?.ultima_actualizacion?.fecha || p?.createdAt;
  return !!ref && ahora - new Date(ref).getTime() > UN_ANIO;
}

module.exports = { MOTIVOS, leerMotivo, diferencias, revisionPendiente };
