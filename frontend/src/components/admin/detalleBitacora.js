// Convierte el texto técnico de la bitácora en algo que se lea claro.
const PERMISOS = {
  recibosMontoBajo: "Recibos menores a $100",
  escriturasVistaTotal: "Ver todas las Escrituras",
  cancelarFolios: "Cancelar folios (Escrituras)",
  marcarFoliosNoEntregados: "Marcar folios no entregados (Escrituras)",
};
const MODULOS = {
  Abogado: "Usuarios", AvisoPLD: "Avisos PLD", Escritura: "Escrituras", Protocolito: "Protocolitos", Recibo: "Recibos",
  Presupuesto: "Presupuestos", Cliente: "Clientes", ClienteGeneral: "Datos generales", ExpedienteDocumento: "Expediente digital",
  Sala: "Salas", CalendarioOutlook: "Calendario", Anuncio: "Anuncios", Beneficiario: "Beneficiarios", Custodia: "Custodia de documentos",
  CerveceriaTramite: "Gestiones especiales", CerveceriaFactura: "Gestiones especiales", GestionEspecial: "Gestiones especiales",
  ModeloRiesgo: "Modelo de riesgo", Metodologia: "Metodología de riesgos", Configuracion: "Configuración", Plantilla: "Plantillas",
  ListaOficial: "Listas", AlertaCliente: "Consolidado y alertas", Aviso24h: "Avisos de 24 horas", Compareciente: "Comparecientes", Sistema: "Sistema",
};

export const nombreModulo = (e) => MODULOS[e] || e || "";
export const nombreEquipo = (ip) => (!ip ? "—" : /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(ip) ? `El propio servidor (${ip})` : ip.replace(/^::ffff:/, ""));

// { texto, cambios: [{ nombre, activado }] }
export function leerDetalle(evento) {
  const texto = evento?.detalle || "";
  if (evento?.accion !== "EDITAR_PERMISOS") return { texto, cambios: [] };
  const cambios = [...texto.matchAll(/(\w+)\s*=\s*(true|false)/g)].map((m) => ({ nombre: PERMISOS[m[1]] || m[1], activado: m[2] === "true" }));
  if (!cambios.length) return { texto, cambios };
  const quien = texto.match(/"([^"]+)"/)?.[1];
  return { texto: quien ? `Se cambiaron los permisos de ${quien}:` : "Se cambiaron permisos:", cambios };
}

// resumen en un renglón, para la tabla
export function resumenDetalle(evento) {
  const { texto, cambios } = leerDetalle(evento);
  if (!cambios.length) return texto || "—";
  return `${texto} ${cambios.map((c) => `${c.activado ? "activó" : "quitó"} “${c.nombre}”`).join(", ")}`;
}

// "cargos.isrAdquisicion" → "Cargos › isr adquisicion"
export const nombreCampo = (campo) => String(campo || "").split(".")
  .map((p) => p.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase())
  .join(" › ").replace(/^./, (l) => l.toUpperCase());

export const nombreNavegador = (ua) => {
  if (!ua) return "";
  const navegador = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Otro";
  const equipo = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPad|iPhone/.test(ua) ? "iPad o iPhone" : /Mac OS/.test(ua) ? "Mac" : "";
  return equipo ? `${navegador} en ${equipo}` : navegador;
};
