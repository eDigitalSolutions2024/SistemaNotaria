// Candado al tomar número de escritura o protocolito: los clientes registrados
// a partir de la fecha de corte necesitan datos generales y la identificación
// completa. Los anteriores siguen como antes.
const Cliente = require('../models/Cliente');
const ClienteGeneral = require('../models/ClienteGeneral');
const Abogado = require('../models/Abogado');
const ExpedienteDocumento = require('../models/ExpedienteDocumento');
const { camposFaltantes, checklistDocumentos, pendientesBC, documentosBC, nombreBC, requiereBC, esMoral } = require('./expedienteIdentificacion');
const { tipoPoder, reglaBasica } = require('./documentosTramite');

const DESDE = new Date(process.env.CANDADO_DATOS_DESDE || '2026-12-30T17:15:00-07:00');
const OBLIGATORIOS = [
  'Nombre de la identificación',
  'Autoridad que emite la identificación',
  'Número de identificación',
  '¿Conoce la existencia de un Beneficiario Controlador?',
];

// Poder revocable o irrevocable: todos los datos y todos los documentos
// obligatorios de cada persona; el irrevocable exige Beneficiario Controlador.
function faltasDePoder(tipo, personas, docs) {
  const regla = reglaBasica(['PODER ' + tipo.toUpperCase()]);
  const faltas = [];
  for (const p of personas) {
    const suyos = docs.filter((d) => d.personaId === String(p._id));
    const datos = [...camposFaltantes(p), ...pendientesBC(p)];
    const papeles = checklistDocumentos(p, suyos, regla).filter((d) => !d.ok && !d.opcional).map((d) => d.etiqueta);
    if (tipo === 'irrevocable' && requiereBC(p)) {
      for (const b of p.beneficiarios_controladores || []) {
        const vigentes = new Set(docs.filter((d) => d.personaId === String(b._id)).map((d) => d.categoria));
        for (const r of documentosBC(b, esMoral(p))) {
          if (!r.categorias.some((c) => vigentes.has(c))) papeles.push(`${r.etiqueta} del beneficiario ${nombreBC(b)}`);
        }
      }
    }
    if (datos.length || papeles.length) {
      const partes = [datos.length && `datos: ${datos.join(', ')}`, papeles.length && `documentos: ${papeles.join(', ')}`].filter(Boolean);
      faltas.push({ id: String(p._id), texto: `${p.nombre_completo}${p.rol ? ` (${p.rol})` : ''}: ${partes.join('; ')}` });
    }
  }
  const general = (texto) => faltas.push({ id: String(personas[0]._id), texto });
  if (tipo === 'irrevocable') {
    for (const rol of ['Poderdante', 'Apoderado']) {
      if (!personas.some((p) => p.rol === rol)) general(`Falta capturar al ${rol}`);
    }
    if (!personas.some((p) => requiereBC(p) && (p.beneficiarios_controladores || []).length)) {
      general('El poder irrevocable exige capturar al menos un Beneficiario Controlador');
    }
  }
  return faltas;
}

// null = puede tomar número; si no, la respuesta que explica qué falta.
// tipoElegido: el trámite que trae la pantalla (ahí se elige revocable o irrevocable)
async function revisarDatos(clienteId, user, tipoElegido) {
  const id = Number(clienteId);
  if (!Number.isFinite(id)) return null;
  const cliente = await Cliente.findById(id).select('nombre hora_llegada sinExpediente motivo').lean();
  if (!cliente || cliente.sinExpediente || !(cliente.hora_llegada >= DESDE)) return null;
  // al administrador no se le frena (CANDADO_DATOS_ADMIN=true lo frena también, para probarlo)
  if (String(user?.role || user?.rol || '').toUpperCase() === 'ADMIN' && process.env.CANDADO_DATOS_ADMIN !== 'true') return null;
  const yo = await Abogado.findById(user?.id).select('permisosEspeciales').lean();
  if (yo?.permisosEspeciales?.tomarSinDatos === true) return null;

  const personas = await ClienteGeneral.find({ clienteId: id, dado_de_baja: { $ne: true }, rol: { $ne: 'Testigo' } }).lean();
  if (!personas.length) {
    return {
      code: 'SIN_GENERALES',
      clienteId: id,
      mensaje: `${cliente.nombre} no tiene datos generales capturados. Captúrelos y después tome el número.`,
    };
  }
  const claves = [cliente.motivo, tipoElegido].map((t) => tipoPoder(t));
  const poder = ['irrevocable', 'revocable'].find((c) => claves.includes(c));
  if (poder) {
    const docs = await ExpedienteDocumento.find({ clienteId: id, anulado: false }).select('personaId categoria').lean();
    const faltas = faltasDePoder(poder, personas, docs);
    if (!faltas.length) return null;
    return {
      code: 'DATOS_INCOMPLETOS',
      clienteId: id,
      personaId: faltas[0].id,
      mensaje: `Para tomar el número del poder ${poder} falta:\n\n${faltas.map((f) => `• ${f.texto}`).join('\n')}\n`,
    };
  }

  const incompletas = personas
    .map((p) => ({ id: String(p._id), nombre: p.nombre_completo || cliente.nombre, faltan: camposFaltantes(p).filter((f) => OBLIGATORIOS.some((o) => f.endsWith(o))) }))
    .filter((p) => p.faltan.length);
  if (!incompletas.length) return null;
  return {
    code: 'DATOS_INCOMPLETOS',
    clienteId: id,
    personaId: incompletas[0].id,
    mensaje: `Tiene que completar estos datos antes de tomar el número. ${incompletas.map((p) => `${p.nombre}: ${p.faltan.join(', ')}`).join('. ')}.`,
  };
}

module.exports = { revisarDatos };
