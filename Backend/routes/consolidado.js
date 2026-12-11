// Backend/routes/consolidado.js  (/api/consolidado)
// Consolidado por cliente y alertas (Fracc. II). El administrador ve todo; el
// abogado y sus asistentes ven a sus clientes, y de los actos hechos con otros
// abogados solo cuántos son.
const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();

const auth = require('../middleware/auth');
const AlertaCliente = require('../models/AlertaCliente');
const { norm, acumulaciones, cargarPersonas, sincronizarAlertas } = require('../utils/consolidado');
const { clientesVisibles, rolDe } = require('../utils/accesoExpediente');
const { equipoDe } = require('../utils/equipo');
const { registrar } = require('../utils/bitacora');
const { marcarPorAcumulacion } = require('../pld/pldService');
const { calcularFechaVencimiento } = require('../pld/detectorObligacion');
const Escritura = require('../models/Escritura');
const ModeloRiesgoConfig = require('../models/ModeloRiesgoConfig');
const { FACTORES, configInicial, leerConfig } = require('../utils/modeloRiesgo');
const { registrarReevaluacion, historialDe } = require('../utils/evaluacionClientes');
const { confirmarEnExpediente } = require('../utils/alertasListas');

router.use(auth);
router.use((req, res, next) => {
  if (['ADMIN', 'ABOGADO', 'ASISTENTE'].includes(rolDe(req.user))) return next();
  return res.status(403).json({ message: 'Sin permiso.' });
});

// Datos al día + qué puede ver este usuario.
async function preparar(req, cargar = sincronizarAlertas) {
  const { clientes, personas, evaluaciones = new Map() } = await cargar();
  if (rolDe(req.user) === 'ADMIN') {
    return { personas, visibles: personas, esMio: () => true, evaluaciones };
  }
  const ids = new Set((await clientesVisibles(req.user, clientes)).map((c) => Number(c._id)));
  const { nombres } = await equipoDe(req.user.id);
  const equipo = (nombres.length ? nombres : [req.user.nombre]).map(norm).filter(Boolean);
  const esMio = (acto) => ids.has(Number(acto.clienteId)) || equipo.some((n) => norm(acto.abogado).includes(n));
  const visibles = personas.filter((p) => [...p.clienteIds].some((id) => ids.has(id)) || p.actos.some(esMio));
  return { personas, visibles, esMio, evaluaciones };
}

// Número de alertas abiertas para el menú. No recalcula: se consulta seguido.
router.get('/alertas/conteo', async (req, res) => {
  try {
    const filtro = { estado: 'ABIERTA' };
    if (rolDe(req.user) !== 'ADMIN') {
      const { visibles } = await preparar(req, cargarPersonas);
      filtro.persona = { $in: visibles.map((p) => p.clave) };
    }
    res.json({ abiertas: await AlertaCliente.countDocuments(filtro) });
  } catch (e) {
    console.error('Conteo de alertas:', e);
    res.status(500).json({ message: 'Error al contar las alertas.' });
  }
});

const resumen = (p, abiertas) => ({
  clave: p.clave,
  nombre: p.nombre,
  rfc: p.rfc,
  curp: p.curp,
  identificado: p.identificado,
  actos: p.actos.length,
  total: p.actos.reduce((s, a) => s + (a.cancelado ? 0 : a.monto || 0), 0),
  perfil: p.perfil,
  perfilActos: p.perfilActos,
  origen: p.origen,
  destino: p.destino,
  alertas: abiertas.get(p.clave) || 0,
});

router.get('/', async (req, res) => {
  try {
    const { visibles, esMio, evaluaciones } = await preparar(req);
    const abiertas = new Map();
    for (const a of await AlertaCliente.find({ estado: 'ABIERTA' }).select('persona').lean()) {
      abiertas.set(a.persona, (abiertas.get(a.persona) || 0) + 1);
    }
    const q = norm(req.query.q);
    const lista = visibles
      // también los registrados sin actos: tienen grado e historial
      .filter((p) => p.actos.length || p.registros?.length)
      .filter((p) => !q || [p.nombre, p.rfc, p.curp].some((v) => norm(v).includes(q)))
      // para no revelar montos de actos ajenos, el total es solo de los propios
      .map((p) => ({ ...resumen({ ...p, actos: p.actos.filter(esMio) }, abiertas), actosOtros: p.actos.filter((a) => !esMio(a)).length, grado: evaluaciones.get(p.clave)?.grado || '' }))
      .sort((a, b) => b.alertas - a.alertas || (b.actos + b.actosOtros) - (a.actos + a.actosOtros) || a.nombre.localeCompare(b.nombre));
    res.json({ total: lista.length, personas: lista.slice(0, 100) });
  } catch (e) {
    console.error('Consolidado:', e);
    res.status(500).json({ message: 'Error al consultar el consolidado.' });
  }
});

