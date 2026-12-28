// Backend/routes/listas.js  (/api/listas)
// Listas oficiales (Fracc. V): estado, actualización, carga de archivos,
// búsqueda y aviso al capturar un acto. No es visible para recepción.
const express = require('express');
const multer = require('multer');
const router = express.Router();

const auth = require('../middleware/auth');
const ClienteGeneral = require('../models/ClienteGeneral');
const AlertaCliente = require('../models/AlertaCliente');
const ModeloRiesgoConfig = require('../models/ModeloRiesgoConfig');
const { paisesDeRiesgo } = require('../utils/paisesRiesgo');
const Beneficiario = require('../models/Beneficiario');
const { rolDe } = require('../utils/accesoExpediente');
const { registrar } = require('../utils/bitacora');
const { gradoDe } = require('../utils/riesgoCliente');
const { LISTAS, buscarTexto, cargarIndice, actualizarDescargas, importarArchivo, estado } = require('../utils/listas');
const { motivoDe } = require('../utils/listasMotivo');
const { alertasDeListas } = require('../utils/alertasListas');
const { sincronizarAlertas } = require('../utils/consolidado');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 1 } });

router.use(auth);
router.use((req, res, next) => {
  if (['ADMIN', 'ABOGADO', 'ASISTENTE'].includes(rolDe(req.user))) return next();
  return res.status(403).json({ message: 'Sin permiso.' });
});
const soloAdmin = (req, res, next) => (rolDe(req.user) === 'ADMIN' ? next() : res.status(403).json({ message: 'Solo el administrador.' }));

router.get('/', async (req, res) => {
  try {
    res.json(await estado());
  } catch (e) {
    console.error('Listas:', e);
    res.status(500).json({ message: 'Error al consultar las listas.' });
  }
});

router.post('/actualizar', soloAdmin, async (req, res) => {
  try {
    const resultados = await actualizarDescargas({ forzar: true, usuario: req.user?.nombre || '' });
    await sincronizarAlertas();
    await registrar(req, {
      accion: 'ACTUALIZAR_LISTAS', entidad: 'ListaOficial', entidadId: 'descargas',
      detalle: resultados.map((r) => `${r.lista}: ${r.error || `${r.total} nombres${r.cambio ? '' : ' (sin cambio)'}`}`).join('; '),
    });
    res.json(resultados);
  } catch (e) {
    console.error('Actualizar listas:', e);
    res.status(500).json({ message: 'Error al actualizar las listas.' });
  }
});

router.post('/:lista/archivo', soloAdmin, (req, res, next) => upload.single('archivo')(req, res, (err) => (
  err ? res.status(400).json({ message: 'No se pudo recibir el archivo (máximo 15 MB).' }) : next()
)), async (req, res) => {
  try {
    const lista = String(req.params.lista);
    if (!LISTAS[lista] || LISTAS[lista].urls) return res.status(400).json({ message: 'Esa lista no se carga por archivo.' });
    if (!req.file) return res.status(400).json({ message: 'Elija el archivo.' });
    const archivo = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    let version;
    try {
      version = await importarArchivo(lista, req.file.buffer, archivo, req.user?.nombre || '');
    } catch (e) {
      return res.status(400).json({ message: e.message });
    }
    await sincronizarAlertas();
    await registrar(req, {
      accion: 'CARGAR_LISTA', entidad: 'ListaOficial', entidadId: version._id,
      detalle: `${LISTAS[lista].nombre}: ${version.total} nombres desde ${archivo}`,
    });
    res.json({ total: version.total });
  } catch (e) {
    console.error('Cargar lista:', e);
    res.status(500).json({ message: 'Error al cargar la lista.' });
  }
});

