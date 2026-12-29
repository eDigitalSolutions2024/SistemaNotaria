// Respuestas frecuentes para elegir en lugar de escribir. Salen de lo más
// capturado en producción, sin las variantes ni los errores de dedo.
const lista = (...textos) => textos.map((t) => ({ valor: t, texto: t }));

export const TRAMITES = lista(
  'ACTA CONSTITUTIVA', 'ACTA DE ASAMBLEA', 'ADJUDICACIÓN', 'APEO Y DESLINDE', 'ASESORÍA', 'AVALÚO',
  'CANCELACIÓN DE HIPOTECA', 'CANCELACIÓN DE RESERVA DE DOMINIO', 'CAPITULACIONES O CAMBIO DE RÉGIMEN',
  'CARTA CONSENTIMIENTO', 'CARTA DE AUTORIZACIÓN', 'CARTA DE GUARDA Y CUSTODIA', 'CARTA DE MANUTENCIÓN',
  'CARTA DE POSESIÓN', 'CESIÓN DE DERECHOS', 'CESIÓN DE DERECHOS DE POSESIÓN', 'CESIÓN DE DERECHOS HEREDITARIOS',
  'COMPRAVENTA', 'CONCUBINATO', 'CONTRATO PRIVADO', 'DECLARACIÓN DE HEREDEROS', 'DIVORCIO', 'DONACIÓN', 'ESCRITURA',
  'ESCRITURA COMPLEMENTARIA', 'ESCRITURA DE ADJUDICACIÓN', 'FE DE HECHOS', 'FIRMA DE ESCRITURA', 'FIRMA DE PODER',
  'FIRMA DE RATIFICACIÓN', 'HIPOTECA', 'INICIO DE JUICIO', 'INICIO DE SUCESIÓN', 'INICIO DE SUCESIÓN Y PODER',
  'JUICIO SUCESORIO', 'JURISDICCIÓN VOLUNTARIA', 'MANIFESTACIÓN', 'PODER', 'PODER DE DOMINIO',
  'PODER DE DOMINIO IRREVOCABLE', 'PODER DE DOMINIO REVOCABLE', 'PODER EN ESCRITURA', 'PODER ESPECIAL',
  'PODER GENERAL', 'PODER IRREVOCABLE', 'PODER PARA CERESO', 'PODER PARA JUICIO SUCESORIO O REPUDIO',
  'PODER PLEITOS Y COBRANZAS', 'PODER PLEITOS, COBRANZAS Y ADMINISTRACIÓN', 'PODER REVOCABLE', 'PROTOCOLIZACIÓN',
  'PROTOCOLIZACIÓN DE ASAMBLEA', 'PROTOCOLIZACIÓN DE DIVORCIO', 'RATIFICACIÓN', 'RATIFICACIÓN DE DOCUMENTO',
  'RATIFICACIÓN DE GENERALES', 'RATIFICACIÓN VEHICULAR', 'REPUDIO', 'REVOCACIÓN DE PODER', 'SEGUIMIENTO DE TRÁMITE',
  'SOCIEDAD', 'SUBDIVISIÓN', 'SUCESIÓN', 'TESTAMENTO',
);

export const RAZONES_SIN_TRAMITE = lista(
  'SOLO ASESORÍA', 'SOLO PIDIÓ INFORMACIÓN', 'SOLO PIDIÓ PRESUPUESTO', 'LE FALTAN DOCUMENTOS', 'NO LE CONVINO EL COSTO',
  'LO VA A PENSAR', 'SE FUE A OTRO LADO', 'NO SE PUDO HACER EL TRÁMITE', 'ERROR AL REGISTRAR', 'REGISTRO DUPLICADO',
);

export const OCUPACIONES = lista(
  'AMA DE CASA', 'EMPLEADO(A)', 'COMERCIANTE', 'ESTUDIANTE', 'OPERADOR(A) DE PRODUCCIÓN', 'CHOFER O TRANSPORTISTA',
  'PENSIONADO(A) O JUBILADO(A)', 'DESEMPLEADO(A)', 'EMPRESARIO(A)', 'NEGOCIO PROPIO', 'ADMINISTRATIVO(A)', 'VENDEDOR(A)',
  'INGENIERO(A)', 'ABOGADO(A)', 'CONTADOR(A)', 'DOCENTE', 'MÉDICO(A)', 'ENFERMERO(A)', 'TÉCNICO(A)', 'SERVIDOR(A) PÚBLICO(A)',
  'GUARDIA DE SEGURIDAD', 'MECÁNICO(A)', 'CONSTRUCCIÓN', 'CARPINTERO(A)', 'SOLDADOR(A)', 'AGRICULTOR(A)', 'JORNALERO(A)',
  'EMPLEADO(A) DOMÉSTICO(A)', 'ESTILISTA O COSMETÓLOGO(A)', 'CONDUCTOR(A) DE PLATAFORMA', 'MINISTRO DE CULTO RELIGIOSO',
  // las que la metodología considera de riesgo
  'BIENES RAÍCES O INMOBILIARIA', 'COMPRA Y VENTA DE VEHICULOS', 'JOYERÍA O METALES PRECIOSOS', 'PRESTAMISTA O CASA DE EMPEÑO', 'CASA DE CAMBIO',
);

const normal = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
// cómo se llama en la lista lo que se eligió en datos generales
const DE_GENERALES = {
  'COMPRAVENTA DE INMUEBLE': 'COMPRAVENTA', 'DONACION DE INMUEBLE': 'DONACIÓN', 'CONSTITUCION DE PERSONA MORAL': 'SOCIEDAD',
  'RATIFICACION DE FIRMAS': 'RATIFICACIÓN DE DOCUMENTO',
};

/** El trámite de la lista que corresponde a lo que ya se sabe del cliente; '' si no es claro. */
export function tramiteSugerido({ tipoActo, servicio } = {}) {
  const t = normal(tipoActo);
  const hallado = DE_GENERALES[t] || TRAMITES.find((o) => normal(o.valor) === t)?.valor;
  return hallado || (normal(servicio) === 'ASESORIA' ? 'ASESORÍA' : '');
}

/** Para lo escrito a mano: palabras, no números sueltos ni teclas al azar. */
export function esTextoCoherente(v) {
  const t = String(v || '').trim();
  return t.length >= 4 && /^[\p{L} .,()/-]+$/u.test(t) && /[aeiouáéíóú]/i.test(t) && !/(\p{L})\1\1/iu.test(t);
}

/** Papeles que se piden según el tipo de acto elegido; [] si el trámite no los usa. */
export function rolesDeTramite(tipoActo) {
  const t = String(tipoActo || '').toUpperCase();
  if (t.includes('PODER')) {
    return [
      { value: 'Apoderado', label: 'Apoderado', sub: '(quien recibe)' },
      { value: 'Poderdante', label: 'Poderdante', sub: '(quien otorga)' },
    ];
  }
  if (t.includes('RATIF') || t.includes('TESTAMENTO')) {
    return [
      { value: 'Compareciente', label: 'Compareciente', sub: '(quien ratifica)' },
      { value: 'Testigo', label: 'Testigo', sub: '(testigo)' },
    ];
  }
  return [];
}
