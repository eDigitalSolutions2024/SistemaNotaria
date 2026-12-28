// backend/services/whatsapp.js
const axios = require("axios");
const FormData = require("form-data");

const GRAPH = "https://graph.facebook.com/v22.0";

function cleanPhone(raw) {
  return String(raw || "").replace(/[^\d]/g, "");
}

// ✅ 1) Subir media a WhatsApp (PDF) y obtener media_id
async function uploadMedia({ buffer, mimeType = "application/pdf", filename = "documento.pdf" }) {
  const phoneNumberId = process.env.WA_PHONE_NUMBER_ID;
  const token = process.env.WA_ACCESS_TOKEN;

  if (!phoneNumberId || !token) throw new Error("WA_CONFIG_MISSING");
  // Subir a Meta como media
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mimeType);
  form.append("file", buffer, {
    filename,
    contentType: mimeType,
  });

  const uploadUrl = `${GRAPH}/${phoneNumberId}/media`;

  const upRes = await axios.post(uploadUrl, form, {
    headers: {
      Authorization: `Bearer ${token}`,
      ...form.getHeaders(),
    },
    maxBodyLength: Infinity,
  });

  return upRes.data; // { id: "MEDIA_ID" }
}

async function uploadMediaFromUrl({ fileUrl, mimeType = "application/pdf" }) {
  if (!fileUrl) throw new Error("WA_FILE_URL_MISSING");
  // El PDF se baja del propio backend (localhost sí sirve aquí)
  const fileRes = await axios.get(fileUrl, { responseType: "arraybuffer" });
  return uploadMedia({ buffer: Buffer.from(fileRes.data), mimeType, filename: "presupuesto.pdf" });
}

// ✅ 2) Enviar documento usando el media_id
async function sendDocumentById({ to, mediaId, filename = "presupuesto.pdf", caption = "" }) {
  const phoneNumberId = process.env.WA_PHONE_NUMBER_ID;
  const token = process.env.WA_ACCESS_TOKEN;

  if (!phoneNumberId || !token) throw new Error("WA_CONFIG_MISSING");
  if (!to) throw new Error("WA_TO_MISSING");
  if (!mediaId) throw new Error("WA_MEDIA_ID_MISSING");

  const url = `${GRAPH}/${phoneNumberId}/messages`;

  const payload = {
    messaging_product: "whatsapp",
    to: cleanPhone(to),
    type: "document",
    document: {
      id: mediaId,
      filename,
      caption,
    },
  };

  const res = await axios.post(url, payload, {
    headers: { Authorization: `Bearer ${token}` },
  });

  return res.data;
}

// ✅ 3) Enviar documento vía plantilla aprobada (obligatorio para mensajes
// que inicia el negocio, fuera de la ventana de 24h de sesión con el cliente)
async function sendDocumentTemplate({ to, mediaId, filename = "documento.pdf", bodyParams = [], templateName: plantilla }) {
  const phoneNumberId = process.env.WA_PHONE_NUMBER_ID;
  const token = process.env.WA_ACCESS_TOKEN;
  const templateName = plantilla || process.env.WA_TEMPLATE_NAME;
  const templateLang = process.env.WA_TEMPLATE_LANG || "es_MX";

  if (!phoneNumberId || !token) throw new Error("WA_CONFIG_MISSING");
  if (!templateName) throw new Error("WA_TEMPLATE_NAME_MISSING");
  if (!to) throw new Error("WA_TO_MISSING");
  if (!mediaId) throw new Error("WA_MEDIA_ID_MISSING");

  const url = `${GRAPH}/${phoneNumberId}/messages`;

  const components = [
    {
      type: "header",
      parameters: [{ type: "document", document: { id: mediaId, filename } }],
    },
  ];

  if (bodyParams.length) {
    components.push({
      type: "body",
      parameters: bodyParams.map((text) => ({ type: "text", text: String(text) })),
    });
  }

  const payload = {
    messaging_product: "whatsapp",
    to: cleanPhone(to),
    type: "template",
    template: {
      name: templateName,
      language: { code: templateLang },
      components,
    },
  };

  const res = await axios.post(url, payload, {
    headers: { Authorization: `Bearer ${token}` },
  });

  return res.data;
}

module.exports = {
  cleanPhone,
  uploadMedia,
  uploadMediaFromUrl,
  sendDocumentById,
  sendDocumentTemplate,
};