router.get('/detalle', async (req, res) => {
  try {
    const { personas, visibles, esMio, evaluaciones } = await preparar(req);
    const p = visibles.find((x) => x.clave === String(req.query.clave || ''));
    if (!p) return res.status(404).json({ message: 'Cliente no encontrado.' });

    const alertas = await AlertaCliente.find({ persona: p.clave }).sort({ createdAt: -1 }).lean();
    // actos con el mismo nombre que no se pueden atribuir con seguridad
    const posibles = personas
      .filter((x) => x !== p && !x.identificado && norm(x.nombre) === norm(p.nombre))
      .flatMap((x) => x.actos)
      .filter(esMio);
    const { abiertas } = acumulaciones(p);

    res.json({
      persona: { ...resumen({ ...p, actos: p.actos.filter(esMio) }, new Map()), clienteIds: [...p.clienteIds] },
      actos: p.actos.filter(esMio),
      actosOtros: p.actos.filter((a) => !esMio(a)).length,
      posibles,
      acumulados: abiertas.map((v) => ({ actividad: v.actividad, desde: v.desde, hasta: v.hasta, total: v.total, umbral: v.umbral, actos: v.actos.length })),
      alertas,
      riesgo: evaluaciones.get(p.clave) || null,
      historialRiesgo: await historialDe(p),
    });
  } catch (e) {
    console.error('Consolidado detalle:', e);
    res.status(500).json({ message: 'Error al consultar el cliente.' });
  }
});

router.get('/alertas', async (req, res) => {
  try {
    const { visibles } = await preparar(req);
    const filtro = { persona: { $in: visibles.map((p) => p.clave) } };
    if (req.query.estado) filtro.estado = String(req.query.estado);
    res.json(await AlertaCliente.find(filtro).sort({ createdAt: -1 }).limit(300).lean());
  } catch (e) {
    console.error('Alertas:', e);
    res.status(500).json({ message: 'Error al consultar las alertas.' });
  }
});

router.post('/alertas/:id/atender', async (req, res) => {
  try {
    const accion = String(req.body?.accion || '');
    const nota = String(req.body?.nota || '').trim();
    if (!['ATENDIDA', 'DESCARTADA'].includes(accion)) return res.status(400).json({ message: 'Acción inválida.' });
    if (!nota) return res.status(400).json({ message: 'Escriba qué se revisó o por qué se descarta.' });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Alerta no encontrada.' });

    const { visibles } = await preparar(req);
    const alerta = await AlertaCliente.findById(req.params.id);
    const persona = alerta && visibles.find((p) => p.clave === alerta.persona);
    if (!persona) return res.status(404).json({ message: 'Alerta no encontrada.' });
    if (alerta.estado !== 'ABIERTA') return res.status(409).json({ message: 'La alerta ya no está abierta.' });
    if (alerta.tipo === 'EFECTIVO_PROHIBIDO' && accion !== 'ATENDIDA') {
      return res.status(400).json({ message: 'No se descarta: si el dato está mal, corrija el pago en la escritura.' });
    }
    if (alerta.tipo === 'EVALUACION_RIESGO') {
      if (accion !== 'ATENDIDA') return res.status(400).json({ message: 'La reevaluación no se puede descartar.' });
      await registrarReevaluacion(persona, req.user?.nombre || '', nota);
    }
    const confirmada = alerta.tipo === 'COINCIDENCIA_LISTA' && accion === 'ATENDIDA';
    if (confirmada) await confirmarEnExpediente(persona, alerta, req.user, nota);

    alerta.estado = accion;
    alerta.historial.push({ usuario: req.user?.nombre || '', accion, nota });
    await alerta.save();
    await registrar(req, {
      accion: 'ATENDER_ALERTA', entidad: 'AlertaCliente', entidadId: alerta._id,
      detalle: `${accion === 'ATENDIDA' ? 'Atendió' : 'Descartó'} una alerta de ${alerta.nombre}`,
    });
    if (confirmada) await sincronizarAlertas(); // el grado de riesgo cambia de inmediato
    res.json(alerta);
  } catch (e) {
    console.error('Atender alerta:', e);
    res.status(500).json({ message: 'Error al atender la alerta.' });
  }
});

