// Cada recibo de Escritura se manda por WhatsApp al notario, en un solo PDF
// con su presupuesto. Corre después de responder: si falla, el recibo ya
// quedó guardado y el fallo se anota en la bitácora.
const axios = require('axios');
const { PDFDocument } = require('pdf-lib');
const Escritura = require('../models/Escritura');
const Presupuesto = require('../models/Presupuesto');
const Cliente = require('../models/Cliente');
const { uploadMedia, sendDocumentTemplate } = require('../services/whatsapp');
const { registrar } = require('./bitacora');

const money = (n) => (Number(n) || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

const telefonos = () => [
  process.env.NOTARIO_PHONE,
  process.env.NOTARIO_PHONE_2,
  process.env.NOTARIO_PHONE_3,
  process.env.NOTARIO_PHONE_4,
].filter(Boolean);

const bajarPdf = async (ruta) => {
  const base = process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 8010}`;
  const { data } = await axios.get(`${base}${ruta}`, { responseType: 'arraybuffer' });
  return Buffer.from(data);
};

async function unirPdfs(buffers) {
  const final = await PDFDocument.create();
  for (const b of buffers) {
    const origen = await PDFDocument.load(b);
    const paginas = await final.copyPages(origen, origen.getPageIndices());
    paginas.forEach((p) => final.addPage(p));
  }
  return Buffer.from(await final.save());
}

// Junta lo que se va a mandar: el PDF (presupuesto + recibo) y los datos del mensaje.
async function armarEnvio(recibo) {
  const escritura = await Escritura.findOne({ numeroControl: recibo.control }).select('presupuestoId').lean();
  const presupuesto = escritura?.presupuestoId
    ? await Presupuesto.findById(escritura.presupuestoId).lean()
    : null;
  const cliente = presupuesto ? await Cliente.findById(presupuesto.cliente).select('nombre').lean() : null;

  const partes = [];
  if (presupuesto) partes.push(await bajarPdf(`/api/presupuestos/${presupuesto._id}/pdf`));
  partes.push(await bajarPdf(`/api/recibos/${recibo._id}/pdf`));

  return {
    conPresupuesto: !!presupuesto,
    pdf: await unirPdfs(partes),
    archivo: `escritura_${recibo.control}_recibo.pdf`,
    // Los mismos tres datos que pide la plantilla: total, cliente y responsable
    datos: [
      money(presupuesto ? presupuesto.totalPresupuesto : recibo.totalTramite),
      cliente?.nombre || recibo.recibiDe || '—',
      presupuesto?.responsable || recibo.abogado || '—',
    ],
  };
}

async function enviarReciboEscritura(req, recibo) {
  const anotar = (texto) => registrar(req, {
    accion: 'ENVIAR_RECIBO_WHATSAPP',
    entidad: 'Recibo',
    entidadId: recibo._id,
    detalle: `Escritura #${recibo.control}: ${texto}`,
  });

  try {
    const destinos = telefonos();
    if (!destinos.length) return await anotar('NO se envió, no hay teléfonos configurados');

    const envio = await armarEnvio(recibo);
    const media = await uploadMedia({ buffer: envio.pdf, filename: envio.archivo });

    let enviados = 0;
    for (const to of destinos) {
      try {
        await sendDocumentTemplate({
          to,
          mediaId: media.id,
          filename: envio.archivo,
          bodyParams: envio.datos,
          templateName: process.env.WA_TEMPLATE_RECIBO,
        });
        enviados += 1;
      } catch (e) {
        console.error(`WhatsApp recibo falló para ${to}:`, e?.response?.data || e.message);
      }
    }

    const que = envio.conPresupuesto ? 'recibo y presupuesto' : 'solo el recibo (sin presupuesto ligado)';
    await anotar(enviados === destinos.length
      ? `${que} enviado por WhatsApp`
      : `FALLÓ el WhatsApp a ${destinos.length - enviados} de ${destinos.length} números (${que})`);
  } catch (e) {
    console.error('WhatsApp recibo falló:', e?.response?.data || e.message);
    await anotar('FALLÓ el envío por WhatsApp');
  }
}

module.exports = { enviarReciboEscritura, armarEnvio };
