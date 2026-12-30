const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const Abogado = require('../models/Abogado');
const ClienteGeneral = require('../models/ClienteGeneral');
const Cliente = require('../models/Cliente');
const { registradosRecientes, idsDeHoyConGenerales } = require('../utils/clientesRepetidos');
const Sala = require('../models/Sala');
const Escritura = require('../models/Escritura');
const Protocolito = require('../models/Protocolito');
const {
  validateRealClientName,
  validateRealClientNameSync,
  getAbogadoNameTokenSets,
} = require('../utils/clientNameValidation');
const auth = require('../middleware/auth');
const { registrar } = require('../utils/bitacora');
const { equipoDe } = require('../utils/equipo');
const { clientesVisibles } = require('../utils/accesoExpediente');
const { recibirCita } = require('../utils/reservasSalas');

function getRole(req) {
  return String(req.user?.role || req.user?.rol || '').toUpperCase();
}

function partesNombre(body = {}) {
  const limpio = (v) => String(v || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  return { nombres: limpio(body.nombres), primer_apellido: limpio(body.primer_apellido), segundo_apellido: limpio(body.segundo_apellido) };
}

function stripAccents(s = '') {
  return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Si ya hay alguien parecido registrado hoy, responde 409 y no registra. Con
// "motivoRepetido" (es otra persona u otro trámite) continúa y queda en bitácora.
async function frenarRepetido(req, res, nombre, esPresupuesto) {
  const existentes = await registradosRecientes(nombre, esPresupuesto);
  if (!existentes.length) return false;
  const motivo = String(req.body.motivoRepetido || '').trim();
  if (motivo.length >= 5) {
    await registrar(req, {
      accion: 'CLIENTE_REPETIDO', entidad: 'Cliente', entidadId: existentes[0].id,
      detalle: `Volvió a registrar a "${nombre}" (registrado hacía menos de una hora como #${existentes.map((c) => c.id).join(', #')}). Motivo: ${motivo}`,
    });
    return false;
  }
  const e = existentes[0];
  res.status(409).json({ code: 'CLIENTE_REPETIDO', mensaje: `Se registró hace menos de una hora como #${e.id}: ${e.nombre}.`, existentes });
  return true;
}

router.post('/', auth, async (req, res) => {
  try {
    const partes = partesNombre(req.body);
    const citaEventoId = String(req.body.citaEventoId || '').slice(0, 600);
    const citaSalaId = /^[a-f0-9]{24}$/i.test(req.body.citaSalaId || '') ? req.body.citaSalaId : null;
    // ⬇️ Compatibilidad de nombres + teléfono
    const nombre           = req.body.nombre;
    const tipoServicio     = req.body.tipoServicio ?? req.body.servicio ?? '';
    const tieneCita        = req.body.tieneCita;
    let   abogadoPreferido = req.body.abogadoPreferido ?? req.body.abogado_preferido ?? null;
    const numero_telefono  = req.body.numero_telefono ?? ''; // ← NUEVO

    // 🔒 Candado: ABOGADO/ASISTENTE solo pueden registrar clientes asignados
    // a sí mismos — lo que manden en el body para "abogado" se ignora y se
    // reemplaza por su propio ID. Solo RECEPCION/ADMIN pueden asignar a
    // otra persona (son quienes reparten trabajo entre el equipo).
    const rolCreador = getRole(req);
    if (rolCreador === 'ABOGADO' || rolCreador === 'ASISTENTE') {
      abogadoPreferido = req.user?.id != null ? Number(req.user.id) : null;
    }

// ✅ NUEVA REGLA: siempre debe venir abogado seleccionado
if (!abogadoPreferido) {
  return res.status(400).json({ mensaje: 'Debes seleccionar un abogado.' });
}

    const allowedServicios = new Set(['Asesoría', 'Trámite', 'Presupuesto']);
if (!allowedServicios.has(tipoServicio)) {
  return res.status(400).json({ mensaje: 'Tipo de servicio inválido.' });
}



    const vName = await validateRealClientName(nombre);
if (!vName.ok) {
  return res.status(400).json({ mensaje: vName.mensaje });
}
// si quieres guardar el nombre ya limpio:
const nombreFinal = vName.nombreLimpio;

    if (await frenarRepetido(req, res, nombreFinal, tipoServicio === 'Presupuesto')) return;

// ✅ CASO ESPECIAL: PRESUPUESTO
// - SÍ guarda abogado asignado (para mostrar nombre)
// - PERO NO lo marca ocupado
if (String(tipoServicio).toLowerCase() === 'presupuesto') {
  // Límite: el mismo usuario no puede registrar el mismo nombre más de 2 veces hoy
  const userId = getUserIdFromReq(req);
  const vecesHoy = await contarNombreHoyPorUsuario(nombreFinal, userId);
  if (vecesHoy >= 2) {
    return res.status(429).json({
      mensaje: 'Ya registraste este nombre de cliente 2 veces hoy. No es posible registrarlo de nuevo.',
      code: 'CLIENTE_NOMBRE_LIMITE',
    });
  }

  const ultimo = await Cliente.findOne().sort({ _id: -1 }).exec();
  const nuevoId = ultimo ? ultimo._id + 1 : 2001;

  // 1) Elegir abogado para mostrar (preferido si mandan uno, si no el primero por orden)
  let abogadoMostrar = null;

  if (abogadoPreferido) {
    abogadoMostrar = await Abogado.findOne({ _id: abogadoPreferido }); // 👈 sin filtro disponible
  }

  if (!abogadoMostrar) {
    abogadoMostrar = await Abogado.findOne().sort({ orden: 1 }); // 👈 el primero por orden
  }

  const nuevoCliente = new Cliente({
    _id: nuevoId,
    nombre: nombreFinal,
    ...partes,
    numero_telefono,
    servicio: tipoServicio,

    // presupuesto no ocupa flujo normal
    tieneCita: false,
    estado: 'Finalizado',
    en_espera: false,

    // ✅ guardar para que se vea el nombre en tabla
    abogado_asignado: abogadoMostrar ? abogadoMostrar._id : null,
    abogado_preferido: abogadoMostrar ? abogadoMostrar._id : null,

    accion: 'PRESUPUESTO',
    motivo: 'PRESUPUESTO',
    creadoPor: userId,
  });

  await nuevoCliente.save();

  const io = req.app.get('io');
  io.emit('clienteActualizado');

  await registrar(req, {
    accion: 'CREAR_CLIENTE',
    entidad: 'Cliente',
    entidadId: nuevoCliente._id,
    detalle: `Cliente "${nuevoCliente.nombre}" registrado (PRESUPUESTO)`,
  });

  return res.status(200).json({
    mensaje: 'Cliente registrado como PRESUPUESTO (no ocupa abogado)',
    cliente: nuevoCliente,
    abogado: abogadoMostrar ? { id: abogadoMostrar._id, nombre: abogadoMostrar.nombre } : null
  });
}





    console.log("Body recibido:", req.body);

    const ultimo = await Cliente.findOne().sort({ _id: -1 }).exec();
    const nuevoId = ultimo ? ultimo._id + 1 : 2001;

    let abogadoAsignado = null;

    // Si tiene cita y mandaron abogadoPreferido, se intenta asignar a ese abogado
    if (abogadoPreferido) {
      const abogado = await Abogado.findOne({ _id: abogadoPreferido, disponible: true });
      if (abogado) {
        abogadoAsignado = abogado;
        abogadoAsignado.disponible = false;
        abogadoAsignado.asignaciones += 1;
        abogadoAsignado.ubicacion = 'Sin sala'; // ✅ Inicializar ubicación
        await abogadoAsignado.save(); // ← no se toca
      } else {
        // Si el abogado no está disponible, el cliente queda en espera por ese abogado
        const nuevoCliente = new Cliente({
          _id: nuevoId,
          nombre: nombreFinal,
          ...partes,
          numero_telefono,                 // ← guarda teléfono
          servicio: tipoServicio,
          tieneCita,
          citaEventoId,
          salaElegida: citaSalaId || '',
          estado: 'En espera',
          en_espera: true,
          abogado_asignado: null,
          abogado_preferido: abogadoPreferido  // Se guarda el abogado aunque esté ocupado
        });

        await nuevoCliente.save();
        const abogadoNombre = await Abogado.findOne({ _id: abogadoPreferido });

        await registrar(req, {
          accion: 'CREAR_CLIENTE',
          entidad: 'Cliente',
          entidadId: nuevoCliente._id,
          detalle: `Cliente "${nuevoCliente.nombre}" en espera (abogado preferido ocupado)`,
        });

        return res.status(200).json({
          mensaje: `Cliente registrado en espera con el abogado ${abogadoNombre?.nombre || 'desconocido'}, que actualmente está ocupado.`,
          cliente: nuevoCliente,
          abogado: null
        });
      }
    }

    // Si no se asignó por preferencia, aplicar lógica automática
    /*if (!abogadoAsignado) {
      console.log("🔍 Abogado encontrado:", abogadoAsignado);
      abogadoAsignado = await Abogado.findOne({ disponible: true }).sort({ orden: 1 });

      if (abogadoAsignado) {
        abogadoAsignado.disponible = false;
        abogadoAsignado.asignaciones += 1;
        abogadoAsignado.ubicacion = 'Sin sala'; // ✅ Inicializar ubicación
        await abogadoAsignado.save(); // ← no se toca
      }
    }*/

    const nuevoCliente = new Cliente({
      _id: nuevoId,
      nombre: nombreFinal,
      ...partes,
      numero_telefono,                     // ← guarda teléfono
      servicio: tipoServicio,
      tieneCita,
      citaEventoId,
      salaElegida: citaSalaId || '',
      estado: abogadoAsignado ? 'Asignado' : 'En espera',
      en_espera: !abogadoAsignado,
      abogado_asignado: abogadoAsignado ? abogadoAsignado._id : null,
      abogado_preferido: abogadoPreferido || null
    });

    await nuevoCliente.save();

    // el abogado entra de una vez a la sala elegida (o a la apartada para la cita)
    const enSala = (tieneCita || citaSalaId) && abogadoAsignado
      ? await recibirCita({ abogado: abogadoAsignado, eventoId: citaEventoId, salaId: citaSalaId }).catch((e) => { console.error('Sala de la cita:', e); return {}; })
      : {};

    const io = req.app.get('io');
    io.emit('clienteActualizado');
    if (enSala.sala) io.emit('Sala Actualizada');

    await registrar(req, {
      accion: 'CREAR_CLIENTE',
      entidad: 'Cliente',
      entidadId: nuevoCliente._id,
      detalle: `Cliente "${nuevoCliente.nombre}" registrado — ${abogadoAsignado ? `asignado a "${abogadoAsignado.nombre}"` : 'en espera'}`,
    });

    res.status(200).json({
      mensaje: abogadoAsignado
        ? 'Cliente registrado y abogado asignado'
        : 'Cliente registrado en lista de espera',
      cliente: nuevoCliente,
      sala: enSala.sala || '',
      avisoSala: enSala.aviso || '',
      abogado: abogadoAsignado
        ? { id: abogadoAsignado._id, nombre: abogadoAsignado.nombre }
        : null
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({ mensaje: 'Error al registrar cliente' });
  }
});





// Clientes para Registrar/Consultar datos generales: abogados y asistentes
// reciben solo los de su equipo.
router.get('/mis-clientes', auth, async (req, res) => {
  try {
    const todos = await Cliente.find().sort({ _id: 1 }).lean();
    const visibles = await clientesVisibles(req.user, todos);
    res.json(await conNombreAbogado(visibles));
  } catch (error) {
    console.error(error);
    res.status(500).json({ mensaje: 'Error al obtener clientes' });
  }
});

//Regresa datos de clientes con abogados asignados
router.get('/', async (req, res) => {
  try {
    const clientes = await Cliente.find().sort({ _id: 1 }).lean();
    res.json(await conNombreAbogado(clientes));
  } catch (error) {
    console.error(error);
    res.status(500).json({ mensaje: 'Error al obtener clientes' });
  }
});

async function conNombreAbogado(clientes) {
    // acto anotado en sus datos generales: sirve para proponer el trámite al liberarlo
    const actos = await ClienteGeneral.find({ tipo_acto: { $ne: '' }, dado_de_baja: { $ne: true } }, { clienteId: 1, tipo_acto: 1 }).lean();
    const actoDe = new Map(actos.map(a => [String(a.clienteId), a.tipo_acto]));
    const abogados = await Abogado.find({}, { _id: 1, nombre: 1 });
    const mapaAbogados = {};
    abogados.forEach(ab => { mapaAbogados[ab._id] = ab.nombre; });

    const respuesta = clientes.map(cliente => {
      // un abogado asignado que ya no existe no cuenta (como hacía populate)
      const asignado = mapaAbogados[cliente.abogado_asignado] ? cliente.abogado_asignado : null;
      const abogadoNombre = mapaAbogados[asignado] ||
                            mapaAbogados[cliente.abogado_preferido] ||
                            "No asignado";

      return {
        id: cliente._id,
        nombre: cliente.nombre,
        nombres: cliente.nombres || '',
        primer_apellido: cliente.primer_apellido || '',
        segundo_apellido: cliente.segundo_apellido || '',
        numero_telefono: cliente.numero_telefono || '',  // ← NUEVO
        abogado: abogadoNombre,
        abogado_id: asignado || cliente.abogado_preferido || null,
        hora_llegada: cliente.hora_llegada,
        estado: cliente.estado,
        accion: cliente.accion || '',
        motivo: cliente.motivo || '',
        tipoActo: actoDe.get(String(cliente._id)) || '',
        servicio: cliente.servicio || '',
        tieneCita: cliente.tieneCita || false
      };
    });

    return respuesta;
}




// GET /api/clientes/search?q=alberto
router.get('/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json([]);

  // Regex seguro (escape de caracteres especiales)
  const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(safe, 'i');

  // El modelo Cliente no tiene un campo "abogado" (solo abogado_asignado /
  // abogado_preferido) — hay que resolver el nombre igual que en GET '/',
  // si no, cada cliente sale sin abogado y bloquea el guardado en
  // Escrituras/Protocolito (que lo exigen como obligatorio).
  const items = await Cliente.find({ nombre: re })
    .select('_id nombre abogado_asignado abogado_preferido servicio tieneCita hora_llegada accion motivo')
    .limit(10)
    .lean();

  const abogadoIds = [
    ...new Set(
      items.flatMap((c) => [c.abogado_asignado, c.abogado_preferido]).filter((id) => id != null)
    ),
  ];
  const abogados = abogadoIds.length
    ? await Abogado.find({ _id: { $in: abogadoIds } }, { _id: 1, nombre: 1 }).lean()
    : [];
  const mapaAbogados = {};
  abogados.forEach((a) => { mapaAbogados[a._id] = a.nombre; });

  const data = items.map((c) => ({
    id: c._id,
    nombre: c.nombre,
    servicio: c.servicio,
    tieneCita: c.tieneCita,
    hora_llegada: c.hora_llegada,
    accion: c.accion,
    motivo: c.motivo,
    abogado: mapaAbogados[c.abogado_asignado] || mapaAbogados[c.abogado_preferido] || 'No asignado',
  }));

  res.json(data);
});

// GET /clientes/by-servicio?servicio=Presupuesto
router.get('/by-servicio', auth, async (req, res) => {
  try {
    const servicio = String(req.query.servicio || '').trim();
    if (!servicio) return res.status(400).json({ mensaje: 'servicio requerido' });

    const allowedServicios = new Set(['Asesoría', 'Trámite', 'Presupuesto']);
    if (!allowedServicios.has(servicio)) {
      return res.status(400).json({ mensaje: 'servicio inválido' });
    }

    const filtro = { servicio };

    // 🔒 Candado: en el selector de clientes para Presupuesto, cada quien ve
    // solo los clientes asignados A ELLA/ÉL (abogado_asignado o
    // abogado_preferido) — no "quién lo creó", porque recepción crea y
    // asigna el cliente a un abogado distinto todo el tiempo. ADMIN ve todos.
    if (servicio === 'Presupuesto' && getRole(req) !== 'ADMIN') {
      const miId = Number(req.user?.id);
      if (Number.isFinite(miId)) {
        // Equipo = abogado jefe + sus asistentes: todos ven los clientes del equipo.
        const eq = await equipoDe(miId);
        const ids = eq.ids.length ? eq.ids : [miId];
        filtro.$or = [{ abogado_asignado: { $in: ids } }, { abogado_preferido: { $in: ids } }];
      } else {
        filtro._id = -1; // sin id de usuario válido, no debe ver nada
      }
    }

    const clientes = await Cliente.find(filtro)
      .select('_id nombre numero_telefono servicio')
      .sort({ _id: -1 })
      .lean();

    // 🔒 Saca del selector cualquier cliente cuyo nombre ya no pasaría el
    // candado actual (genérico, o nombre real de alguien del staff) — evita
    // que sigan reutilizando registros viejos creados antes de que existiera
    // esta validación (ej. "particular uno", "gabriela villalba").
    const abogadoTokenSets = await getAbogadoNameTokenSets();
    const clientesValidos = clientes.filter(
      c => validateRealClientNameSync(c.nombre, abogadoTokenSets).ok
    );

    res.json(
  clientesValidos.map(c => ({
    ...c,
    id: c._id, // ✅ alias para tu frontend
  }))
);
  } catch (e) {
    console.error(e);
    res.status(500).json({ mensaje: 'Error al filtrar clientes' });
  }
});


function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Extrae el identificador del usuario desde el JWT (si viene) o usa fallback
function getUserIdFromReq(req) {
  try {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    if (token) {
      const payload = jwt.verify(token, process.env.JWT_SECRET || 'dev_secret');
      return String(payload._id || payload.id || payload.nombre || payload.username || '');
    }
  } catch {}
  return String(req.body?.responsable || req.ip || 'anon');
}

// Cuenta cuántas veces el usuario ya registró ese mismo nombre normalizado hoy
async function contarNombreHoyPorUsuario(nombreFinal, userId) {
  const stripped = stripAccents(nombreFinal).toLowerCase().replace(/\s+/g, ' ').trim();
  const now = new Date();
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const end   = new Date(now); end.setHours(23, 59, 59, 999);

  // Busca candidatos del mismo usuario hoy cuyo primer token coincida (solo servicio Presupuesto)
  const firstToken = escapeRegex(stripped.split(' ')[0]);
  const candidatos = await Cliente.find({
    creadoPor: userId,
    servicio: 'Presupuesto',
    hora_llegada: { $gte: start, $lte: end },
    nombre: { $regex: new RegExp(firstToken, 'i') },
  }).lean();

  // Filtra en memoria normalizando acentos y mayúsculas
  return candidatos.filter(
    (c) => stripAccents(c.nombre || '').toLowerCase().replace(/\s+/g, ' ').trim() === stripped
  ).length;
}

router.post('/express-presupuesto', auth, async (req, res) => {
  try {
    const nombre = req.body.nombre?.trim();
    const numero_telefono = req.body.numero_telefono ?? '';

    if (!nombre) {
      return res.status(400).json({ mensaje: 'El nombre es obligatorio.' });
    }

    const vName = await validateRealClientName(nombre);
    if (!vName.ok) {
      return res.status(400).json({ mensaje: vName.mensaje });
    }

    const nombreFinal = vName.nombreLimpio;

    if (await frenarRepetido(req, res, nombreFinal, true)) return;

    // Límite: el mismo usuario no puede registrar el mismo nombre más de 2 veces hoy
    const userId = getUserIdFromReq(req);
    const vecesHoy = await contarNombreHoyPorUsuario(nombreFinal, userId);
    if (vecesHoy >= 2) {
      return res.status(429).json({
        mensaje: 'Ya registraste este nombre de cliente 2 veces hoy. No es posible registrarlo de nuevo.',
        code: 'CLIENTE_NOMBRE_LIMITE',
      });
    }

    const ultimo = await Cliente.findOne().sort({ _id: -1 }).exec();
    const nuevoId = ultimo ? ultimo._id + 1 : 2001;

    // 🔒 "Cliente express" siempre se asigna a quien tiene la sesión
    // iniciada — no hay selector de abogado en esta pantalla, así que nunca
    // debe caer a "el primero por orden" (eso asignaba todo a quien
    // estuviera primero en el catálogo, sin importar quién lo creó).
    const abogadoMostrar = await Abogado.findById(Number(req.user?.id)).lean();
    if (!abogadoMostrar) {
      return res.status(401).json({ mensaje: 'No se pudo identificar tu usuario. Vuelve a iniciar sesión.' });
    }

    const nuevoCliente = new Cliente({
      _id: nuevoId,
      nombre: nombreFinal,
      ...partesNombre(req.body),
      numero_telefono,
      servicio: 'Presupuesto',
      tieneCita: false,
      estado: 'Finalizado',
      en_espera: false,
      abogado_asignado: abogadoMostrar ? abogadoMostrar._id : null,
      abogado_preferido: abogadoMostrar ? abogadoMostrar._id : null,
      accion: 'PRESUPUESTO',
      motivo: 'PRESUPUESTO',
      creadoPor: userId,
    });

    await nuevoCliente.save();

    await registrar(req, {
      accion: 'CREAR_CLIENTE', entidad: 'Cliente', entidadId: nuevoCliente._id,
      detalle: `Cliente "${nuevoCliente.nombre}" registrado desde presupuesto exprés`,
    });

    const io = req.app.get('io');
    io.emit('clienteActualizado');

    return res.status(201).json(nuevoCliente);
  } catch (error) {
    console.error(error);
    res.status(500).json({ mensaje: 'Error al crear cliente express de presupuesto' });
  }
});


// Clientes de hoy que ya tienen datos generales (para marcarlos al elegir cliente)
router.get('/hoy-generales', auth, async (req, res) => {
  try {
    res.json(await idsDeHoyConGenerales());
  } catch (error) {
    console.error(error);
    res.status(500).json({ mensaje: 'Error al consultar generales de hoy' });
  }
});

// PUT /clientes/:id — el administrador corrige un cliente mal registrado (nombre y teléfono).
// El nombre nuevo se pasa también a sus escrituras y protocolitos, para que no queden desligados.
router.put('/:id', auth, async (req, res) => {
  try {
    if (getRole(req) !== 'ADMIN') return res.status(403).json({ mensaje: 'Solo el administrador puede editar clientes.' });
    const id = Number(req.params.id);
    const cliente = Number.isFinite(id) ? await Cliente.findById(id) : null;
    if (!cliente) return res.status(404).json({ mensaje: 'Cliente no encontrado.' });

    const antes = { nombre: cliente.nombre, telefono: cliente.numero_telefono || '' };
    const partes = partesNombre(req.body);
    const escrito = [partes.nombres, partes.primer_apellido, partes.segundo_apellido].filter(Boolean).join(' ')
      || String(req.body.nombre || '').trim().replace(/\s+/g, ' ');
    const cambiaNombre = escrito !== antes.nombre;
    if (cambiaNombre) {
      const v = await validateRealClientName(escrito);
      if (!v.ok) return res.status(400).json({ mensaje: v.mensaje });
      cliente.nombre = v.nombreLimpio;
    }
    Object.assign(cliente, partes);
    cliente.numero_telefono = String(req.body.numero_telefono ?? antes.telefono).trim().slice(0, 20);

    if (cambiaNombre) {
      const exacto = new RegExp(`^${String(antes.nombre).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
      // los trámites antiguos sin número de cliente solo se reconocen por el nombre:
      // se ligan si nadie más se llama igual
      const unico = (await Cliente.countDocuments({ nombre: exacto })) === 1;
      for (const Modelo of [Escritura, Protocolito]) {
        if (unico) await Modelo.updateMany({ clienteId: null, cliente: exacto }, { $set: { clienteId: id } }, { timestamps: false });
        // los que guardaron el número de cliente en lugar del nombre se dejan así
        await Modelo.updateMany({ clienteId: id, cliente: { $ne: String(id) } }, { $set: { cliente: cliente.nombre } }, { timestamps: false });
      }
    }
    await cliente.save();

    await registrar(req, {
      accion: 'EDITAR_CLIENTE', entidad: 'Cliente', entidadId: id, clienteId: id,
      detalle: `Editó al cliente #${id}: "${antes.nombre}" (tel. ${antes.telefono || '—'}) → "${cliente.nombre}" (tel. ${cliente.numero_telefono || '—'})`,
    });
    req.app.get('io')?.emit('clienteActualizado');
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ mensaje: 'Error al editar el cliente' });
  }
});

// GET /clientes/:id  (trae un cliente por _id numérico)
router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ mensaje: 'ID inválido' });

    const c = await Cliente.findById(id).lean();
    if (!c) return res.status(404).json({ mensaje: 'Cliente no encontrado' });

    res.json(c);
  } catch (e) {
    console.error(e);
    res.status(500).json({ mensaje: 'Error al obtener cliente' });
  }
});





module.exports = router;