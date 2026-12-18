// Backend/routes/auth.js
const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const Abogado = require('../models/Abogado');
const { registrar } = require('../utils/bitacora');

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { user, password } = req.body || {};
    if (!user || !password) {
      return res.status(400).json({ mensaje: 'Usuario y contraseña son obligatorios' });
    }

    let abogado = null;

    // Si el user son solo dígitos, lo tratamos como _id numérico
    if (/^\d+$/.test(String(user))) {
      abogado = await Abogado.findById(Number(user)).select('+passwordHash');
    }

    // Como respaldo, intenta por nombre exacto
    if (!abogado) {
      abogado = await Abogado.findOne({ nombre: user }).select('+passwordHash');
    }

    if (!abogado) {
      await registrar(req, {
        accion: 'LOGIN_FALLIDO',
        entidad: 'Abogado',
        detalle: `Usuario no encontrado: "${user}"`,
        usuarioIdOverride: null,
        usuarioNombreOverride: String(user),
      });
      return res.status(404).json({ mensaje: 'Usuario no encontrado' });
    }

    // justo antes de validatePassword
console.log('[LOGIN] body:', { user, hasPwd: !!password, len: password?.length, env: process.env.NODE_ENV });

if (/^\d+$/.test(String(user))) {
  console.log('[LOGIN] intento por _id numérico:', user);
}

if (!abogado) console.log('[LOGIN] fallback por nombre:', user);
if (abogado) console.log('[LOGIN] candidato:', {
  _id: String(abogado._id),
  nombre: abogado.nombre,
  usuario: abogado.usuario,
  numero: abogado.numero,
});
    const ok = await abogado.validatePassword(password);
    if (!ok) {
      await registrar(req, {
        accion: 'LOGIN_FALLIDO',
        entidad: 'Abogado',
        entidadId: abogado._id,
        detalle: `Contraseña incorrecta para "${abogado.nombre}"`,
        usuarioIdOverride: abogado._id,
        usuarioNombreOverride: abogado.nombre,
      });
      return res.status(401).json({ mensaje: 'Credenciales inválidas' });
    }

    const payload = {
      id: abogado._id,
      role: abogado.role,
      nombre: abogado.nombre,
      permisosEspeciales: abogado.permisosEspeciales || {},
    };
    const token = jwt.sign(
      payload,
      process.env.JWT_SECRET || 'dev_secret',
      { expiresIn: process.env.JWT_EXPIRES || process.env.JWT_EXPIRES_IN || '1h' }
    );

    await registrar(req, {
      accion: 'LOGIN_OK',
      entidad: 'Abogado',
      entidadId: abogado._id,
      detalle: `Inicio de sesión de "${abogado.nombre}"`,
      usuarioIdOverride: abogado._id,
      usuarioNombreOverride: abogado.nombre,
    });

    return res.json({ token, user: payload });
  } catch (err) {
    return res.status(500).json({ mensaje: 'Error en login', error: err.message });
  }
});

// GET /api/auth/me (protegida)
const requireAuth = require('../middleware/auth');
router.get('/me', requireAuth, async (req, res) => {
  const a = await Abogado.findById(req.user.id).lean();
  if (!a) return res.status(404).json({ mensaje: 'Usuario no encontrado' });
  res.json({ id: a._id, nombre: a.nombre, role: a.role, permisosEspeciales: a.permisosEspeciales || {} });
});

module.exports = router;
