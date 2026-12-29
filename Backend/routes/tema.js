// Backend/routes/tema.js
// Colores del sistema. Leerlo es público (la pantalla de inicio de sesión
// también los usa); cambiarlo, solo ADMIN.
const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const Ajuste = require('../models/Ajuste');
const { registrar } = require('../utils/bitacora');
const { TEMAS, temaActual } = require('../utils/tema');

router.get('/', async (req, res) => {
  res.json({ tema: await temaActual() });
});

router.put('/', auth, async (req, res) => {
  if (String(req.user?.role || req.user?.rol || '').toUpperCase() !== 'ADMIN') {
    return res.status(403).json({ ok: false, msg: 'Solo un administrador puede cambiar los colores' });
  }
  const tema = String(req.body?.tema || '');
  if (!TEMAS[tema]) return res.status(400).json({ ok: false, msg: 'Color no reconocido' });
  try {
    await Ajuste.findOneAndUpdate({ clave: 'tema' }, { valor: tema }, { upsert: true });
    req.app.get('io')?.emit('app:tema', { tema });
    await registrar(req, { accion: 'CAMBIO_COLORES', entidad: 'Sistema', detalle: `Se cambiaron los colores del sistema a ${TEMAS[tema]}` });
    res.json({ ok: true, tema });
  } catch (err) {
    console.error('[tema]', err);
    res.status(500).json({ ok: false, msg: 'No se pudo guardar el cambio' });
  }
});

module.exports = router;