router.get('/buscar', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 150);
    if (q.length < 3) return res.status(400).json({ message: 'Escriba al menos tres letras, o el RFC.' });
    const { total, resultados } = buscarTexto(await cargarIndice(), q);
    // constancia de que se consultó
    await registrar(req, { accion: 'BUSCAR_LISTAS', entidad: 'ListaOficial', entidadId: 'busqueda', detalle: `Buscó "${q}": ${total} resultado(s)` });
    const sinCargar = (await estado()).filter((l) => !l.total).map((l) => l.nombre);
    res.json({
      total,
      sinCargar,
      resultados: resultados.map(({ entrada: e, por }) => ({
        lista: LISTAS[e.lista]?.nombre || e.lista, nombre: e.nombre, alias: (e.alias || []).slice(0, 5),
        rfc: e.rfc || [], situacion: e.situacion, detalle: e.detalle, por, motivo: motivoDe(e), datos: e.datos || [],
      })),
    });
  } catch (e) {
    console.error('Buscar en listas:', e);
    res.status(500).json({ message: 'Error al buscar.' });
  }
});

// Lo que hay que saber antes de capturar un acto de este cliente. Se muestra
// aunque sea cliente de otro abogado: es una advertencia, no el expediente.
router.get('/aviso-cliente', async (req, res) => {
  try {
    const clienteId = Number(req.query.clienteId);
    if (!Number.isInteger(clienteId) || clienteId <= 0) return res.json({ motivos: [] });
    const registros = await ClienteGeneral.find({ clienteId, dado_de_baja: { $ne: true } }).lean();
    const motivos = [];
    if (registros.some((g) => gradoDe(g) === 'ALTO')) motivos.push('Cliente de grado de riesgo alto.');
    if (registros.some((g) => g.pep_extranjera)) motivos.push('Persona políticamente expuesta extranjera.');
    else if (registros.some((g) => g.pep_mexicana)) motivos.push('Persona políticamente expuesta mexicana.');

    const config = await ModeloRiesgoConfig.findOne().sort({ version: -1 }).select('paises').lean();
    for (const pais of paisesDeRiesgo(registros, config?.paises)) motivos.push(`Nacionalidad o residencia en país de riesgo: ${pais}.`);

    const confirmadas = new Set(registros.flatMap((g) => g.consultas_listas || [])
      .filter((c) => c.resultado === 'COINCIDENCIA').map((c) => LISTAS[c.lista]?.nombre || 'otra lista'));
    for (const lista of confirmadas) motivos.push(`Coincidencia confirmada en ${lista}.`);

    // búsqueda al momento, sin las que ya se descartaron o confirmaron
    const [indice, beneficiarios] = await Promise.all([
      cargarIndice(), Beneficiario.find({ clienteId, dado_de_baja: { $ne: true } }).select('clienteId nombre datos').lean(),
    ]);
    const nombre = String(req.query.nombre || '').slice(0, 150);
    const persona = {
      clave: '', nombre: registros[0]?.nombre_completo || nombre, rfc: registros[0]?.rfc, curp: registros[0]?.curp,
      registros: registros.length ? registros : [{ nombre_completo: nombre }], clienteIds: [clienteId],
    };
    const halladas = alertasDeListas(persona, indice, new Map([[clienteId, beneficiarios]]));
    const resueltas = halladas.length
      ? await AlertaCliente.find({ tipo: 'COINCIDENCIA_LISTA', estado: { $in: ['ATENDIDA', 'DESCARTADA'] }, 'coincidencia.clave': { $in: halladas.map((h) => h.coincidencia.clave) } }).lean()
      : [];
    const identidad = (c) => [c.lista, c.clave, c.situacion, c.sujeto].join('|').toUpperCase();
    const vistas = new Set(resueltas.map((a) => identidad(a.coincidencia)));
    for (const h of halladas) {
      if (vistas.has(identidad(h.coincidencia))) continue;
      motivos.push(`Posible coincidencia sin revisar: ${h.coincidencia.sujeto} en ${LISTAS[h.coincidencia.lista]?.nombre || h.coincidencia.lista} (por ${h.coincidencia.por}).`);
    }
    res.json({ motivos: [...new Set(motivos)].slice(0, 8) });
  } catch (e) {
    console.error('Aviso de cliente:', e);
    res.status(500).json({ message: 'Error al revisar al cliente.' });
  }
});

module.exports = router;
