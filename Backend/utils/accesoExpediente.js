// Backend/utils/accesoExpediente.js
// Quién puede modificar un expediente de identificación: el administrador, el
// abogado asignado (al cliente o a uno de sus trámites) y sus asistentes.
const Cliente = require('../models/Cliente');
const Escritura = require('../models/Escritura');
const Protocolito = require('../models/Protocolito');
const { equipoDe } = require('./equipo');

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const escapeRegex = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rolDe = (user) => String(user?.role || user?.rol || '').toUpperCase();

const MENSAJE_SIN_PERMISO = 'Solo el abogado asignado, sus asistentes o el administrador pueden modificar este expediente.';

async function puedeEditarExpediente(user, clienteId) {
  const rol = rolDe(user);
  if (rol === 'ADMIN') return true;
  if (!['ABOGADO', 'ASISTENTE'].includes(rol) || user?.id == null) return false;

  const cliente = await Cliente.findById(clienteId).lean();
  if (!cliente) return false;
  const { ids, nombres } = await equipoDe(user.id);
  const misIds = ids.length ? ids : [Number(user.id)];
  if (misIds.includes(cliente.abogado_asignado) || misIds.includes(cliente.abogado_preferido)) return true;

  // abogado de alguna escritura o protocolito del cliente
  const nombreCliente = new RegExp(`^${escapeRegex(String(cliente.nombre || '').trim())}$`, 'i');
  const unico = (await Cliente.countDocuments({ nombre: nombreCliente })) === 1;
  const [es, ps] = await Promise.all([
    Escritura.find({ $or: [{ clienteId: cliente._id }, { cliente: String(cliente._id) }, ...(unico ? [{ cliente: nombreCliente }] : [])] })
      .select('abogado').lean(),
    Protocolito.find({ $or: [{ clienteId: cliente._id }, ...(unico ? [{ clienteId: null, cliente: nombreCliente }] : [])] })
      .select('abogado').lean(),
  ]);
  const equipo = (nombres.length ? nombres : [user.nombre]).map(norm).filter(Boolean);
  return [...es, ...ps].some((t) => equipo.some((n) => norm(t.abogado).includes(n)));
}

// Lista de clientes para registrar y consultar datos generales. ABOGADO y
// ASISTENTE ven solo los de su equipo (mismo criterio que puedeEditarExpediente);
// los demás roles ven todos. Recibe los clientes sin populate.
async function clientesVisibles(user, clientes) {
  if (!['ABOGADO', 'ASISTENTE'].includes(rolDe(user))) return clientes;
  if (user?.id == null) return [];
  const { ids, nombres } = await equipoDe(user.id);
  const misIds = ids.length ? ids : [Number(user.id)];
  const equipo = (nombres.length ? nombres : [user.nombre]).map(norm).filter(Boolean);

  const [es, ps] = await Promise.all([
    Escritura.find({}).select('abogado clienteId cliente').lean(),
    Protocolito.find({}).select('abogado clienteId cliente').lean(),
  ]);
  const porNombre = new Map(); // nombre → ids (solo cuenta si es único)
  for (const c of clientes) porNombre.set(norm(c.nombre), [...(porNombre.get(norm(c.nombre)) || []), c._id]);
  const conTramite = new Set();
  for (const t of [...es, ...ps]) {
    if (!equipo.some((n) => norm(t.abogado).includes(n))) continue;
    if (t.clienteId != null) conTramite.add(Number(t.clienteId));
    const ref = String(t.cliente ?? '').trim();
    if (/^\d+$/.test(ref)) conTramite.add(Number(ref));
    const mismos = porNombre.get(norm(ref));
    if (mismos?.length === 1) conTramite.add(Number(mismos[0]));
  }
  return clientes.filter((c) =>
    misIds.includes(c.abogado_asignado) || misIds.includes(c.abogado_preferido) || conTramite.has(Number(c._id)));
}

module.exports = { puedeEditarExpediente, clientesVisibles, MENSAJE_SIN_PERMISO, rolDe };
