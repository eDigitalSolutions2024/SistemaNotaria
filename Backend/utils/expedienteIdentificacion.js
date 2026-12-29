// Backend/utils/expedienteIdentificacion.js
// Requisitos del expediente único de identificación según las Reglas de
// Carácter General de la LFPIORPI (Acuerdo 115/2026): Anexo 3 (persona física
// mexicana o extranjera residente), 4 (persona moral mexicana), 5 (extranjero
// visitante), 6 (persona moral extranjera) y 8 (fideicomiso).
//
// Es el ÚNICO lugar donde se define qué campos y documentos son obligatorios.

const { documentosRiesgo } = require('./riesgoCliente');
const txt = (v) => String(v ?? '').trim();
const sinAcentos = (v) => txt(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const esMexico = (pais) => ['', 'MEXICO', 'MX', 'MEXICANA'].includes(sinAcentos(pais));
const esFideicomiso = (p) => p?.tipo_persona === 'FIDEICOMISO';
// El fideicomiso se trata como persona moral donde el anexo no hace diferencia
const esMoral = (p) => p?.tipo_persona === 'MORAL' || esFideicomiso(p);
const esExtranjero = (p) => !esMexico(p?.pais_nacionalidad);
const esVisitante = (p) => !esMoral(p) && esExtranjero(p) && p?.condicion_estancia === 'VISITANTE';
const esMoralExtranjera = (p) => p?.tipo_persona === 'MORAL' && esExtranjero(p);

let isoPorNombre = null;
function codigoPais(nombre) {
  if (!isoPorNombre) {
    const dn = new Intl.DisplayNames(['es-MX'], { type: 'region' });
    const version = require('../pld/catalogos/data/pais_iso.json').versiones[0];
    const lista = Object.values(version).find(Array.isArray);
    isoPorNombre = new Map(lista.map((x) => {
      const c = typeof x === 'string' ? x : x.clave || x.codigo || x.code;
      return [sinAcentos(dn.of(c)), c];
    }));
  }
  return isoPorNombre.get(sinAcentos(nombre));
}
const nacionalidadPLD = (pais) => (esMexico(pais) ? 'MEXICANA' : codigoPais(pais) || txt(pais));

const RE_RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
const RE_CURP = /^[A-Z]{4}\d{6}[HMX][A-Z]{5}[A-Z0-9]\d$/;

const DOMICILIO = [
  ['calle', 'Calle'],
  ['num_exterior', 'Número exterior'],
  ['colonia', 'Colonia'],
  ['municipio', 'Municipio o demarcación'],
  ['ciudad', 'Ciudad o población'],
  ['entidad_federativa', 'Entidad federativa'],
  ['codigo_postal', 'Código postal'],
  ['pais_domicilio', 'País del domicilio'],
];

const IDENTIFICACION = [
  ['identificacion_nombre', 'Nombre de la identificación'],
  ['identificacion_autoridad', 'Autoridad que emite la identificación'],
  ['identificacion_numero', 'Número de identificación'],
];

// Domicilio fuera de México: municipio y entidad son "en su caso" (Anexos 5 y 6)
const domicilioDe = (p) => (esMexico(p.pais_domicilio)
  ? DOMICILIO
  : DOMICILIO.filter(([c]) => !['municipio', 'entidad_federativa'].includes(c)));

// Lo que completa el abogado en el expediente; recepción no lo captura.
const CAMPOS_COMPLEMENTO = [
  'monto_mensual_estimado', 'actos_mensuales_estimados', 'origen_recursos', 'destino_recursos', 'proposito_relacion',
  'representante', 'poderes_en_acta',
  'identificacion_nombre', 'identificacion_autoridad', 'identificacion_numero', 'domicilio_coincide_id',
  'actua_como_apoderado', 'conoce_beneficiario_controlador',
  'beneficiarios_controladores', 'bc_procedimiento', 'bc_excepcion', 'bc_clave_pizarra',
  'pep_mexicana', 'pep_cargo', 'pep_ingresos', 'motivo_operar_mexico', 'grado_riesgo', 'justificacion_riesgo',
  'pep_extranjera', 'consultas_listas', 'riesgo_alto', 'tiene_documento_migratorio',
];

// Devuelve las etiquetas de los datos que faltan para cumplir el anexo.
// Con soloBasicos, únicamente los que captura recepción.
function camposFaltantes(p = {}, { soloBasicos = false } = {}) {
  const faltan = [];
  const pedir = (obj, lista, prefijo = '') => {
    for (const [campo, etiqueta] of lista) if (!txt(obj?.[campo])) faltan.push(prefijo + etiqueta);
  };

  pedir(p, [['tipo_acto', 'Tipo de acto u operación']]);
  // El teléfono no se exige: los anexos lo piden solo "cuando cuenten con aquél"

  const pedirRepresentante = (prefijo, conClave) => {
    const r = p.representante || {};
    pedir(r, [
      ['nombres', 'Nombre(s)'],
      ['primer_apellido', 'Primer apellido'],
      ['fecha_nacimiento', 'Fecha de nacimiento'],
      ...IDENTIFICACION,
    ], prefijo);
    if (conClave && !txt(r.rfc) && !txt(r.curp)) faltan.push(prefijo + 'RFC o CURP');
  };

  if (esFideicomiso(p)) {
    pedir(p, [
      ['denominacion', 'Denominación o razón social del fiduciario'],
      ['fideicomiso_numero', 'Número o identificador del fideicomiso'],
    ]);
    if (!soloBasicos) pedirRepresentante('Delegado fiduciario: ', true);
  } else if (esMoral(p)) {
    pedir(p, [
      ['denominacion', 'Denominación o razón social'],
      ['fecha_constitucion', 'Fecha de constitución'],
      ['pais_nacionalidad', 'País de nacionalidad'],
      ['ocupacion', 'Actividad, giro u objeto social'],
      ...(esMoralExtranjera(p) ? domicilioDe(p) : DOMICILIO),
    ]);
    // un representante extranjero puede no tener RFC ni CURP
    if (!soloBasicos) pedirRepresentante('Representante: ', !esMoralExtranjera(p));
  } else {
    pedir(p, [
      ['nombres', 'Nombre(s)'],
      ['primer_apellido', 'Primer apellido'],
      ['fecha_nacimiento', 'Fecha de nacimiento'],
      ['pais_nacimiento', 'País de nacimiento'],
      ['pais_nacionalidad', 'País de nacionalidad'],
      ...(esExtranjero(p) ? [['condicion_estancia', 'Condición de estancia en México']] : []),
      ...(esMexico(p.pais_nacimiento)
        ? [['lugar_nacimiento_estado', 'Estado de nacimiento'], ['lugar_nacimiento_ciudad', 'Ciudad de nacimiento']]
        : []),
      ['ocupacion', 'Actividad u ocupación'],
      ['estado_civil', 'Estado civil'],
      ...(txt(p.estado_civil) === 'Casado/a'
        ? [['estado_civil_con_quien', 'Con quién se casó'], ['estado_civil_lugar_fecha', 'Lugar y fecha de matrimonio'], ['estado_civil_regimen', 'Régimen matrimonial']]
        : []),
      ...(esVisitante(p) ? domicilioDe(p) : DOMICILIO),
      ...(soloBasicos ? [] : [
        ...IDENTIFICACION,
        ['conoce_beneficiario_controlador', '¿Conoce la existencia de un Beneficiario Controlador?'],
      ]),
    ]);
  }
  return faltan;
}

/* ── Beneficiario Controlador ── */
const nombreBC = (b = {}) => [b.nombres, b.primer_apellido, b.segundo_apellido].map(txt).filter(Boolean).join(' ');
const requiereBC = (p = {}) => (esFideicomiso(p) ? true : esMoral(p)
  ? !(p.bc_excepcion === 'DERECHO_PUBLICO' || (p.bc_excepcion === 'BOLSA' && txt(p.bc_clave_pizarra)))
  : p.conoce_beneficiario_controlador === 'SI');

// Datos que faltan de UN beneficiario. CURP y RFC no se exigen: el anexo los
// pide solo "cuando cuente con ellas".
function faltantesDeBC(b = {}, moral) {
  const lista = [
    ['nombres', 'Nombre(s)'], ['primer_apellido', 'Primer apellido'],
    ['fecha_nacimiento', 'Fecha de nacimiento'], ['pais_nacionalidad', 'País de nacionalidad'],
    ...(moral ? [['criterio', 'Criterio de identificación']] : [
      ['pais_nacimiento', 'País de nacimiento'], ['ocupacion', 'Actividad u ocupación'],
      ...DOMICILIO, ...IDENTIFICACION,
    ]),
  ];
  const faltan = lista.filter(([c]) => !txt(b[c])).map(([, e]) => e);
  if (moral && b.criterio === 'ACCIONES' && !(Number(b.porcentaje) >= 25)) faltan.push('Porcentaje (25 % o más)');
  return faltan;
}

// Avisos de lo pendiente. NO bloquean el guardado del expediente.
function pendientesBC(p = {}) {
  if (!requiereBC(p)) return [];
  const moral = esMoral(p);
  const lista = p.beneficiarios_controladores || [];
  const faltan = [];
  if (moral && p.bc_excepcion === 'BOLSA') faltan.push('Clave de pizarra para aplicar la excepción');
  if (!lista.length) faltan.push('Capturar al menos un Beneficiario Controlador');
  if (moral && !txt(p.bc_procedimiento)) faltan.push('Procedimiento seguido para identificarlo');
  lista.forEach((b, i) => {
    const f = faltantesDeBC(b, moral);
    if (f.length) faltan.push(`${nombreBC(b) || `Beneficiario ${i + 1}`}: ${f.join(', ')}`);
  });
  return faltan;
}

function documentosBC(b = {}, moral) {
  const lista = [{ etiqueta: 'Identificación oficial', categorias: ['Identificación'] }];
  if (!moral) {
    if (txt(b.curp) || txt(b.rfc)) lista.push({ etiqueta: 'CURP o Cédula de Identificación Fiscal', categorias: ['CURP', 'Const. Sit. Fiscal'] });
    lista.push({ etiqueta: 'Comprobante de domicilio (máx. 3 meses)', categorias: ['Comprobante de domicilio', 'Agua', 'Luz'] });
  }
  return lista;
}

// Beneficiarios de varias personas en el formato del Aviso PLD (sin repetir).
function beneficiariosPLD(personas = [], formatearFecha) {
  const vistos = new Set();
  const salida = [];
  for (const p of personas) {
    if (!requiereBC(p)) continue;
    for (const b of p.beneficiarios_controladores || []) {
      const clave = sinAcentos(txt(b.rfc) || txt(b.curp) || nombreBC(b));
      if (!txt(b.nombres) || vistos.has(clave)) continue;
      vistos.add(clave);
      salida.push({
        nombre: txt(b.nombres),
        apellidoPaterno: txt(b.primer_apellido) || undefined,
        apellidoMaterno: txt(b.segundo_apellido) || undefined,
        fechaNacimiento: formatearFecha(b.fecha_nacimiento),
        rfc: txt(b.rfc) || undefined,
        curp: txt(b.curp) || undefined,
        paisNacionalidad: nacionalidadPLD(b.pais_nacionalidad),
        porcentajeParticipacion: b.porcentaje ?? undefined,
        esCadenaControl: b.criterio === 'CONTROL',
      });
    }
  }
  return salida;
}

// Errores de formato (solo si el dato viene capturado).
function erroresFormato(p = {}) {
  const errores = [];
  const revisar = (valor, re, etiqueta) => {
    if (txt(valor) && !re.test(txt(valor).toUpperCase())) errores.push(`${etiqueta} con formato inválido`);
  };
  revisar(p.rfc, RE_RFC, 'RFC');
  if (esMoral(p)) {
    revisar(p.representante?.rfc, RE_RFC, 'RFC del representante');
    revisar(p.representante?.curp, RE_CURP, 'CURP del representante');
  } else {
    revisar(p.curp, RE_CURP, 'CURP');
  }
  if (txt(p.correo_electronico) && !/^\S+@\S+\.\S+$/.test(txt(p.correo_electronico))) errores.push('Correo electrónico inválido');
  (p.beneficiarios_controladores || []).forEach((b, i) => {
    revisar(b.rfc, RE_RFC, `RFC del beneficiario ${i + 1}`);
    revisar(b.curp, RE_CURP, `CURP del beneficiario ${i + 1}`);
    const pct = b.porcentaje;
    if (txt(pct) && !(Number(pct) >= 0 && Number(pct) <= 100)) errores.push(`Porcentaje del beneficiario ${i + 1} inválido`);
  });
  return errores;
}

const unir = (...partes) => partes.map(txt).filter(Boolean).join(' ');

// Rellena los campos que ya consumen plantillas, PLD, PDF y expediente digital
// (nombre_completo, domicilio, lugar_nacimiento) a partir de los desglosados.
function componerDerivados(p = {}) {
  const doc = { ...p };
  if (esFideicomiso(doc)) {
    doc.nombre_completo = unir(txt(doc.fideicomiso_numero) ? `Fideicomiso ${txt(doc.fideicomiso_numero)} —` : 'Fideicomiso —', doc.denominacion);
  } else if (esMoral(doc)) {
    doc.nombre_completo = txt(doc.denominacion);
  } else {
    const nombre = unir(doc.nombres, doc.primer_apellido, doc.segundo_apellido);
    if (nombre) doc.nombre_completo = nombre;
  }
  if (txt(doc.calle)) {
    doc.domicilio = unir(doc.calle, doc.num_exterior, txt(doc.num_interior) ? `Int. ${txt(doc.num_interior)}` : '');
  }
  if (!esMoral(doc)) {
    const lugar = [doc.lugar_nacimiento_ciudad, doc.lugar_nacimiento_estado].map(txt).filter(Boolean).join(', ');
    doc.lugar_nacimiento = lugar || txt(doc.pais_nacimiento) || txt(doc.lugar_nacimiento);
  }
  return doc;
}

function domicilioCompleto(d = {}) {
  const calle = unir(d.calle, d.num_exterior, txt(d.num_interior) ? `Int. ${txt(d.num_interior)}` : '') || txt(d.domicilio);
  return [
    calle,
    txt(d.colonia) && `Col. ${txt(d.colonia)}`,
    txt(d.codigo_postal) && `C.P. ${txt(d.codigo_postal)}`,
    d.ciudad, d.municipio, d.entidad_federativa, d.pais_domicilio,
  ].map(txt).filter(Boolean).join(', ');
}

// Lista de documentos obligatorios de una persona. `categorias` indica con qué
// categorías del expediente digital se da por cumplido cada uno.
function documentosRequeridos(p = {}) {
  const lista = [];
  const add = (etiqueta, categorias) => lista.push({ etiqueta, categorias });
  if (esFideicomiso(p)) {
    add('Instrumento de constitución del fideicomiso', ['Contrato de fideicomiso']);
    if (txt(p.rfc)) add('Cédula de Identificación Fiscal', ['Const. Sit. Fiscal']);
    if (!p.poderes_en_acta) add('Poder del delegado fiduciario', ['Poder']);
    add('Identificación del delegado fiduciario', ['Identificación']);
    add('Soporte de la identificación del Beneficiario Controlador', ['Soporte Beneficiario Controlador']);
  } else if (esMoral(p)) {
    add(esMoralExtranjera(p) ? 'Documento que compruebe su constitución' : 'Instrumento constitutivo inscrito', ['Acta constitutiva']);
    if (txt(p.rfc) || txt(p.num_identificacion_fiscal)) add('Cédula o comprobante de identificación fiscal', ['Const. Sit. Fiscal']);
    add('Comprobante de domicilio (máx. 3 meses)', ['Comprobante de domicilio', 'Agua', 'Luz']);
    if (!p.poderes_en_acta) add('Poder del representante', ['Poder']);
    add('Identificación del representante', ['Identificación']);
    if (requiereBC(p)) add('Soporte de la identificación del Beneficiario Controlador', ['Soporte Beneficiario Controlador']);
  } else if (esVisitante(p)) {
    add('Pasaporte o identificación oficial de su país', ['Identificación']);
    if (p.tiene_documento_migratorio) add('Documento del Instituto Nacional de Migración', ['Documento migratorio']);
    if (p.domicilio_coincide_id !== true) add('Comprobante de domicilio (máx. 3 meses)', ['Comprobante de domicilio', 'Agua', 'Luz']);
    add('Constancia firmada sobre Beneficiario Controlador', ['Constancia Beneficiario Controlador']);
    if (p.actua_como_apoderado) add('Carta poder o poder notarial', ['Poder']);
  } else {
    add('Identificación oficial vigente', ['Identificación']);
    if (txt(p.curp) || txt(p.rfc)) add('CURP o Cédula de Identificación Fiscal', ['CURP', 'Const. Sit. Fiscal']);
    if (p.domicilio_coincide_id !== true) add('Comprobante de domicilio (máx. 3 meses)', ['Comprobante de domicilio', 'Agua', 'Luz']);
    add('Constancia firmada sobre Beneficiario Controlador', ['Constancia Beneficiario Controlador']);
    if (p.actua_como_apoderado) add('Carta poder o poder notarial', ['Poder']);
  }
  return lista;
}

// Con una regla del trámite (ver documentosTramite.js) solo sus básicos cuentan
// como faltantes; los demás quedan opcionales. Los de riesgo alto no cambian.
function checklistDocumentos(persona, documentos = [], regla = null) {
  const vigentes = new Set(documentos.filter((d) => !d.anulado).map((d) => d.categoria));
  let lista = documentosRequeridos(persona);
  if (regla) {
    const basicos = regla.basicos(persona.rol);
    const cubiertas = new Set(basicos.flatMap((b) => b.categorias));
    lista = [...basicos, ...lista.filter((r) => !r.categorias.some((c) => cubiertas.has(c))).map((r) => ({ ...r, opcional: true }))];
  }
  return [...lista, ...documentosRiesgo(persona)].map((r) => ({
    etiqueta: r.etiqueta,
    ok: r.categorias.some((c) => vigentes.has(c)),
    ...(r.opcional ? { opcional: true } : {}),
    ...(r.delTipo ? { delTipo: true } : {}),
  }));
}

// Entradas totalmente vacías no se guardan; las fechas y números vacíos van como null.
function limpiarBeneficiarios(lista) {
  return (Array.isArray(lista) ? lista : [])
    .filter((b) => b && Object.entries(b).some(([k, v]) => k !== '_id' && txt(v)))
    .map(({ _id, ...b }) => ({
      ...(_id ? { _id } : {}), ...b,
      fecha_nacimiento: b.fecha_nacimiento || null,
      porcentaje: txt(b.porcentaje) ? Number(b.porcentaje) : null,
    }));
}

// Datos del expediente que se pre-llenan en el compareciente de un Aviso PLD.
function datosComparecientePLD(p = {}, formatearFecha) {
  if (esMoral(p)) {
    return {
      tipoPersona: 'MORAL',
      nombreCompleto: p.nombre_completo || undefined,
      denominacionRazon: (esFideicomiso(p) ? p.nombre_completo : p.denominacion || p.nombre_completo) || undefined,
      fechaConstitucion: formatearFecha(p.fecha_constitucion),
      fechaNacimiento: undefined,
      curp: undefined,
      nacionalidad: nacionalidadPLD(p.pais_nacionalidad),
    };
  }
  return {
    nombre: p.nombres || undefined,
    apellidoPaterno: p.primer_apellido || undefined,
    apellidoMaterno: p.segundo_apellido || undefined,
    nacionalidad: nacionalidadPLD(p.pais_nacionalidad),
  };
}

module.exports = {
  CAMPOS_COMPLEMENTO,
  camposFaltantes,
  erroresFormato,
  componerDerivados,
  domicilioCompleto,
  documentosRequeridos,
  checklistDocumentos,
  datosComparecientePLD,
  nombreBC,
  requiereBC,
  faltantesDeBC,
  pendientesBC,
  documentosBC,
  beneficiariosPLD,
  limpiarBeneficiarios,
  esMoral,
  esFideicomiso,
  esVisitante,
  esMexico,
};