// Acumulación alcanzada: deja las escrituras como avisos pendientes en PLD.
router.post('/alertas/:id/generar-avisos', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Alerta no encontrada.' });
    const { visibles } = await preparar(req);
    const alerta = await AlertaCliente.findById(req.params.id);
    if (!alerta || !visibles.some((p) => p.clave === alerta.persona)) return res.status(404).json({ message: 'Alerta no encontrada.' });
    if (alerta.tipo !== 'ACUMULACION') return res.status(400).json({ message: 'Solo aplica a alertas de acumulación.' });
    if (alerta.estado !== 'ABIERTA') return res.status(409).json({ message: 'La alerta ya no está abierta.' });

    const numeros = [...alerta.actos].filter((k) => k.startsWith('E:')).map((k) => Number(k.slice(2)));
    const escrituras = await Escritura.find({ numeroControl: { $in: numeros } }).select('numeroControl fecha').lean();
    if (!escrituras.length) return res.status(409).json({ message: 'No se encontraron las escrituras de la alerta.' });
    const ultima = new Date(Math.max(...escrituras.map((e) => new Date(e.fecha).getTime())));
    const usuario = req.user?.nombre || 'sistema';
    const nota = `Aviso por acumulación (art. 24 Bis 1): escrituras ${numeros.join(', ')} de ${alerta.nombre} suman $${Number(alerta.monto).toLocaleString('es-MX')} MXN.`;

    const generados = [];
    const sinCambio = [];
    for (const numero of numeros) {
      const r = await marcarPorAcumulacion(numero, {
        alertaId: String(alerta._id), total: alerta.monto, umbral: alerta.umbral,
        fechaVencimiento: calcularFechaVencimiento(ultima), nota, usuario,
      });
      if (r.generado) generados.push(numero);
      else sinCambio.push({ numero, estado: r.estado });
    }

    const detalle = [
      generados.length && `Avisos pendientes en PLD: ${generados.join(', ')}`,
      sinCambio.length && `sin cambio: ${sinCambio.map((x) => `${x.numero} (${x.estado})`).join(', ')}`,
    ].filter(Boolean).join('; ');
    alerta.estado = 'ATENDIDA';
    alerta.historial.push({ usuario, accion: 'ATENDIDA', nota: detalle });
    await alerta.save();
    await registrar(req, {
      accion: 'AVISOS_POR_ACUMULACION', entidad: 'AlertaCliente', entidadId: alerta._id,
      detalle: `${alerta.nombre}. ${detalle}`,
    });
    res.json({ generados, sinCambio });
  } catch (e) {
    console.error('Avisos por acumulación:', e);
    res.status(500).json({ message: 'Error al generar los avisos pendientes.' });
  }
});

// Configuración del modelo de riesgo por cliente (solo administrador).
const soloAdmin = (req, res, next) => (rolDe(req.user) === 'ADMIN' ? next() : res.status(403).json({ message: 'Solo el administrador.' }));
const vigente = async () => ({ ...configInicial(), ...(await ModeloRiesgoConfig.findOne().sort({ version: -1 }).lean()) });

router.get('/modelo', soloAdmin, async (req, res) => {
  try {
    const { personas, evaluaciones } = await preparar(req);
    const resumenGrados = { total: 0, BAJO: 0, MEDIO: 0, ALTO: 0, incompletos: 0 };
    for (const p of personas) {
      if (!p.registros?.length) continue;
      const r = evaluaciones.get(p.clave);
      resumenGrados.total += 1;
      if (r.grado) resumenGrados[r.grado] += 1;
      if (!r.completo) resumenGrados.incompletos += 1;
    }
    res.json({ config: await vigente(), factores: FACTORES, resumen: resumenGrados });
  } catch (e) {
    console.error('Modelo de riesgo:', e);
    res.status(500).json({ message: 'Error al consultar el modelo.' });
  }
});

router.put('/modelo', soloAdmin, async (req, res) => {
  try {
    const { config, error } = leerConfig(req.body);
    if (error) return res.status(400).json({ message: error });
    const version = ((await ModeloRiesgoConfig.findOne().sort({ version: -1 }).lean())?.version || 0) + 1;
    await ModeloRiesgoConfig.create({ ...config, version, guardadoPor: req.user?.nombre || '' });
    await registrar(req, { accion: 'CAMBIAR_MODELO_RIESGO', entidad: 'ModeloRiesgoConfig', entidadId: version, detalle: `Modelo de riesgo por cliente, versión ${version}` });
    await sincronizarAlertas();
    res.json({ ok: true, version });
  } catch (e) {
    console.error('Modelo de riesgo guardar:', e);
    res.status(500).json({ message: 'Error al guardar el modelo.' });
  }
});

module.exports = router;
