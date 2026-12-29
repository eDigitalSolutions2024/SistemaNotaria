// Backend/utils/bitacoraCambios.js
// Detalle fino de la bitácora: mientras se atiende una petición que modifica algo, se
// anota qué registros cambiaron y cómo (antes → después). Debe cargarse antes que
// cualquier modelo. Regla de oro: nunca puede romper la operación que está observando.
const { AsyncLocalStorage } = require('async_hooks');
const mongoose = require('mongoose');

const contexto = new AsyncLocalStorage();
const MAX = 60; // renglones de cambios por movimiento

// Lo que el sistema recalcula o sincroniza solo: no es algo que haya hecho la persona.
const SIN_SEGUIR = new Set(['Bitacora', 'OutlookEvento', 'OutlookSync', 'OutlookConexion', 'AlertaCliente', 'EntradaLista', 'ListaOficial', 'Counter', 'Contador']);
const SECRETO = /pass|contrase|token|secret|hash|salt/i;
const RUIDO = new Set(['_id', '__v', 'createdAt', 'updatedAt', 'historial', 'id']);

const texto = (v) => {
  if (v === undefined || v === null || v === '') return '';
  if (v instanceof Date) return v.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v === 'object') {
    if (v._bsontype) return String(v);
    return JSON.stringify(v, (k, x) => (SECRETO.test(k) ? '(oculto)' : RUIDO.has(k) ? undefined : x)).slice(0, 300);
  }
  return String(v).slice(0, 300);
};

// { "cargos.isr": "100", nombre: "ANA" }
const plano = (obj, prefijo = '', salida = {}) => {
  Object.entries(obj || {}).forEach(([k, v]) => {
    if (RUIDO.has(k)) return;
    const clave = prefijo ? `${prefijo}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && !v._bsontype && !Buffer.isBuffer(v)) plano(v, clave, salida);
    else salida[clave] = SECRETO.test(clave) ? (v ? '(oculto)' : '') : texto(v);
  });
  return salida;
};

function comparar(antes, despues) {
  const a = plano(antes);
  const d = plano(despues);
  return [...new Set([...Object.keys(a), ...Object.keys(d)])]
    .filter((k) => (a[k] || '') !== (d[k] || '') || (SECRETO.test(k) && texto(antes?.[k]) !== texto(despues?.[k])))
    .map((campo) => ({ campo, antes: a[campo] || '', despues: d[campo] || '' }));
}

function anotar(ctx, modelo, id, tipo, antes, despues) {
  if (ctx.cambios.length >= MAX) { ctx.recortado = true; return; }
  const lista = comparar(antes, despues);
  if (tipo === 'modificó' && !lista.length) return;
  const registro = id === undefined || id === null ? '' : String(id);
  lista.slice(0, MAX - ctx.cambios.length).forEach((c) => ctx.cambios.push({ modelo, registro, tipo, ...c }));
}

const activo = (modelo) => {
  const ctx = contexto.getStore();
  return ctx && modelo && !SIN_SEGUIR.has(modelo) ? ctx : null;
};
const seguro = async (fn) => { try { await fn(); } catch (e) { console.error('BITACORA CAMBIOS:', e.message); } };

function plugin(schema) {
  // altas y ediciones con documento.save() / Modelo.create()
  schema.post('init', function () {
    if (!this.$isSubdocument && activo(this.constructor.modelName)) this.$locals.original = this.toObject({ depopulate: true });
  });
  schema.pre('save', async function () {
    if (this.$isSubdocument) return;
    const ctx = activo(this.constructor.modelName);
    if (!ctx) return;
    await seguro(async () => {
      this.$locals.eraNuevo = this.isNew;
      if (!this.isNew && !this.$locals.original) this.$locals.original = await this.constructor.findById(this._id).lean();
    });
  });
  schema.post('save', function () {
    if (this.$isSubdocument) return;
    const ctx = activo(this.constructor.modelName);
    if (!ctx) return;
    seguro(() => {
      const ahora = this.toObject({ depopulate: true });
      anotar(ctx, this.constructor.modelName, this._id, this.$locals.eraNuevo ? 'creó' : 'modificó', this.$locals.eraNuevo ? {} : this.$locals.original, ahora);
      this.$locals.original = ahora;
      this.$locals.eraNuevo = false;
    });
  });

  // actualizaciones directas
  const CAMBIAN = ['updateOne', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'];
  schema.pre(CAMBIAN, { query: true, document: false }, async function () {
    if (!activo(this.model.modelName)) return;
    await seguro(async () => { this._antes = await this.model.findOne(this.getFilter()).lean(); });
  });
  schema.post(CAMBIAN, { query: true, document: false }, async function () {
    const ctx = activo(this.model.modelName);
    if (!ctx) return;
    await seguro(async () => {
      const filtro = this._antes ? { _id: this._antes._id } : this.getFilter();
      const despues = await this.model.findOne(filtro).lean();
      if (despues) anotar(ctx, this.model.modelName, despues._id, this._antes ? 'modificó' : 'creó', this._antes || {}, despues);
    });
  });
  schema.pre('updateMany', { query: true, document: false }, async function () {
    if (!activo(this.model.modelName)) return;
    await seguro(async () => { this._antes = await this.model.find(this.getFilter()).limit(20).lean(); });
  });
  schema.post('updateMany', { query: true, document: false }, async function () {
    const ctx = activo(this.model.modelName);
    if (!ctx || !this._antes) return;
    await seguro(async () => {
      for (const a of this._antes) anotar(ctx, this.model.modelName, a._id, 'modificó', a, await this.model.findById(a._id).lean());
    });
  });

  // borrados: se guarda completo lo que se borró
  schema.pre(['deleteOne', 'deleteMany', 'findOneAndDelete'], { query: true, document: false }, async function () {
    const ctx = activo(this.model.modelName);
    if (!ctx) return;
    await seguro(async () => {
      const q = this.model.find(this.getFilter());
      const docs = await (this.op === 'deleteMany' ? q.limit(20) : q.limit(1)).lean();
      docs.forEach((d) => anotar(ctx, this.model.modelName, d._id, 'eliminó', d, {}));
    });
  });
  schema.pre('deleteOne', { document: true, query: false }, function () {
    const ctx = activo(this.constructor.modelName);
    if (ctx) seguro(() => anotar(ctx, this.constructor.modelName, this._id, 'eliminó', this.toObject(), {}));
  });

  schema.post('insertMany', function (docs) {
    const ctx = activo(this.modelName);
    if (ctx) seguro(() => (Array.isArray(docs) ? docs : [docs]).forEach((d) => anotar(ctx, this.modelName, d._id, 'creó', {}, d.toObject ? d.toObject() : d)));
  });
}

mongoose.plugin(plugin);

// Lo que la persona mandó (sin contraseñas), por si la operación no dejó cambios que comparar.
function datosEnviados(req) {
  const enviados = Object.entries(plano(req.body || {})).filter(([, v]) => v !== '').slice(0, 40)
    .map(([campo, valor]) => ({ campo, valor }));
  const archivos = [...(Array.isArray(req.files) ? req.files : Object.values(req.files || {}).flat()), ...(req.file ? [req.file] : [])]
    .map((f) => Buffer.from(f.originalname || '', 'latin1').toString('utf8'));
  if (archivos.length) enviados.push({ campo: 'archivos', valor: archivos.join(', ').slice(0, 600) });
  return enviados;
}

module.exports = { contexto, datosEnviados, comparar };
