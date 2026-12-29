// Documentos básicos según el tipo de poder (lista que dio la notaría). El tipo
// de trámite es texto libre, así que se reconoce aun con faltas.
// Para agregar otro trámite con su propia lista, se añade en TIPOS.

const normal = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// otros actos en el mismo trámite: entonces no es "solo un poder"
const OTRO_ACTO = /revocaci|revocar|sucesi|escritura y|y escritura|\bcv\b|compra|contrato|juicio|\bdh\b|carta/;

/** Clave de TIPOS que corresponde al texto del trámite, o null si no es un poder. */
function tipoPoder(texto) {
  const t = normal(texto);
  const esPoder = /\bpodert?\b/.test(t);
  if (/revocaci|revocar/.test(t)) return null;
  if (esPoder && /suces|repudio/.test(t)) return 'sucesorio';
  if (esPoder && /pleito|cobran/.test(t)) return /admin/.test(t) ? 'administracion' : 'pleitos';
  if (esPoder && /especial/.test(t)) return 'especial';
  const irrevocable = /\b(irr|irev)/.test(t);
  if (OTRO_ACTO.test(t) || !(esPoder || t === 'irrevocable')) return null;
  if (irrevocable) return 'irrevocable';
  return /\brev(o+cable)?\b/.test(t) ? 'revocable' : 'sin-definir';
}

const IDENTIFICACION = { etiqueta: 'Identificación oficial vigente', categorias: ['Identificación'] };
const CURP = { etiqueta: 'CURP', categorias: ['CURP'] };
const CONSTANCIA = { etiqueta: 'Constancia de Situación Fiscal', categorias: ['Const. Sit. Fiscal'] };
const ESCRITURA = { etiqueta: 'Escritura (antecedente)', categorias: ['Escrituras (antecedente)'] };
const DEFUNCION = { etiqueta: 'Acta de defunción', categorias: ['Acta de defunción'] };

const opcional = (d) => ({ ...d, opcional: true });

// La identificación del poderdante siempre es obligatoria. apoderado: lo que se le
// pide a él. ambos: obligatorio a cada persona. tramite: documentos del asunto.
const TIPOS = {
  revocable: { titulo: 'Poder revocable', apoderado: [opcional(IDENTIFICACION)], tramite: [opcional(ESCRITURA)] },
  irrevocable: { titulo: 'Poder irrevocable', ambos: [IDENTIFICACION, CONSTANCIA], tramite: [opcional(ESCRITURA)] },
  pleitos: { titulo: 'Poder general para pleitos y cobranzas', apoderado: [opcional(IDENTIFICACION)] },
  administracion: { titulo: 'Poder para pleitos, cobranzas y administración', apoderado: [opcional(IDENTIFICACION)] },
  sucesorio: { titulo: 'Poder para juicio sucesorio o repudio', apoderado: [opcional(IDENTIFICACION)], tramite: [opcional(DEFUNCION)] },
  especial: { titulo: 'Poder especial', apoderado: [opcional(IDENTIFICACION)], aviso: 'Además puede necesitar datos especiales según el asunto.' },
  'sin-definir': { titulo: 'Poder (sin especificar)', apoderado: [opcional(IDENTIFICACION)], aviso: 'Falta indicar qué tipo de poder es; con eso se ajusta la lista.' },
};

const unicos = (lista) => [...new Map([...lista].sort((x, y) => Number(!x.opcional) - Number(!y.opcional)).map((d) => [d.etiqueta, d])).values()];

// Ratificación de firmas (requisitos de la notaría): documento original con las
// firmas, identificación del solicitante, CURP y datos generales.
const ORIGINAL = { etiqueta: 'Documento original a ratificar', categorias: ['Documento a ratificar'] };
const esRatificacion = (texto) => /ratific|^rat(if|f)?\b/.test(normal(texto));
const RATIFICACION = {
  sinDefinir: false,
  titulo: 'Ratificación de firmas',
  nota: 'También se llenan los datos generales. Los demás documentos son opcionales.',
  delTramite: [ORIGINAL],
  // al testigo solo se le pide identificarse
  basicos: (rol) => (rol === 'Testigo' ? [IDENTIFICACION] : [IDENTIFICACION, CURP]).map((d) => ({ ...d, delTipo: true })),
};

/** La lista que aplica cuando TODOS los trámites son de un mismo grupo con lista; si no, null. */
function reglaBasica(tramites = []) {
  const textos = tramites.map(normal).filter(Boolean);
  if (textos.length && textos.every(esRatificacion)) return RATIFICACION;
  const claves = textos.map(tipoPoder);
  if (!claves.length || claves.includes(null)) return null;
  // si ya se sabe el tipo, el "PODER" a secas no agrega nada
  const definidas = claves.filter((c) => c !== 'sin-definir');
  const tipos = [...new Set(definidas.length ? definidas : claves)].map((c) => TIPOS[c]);
  return {
    sinDefinir: !definidas.length,
    titulo: tipos.map((t) => t.titulo).join(' + '),
    nota: [...tipos.map((t) => t.aviso).filter(Boolean), 'Los demás documentos son opcionales.'].join(' '),
    delTramite: unicos(tipos.flatMap((t) => t.tramite || [])),
    /** Documentos de una persona según su papel; sin papel cuenta como poderdante. */
    basicos(rol) {
      const lista = unicos(tipos.flatMap((x) => [
        ...(x.ambos || []),
        ...(rol === 'Apoderado' ? x.apoderado || [] : [IDENTIFICACION]),
      ]));
      return lista.map((doc) => ({ ...doc, delTipo: true }));
    },
  };
}

// Contrato privado: solo se registra al cliente para su recibo, no se le piden generales.
const esContratoPrivado = (texto) => /contrato\s+privado/.test(normal(texto));

module.exports = { tipoPoder, reglaBasica, esContratoPrivado };
