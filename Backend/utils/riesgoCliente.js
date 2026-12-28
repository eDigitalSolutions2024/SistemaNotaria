// Backend/utils/riesgoCliente.js
// Grado de riesgo asignado a mano y debida diligencia reforzada (artículos
// 23 Ter 3 y 23 Ter 4 de las Reglas LFPIORPI). Es información interna: solo la
// ven abogados, asistentes y administrador, y no sale en documentos del cliente.
const CAMPOS_RIESGO = ['pep_mexicana', 'pep_cargo', 'pep_ingresos', 'motivo_operar_mexico', 'riesgo_calculado', 'grado_riesgo', 'justificacion_riesgo', 'pep_extranjera', 'consultas_listas', 'riesgo_alto'];

const txt = (v) => String(v ?? '').trim();
const puedeVerRiesgo = (user) => ['ADMIN', 'ABOGADO', 'ASISTENTE'].includes(String(user?.role || user?.rol || '').toUpperCase());

function sinRiesgo(obj) {
  const copia = { ...obj };
  for (const c of [...CAMPOS_RIESGO, 'riesgo_pendientes', 'alerta_riesgo', 'grado_efectivo']) delete copia[c];
  return copia;
}

// Grado vigente: lo capturado a mano en ese momento y, si no, lo calculado.
function gradoDe(p = {}) {
  const c = p.riesgo_calculado || {};
  if (p.grado_riesgo === 'ALTO' || c.obligatorio) return 'ALTO';
  if (p.grado_riesgo && txt(p.justificacion_riesgo)) return p.grado_riesgo;
  return c.efectivo || p.grado_riesgo || '';
}

// Lo que falta (avisa, no bloquea).
function pendientesRiesgo(p = {}) {
  const faltan = [];
  if (txt(p.grado_riesgo) && !txt(p.justificacion_riesgo)) faltan.push('Justificación del grado de riesgo');
  if (gradoDe(p) !== 'ALTO') return faltan;
  if (p.pais_domicilio && !/^m[eé]xico$/i.test(txt(p.pais_domicilio)) && !txt(p.motivo_operar_mexico)) faltan.push('Motivo de operar en México');

  const a = p.riesgo_alto || {};
  if (!txt(a.actividad_detalle)) faltan.push('Detalle de la actividad preponderante');
  if (!txt(a.origen_recursos || p.origen_recursos)) faltan.push('Origen de los recursos');
  if (!txt(a.destino_recursos || p.destino_recursos)) faltan.push('Destino de los recursos');
  if (!(p.consultas_listas || []).length) faltan.push('Consultas en listas');
  if (p.tipo_persona === 'MORAL') {
    if (!(a.accionistas || []).length) faltan.push('Principales accionistas o socios');
    if (!txt(a.se_fecha)) faltan.push('Verificación en la Secretaría de Economía');
  } else if (p.tipo_persona !== 'FIDEICOMISO' && !(a.familiares || []).length && !a.sin_familiares) {
    faltan.push('Cónyuge y dependientes económicos');
  }
  if ((p.pep_mexicana || p.pep_extranjera) && !(txt(a.aprobacion_motivos) && txt(a.aprobacion_nombre) && txt(a.aprobacion_fecha))) {
    faltan.push('Constancia de aprobación (PEP de riesgo alto)');
  }
  return faltan;
}

function documentosRiesgo(p = {}) {
  if (gradoDe(p) !== 'ALTO') return [];
  const lista = [
    { etiqueta: 'Cuestionario de origen y destino firmado', categorias: ['Cuestionario de identificación'] },
    { etiqueta: 'Comprobante de consulta en listas', categorias: ['Consulta en listas'] },
  ];
  if (p.tipo_persona === 'MORAL') lista.push({ etiqueta: 'Verificación en la Secretaría de Economía', categorias: ['Verificación Secretaría de Economía'] });
  if (p.pep_extranjera) lista.push({ etiqueta: 'Documentos de familiares y sociedades vinculadas', categorias: ['Documentos de familiares o vinculados'] });
  return lista;
}

module.exports = { gradoDe, CAMPOS_RIESGO, puedeVerRiesgo, sinRiesgo, pendientesRiesgo, documentosRiesgo };
