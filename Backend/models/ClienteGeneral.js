const mongoose = require('mongoose');

const clienteGeneralSchema = new mongoose.Schema({
  // Relación con el cliente de turnos
  clienteId: {
    type: Number,
    ref: 'Cliente',
    required: true,
  },

  // Expediente de identificación (Reglas LFPIORPI, Anexos 3, 4, 5, 6 y 8). Qué es
  // obligatorio se define en utils/expedienteIdentificacion.js; aquí no se usa
  // `required` para que los registros anteriores sigan siendo válidos.
  tipo_persona: { type: String, enum: ['FISICA', 'MORAL', 'FIDEICOMISO'], default: 'FISICA' },
  // Extranjeros: el residente sigue el Anexo 3 y el visitante el Anexo 5
  condicion_estancia: { type: String, enum: ['', 'RESIDENTE', 'VISITANTE'], default: '' },
  tiene_documento_migratorio: { type: Boolean, default: false },
  // Persona moral extranjera (Anexo 6)
  num_identificacion_fiscal: { type: String, default: '' },
  // Fideicomiso (Anexo 8): `denominacion` es la del fiduciario y `representante` el delegado fiduciario
  fideicomiso_numero: { type: String, default: '' },
  tipo_acto: { type: String, default: '' },

  // nombre_completo se compone a partir de los apellidos o la denominación
  nombre_completo: { type: String, required: true },
  nombres: { type: String, default: '' },
  primer_apellido: { type: String, default: '' },
  segundo_apellido: { type: String, default: '' },

  // Persona moral
  denominacion: { type: String, default: '' },
  fecha_constitucion: { type: Date, default: null },
  representante: {
    nombres: { type: String, default: '' },
    primer_apellido: { type: String, default: '' },
    segundo_apellido: { type: String, default: '' },
    fecha_nacimiento: { type: Date, default: null },
    rfc: { type: String, default: '' },
    curp: { type: String, default: '' },
    identificacion_nombre: { type: String, default: '' },
    identificacion_autoridad: { type: String, default: '' },
    identificacion_numero: { type: String, default: '' },
  },
  poderes_en_acta: { type: Boolean, default: false },

  lugar_nacimiento: { type: String, default: '' },
  lugar_nacimiento_estado: { type: String, default: '' },
  lugar_nacimiento_ciudad: { type: String, default: '' },
  pais_nacimiento: { type: String, default: '' },
  pais_nacionalidad: { type: String, default: '' },
  fecha_nacimiento: { type: Date, default: null },
  ocupacion: { type: String, default: '' }, // persona moral: actividad, giro u objeto social
  estado_civil: { type: String, default: '' },
  estado_civil_con_quien: { type: String, default: '' },
  estado_civil_lugar_fecha: { type: String, default: '' },
  estado_civil_regimen: { type: String, default: '' },

  // Domicilio. `domicilio` (calle y números) se compone de los desglosados.
  domicilio: { type: String, default: '' },
  calle: { type: String, default: '' },
  num_exterior: { type: String, default: '' },
  num_interior: { type: String, default: '' },
  colonia: { type: String, default: '' },
  municipio: { type: String, default: '' },
  ciudad: { type: String, default: '' },
  entidad_federativa: { type: String, default: '' },
  codigo_postal: { type: String, default: '' },
  pais_domicilio: { type: String, default: '' },
  // Solo para quien reside en el extranjero y además tiene domicilio en México
  domicilio_mexico: {
    calle: { type: String, default: '' },
    num_exterior: { type: String, default: '' },
    num_interior: { type: String, default: '' },
    colonia: { type: String, default: '' },
    municipio: { type: String, default: '' },
    ciudad: { type: String, default: '' },
    entidad_federativa: { type: String, default: '' },
    codigo_postal: { type: String, default: '' },
  },
  domicilio_coincide_id: { type: Boolean, default: false },

  rol: { type: String, enum: ['', 'Poderdante', 'Apoderado', 'Compareciente', 'Testigo'], default: '' },

  telefono_principal: { type: String, default: '' },
  telefono_secundario: { type: String, default: '' }, // opcional

  correo_electronico: { type: String, default: '' },
  curp: { type: String, default: '' },
  rfc: { type: String, default: '' },

  // Documento de identificación presentado
  identificacion_nombre: { type: String, default: '' },
  identificacion_autoridad: { type: String, default: '' },
  identificacion_numero: { type: String, default: '' },

  actua_como_apoderado: { type: Boolean, default: false },
  conoce_beneficiario_controlador: { type: String, enum: ['', 'SI', 'NO'], default: '' },

  // Beneficiario Controlador (art. 18 fr. III LFPIORPI; Reglas 12 fr. VII y 23 Quinquies)
  beneficiarios_controladores: [{
    nombres: { type: String, default: '' },
    primer_apellido: { type: String, default: '' },
    segundo_apellido: { type: String, default: '' },
    fecha_nacimiento: { type: Date, default: null },
    pais_nacimiento: { type: String, default: '' },
    pais_nacionalidad: { type: String, default: '' },
    curp: { type: String, default: '' },
    rfc: { type: String, default: '' },
    // persona moral: cómo se determinó
    criterio: { type: String, enum: ['', 'ACCIONES', 'CONTROL', 'ADMINISTRADOR'], default: '' },
    porcentaje: { type: Number, default: null, min: 0, max: 100 },
    // cliente persona física: mismos datos que un cliente
    ocupacion: { type: String, default: '' },
    calle: { type: String, default: '' },
    num_exterior: { type: String, default: '' },
    num_interior: { type: String, default: '' },
    colonia: { type: String, default: '' },
    municipio: { type: String, default: '' },
    ciudad: { type: String, default: '' },
    entidad_federativa: { type: String, default: '' },
    codigo_postal: { type: String, default: '' },
    pais_domicilio: { type: String, default: '' },
    telefono_principal: { type: String, default: '' },
    correo_electronico: { type: String, default: '' },
    identificacion_nombre: { type: String, default: '' },
    identificacion_autoridad: { type: String, default: '' },
    identificacion_numero: { type: String, default: '' },
  }],
  bc_procedimiento: { type: String, default: '' }, // cómo se identificó (persona moral)
  bc_excepcion: { type: String, enum: ['', 'BOLSA', 'DERECHO_PUBLICO'], default: '' },
  bc_clave_pizarra: { type: String, default: '' },

  // Monto máximo mensual que el cliente estima operar (art. 23 Ter 1)
  monto_mensual_estimado: { type: Number, default: null, min: 0 },
  actos_mensuales_estimados: { type: Number, default: null, min: 0 },
  origen_recursos: { type: String, default: '' },
  destino_recursos: { type: String, default: '' },

  // Grado de riesgo (a mano) y debida diligencia reforzada. Uso interno.
  proposito_relacion: { type: String, default: '' },
  pep_mexicana: { type: Boolean, default: false },
  pep_cargo: { type: String, default: '' },
  pep_ingresos: { type: String, default: '' },
  motivo_operar_mexico: { type: String, default: '' },
  riesgo_calculado: { type: mongoose.Schema.Types.Mixed, default: null }, // lo llena el modelo
  grado_riesgo: { type: String, enum: ['', 'BAJO', 'MEDIO', 'ALTO'], default: '' },
  justificacion_riesgo: { type: String, default: '' },
  pep_extranjera: { type: Boolean, default: false },
  consultas_listas: [{ _id: false, lista: String, fecha: String, resultado: String, notas: String }],
  riesgo_alto: {
    actividad_detalle: { type: String, default: '' },
    origen_recursos: { type: String, default: '' },
    destino_recursos: { type: String, default: '' },
    sin_familiares: { type: Boolean, default: false },
    familiares: [{ _id: false, nombre: String, parentesco: String, fecha_nacimiento: String, rfc: String }],
    vinculos: [{ _id: false, nombre: String, rfc: String, relacion: String }],
    accionistas: [{ _id: false, nombre: String, rfc: String, porcentaje: String }],
    se_fecha: { type: String, default: '' },
    se_resultado: { type: String, default: '' },
    // Art. 23 Ter 5: constancia para PEP con riesgo alto
    aprobacion_motivos: { type: String, default: '' },
    aprobacion_nombre: { type: String, default: '' },
    aprobacion_fecha: { type: String, default: '' },
  },

  // Último movimiento (el historial completo está en ExpedienteCambio)
  ultima_actualizacion: {
    fecha: { type: Date, default: null },
    usuario: { type: String, default: '' },
    motivo: { type: String, default: '' },
    detalle: { type: String, default: '' },
  },
  // Los expedientes no se borran (conservación de 10 años): se dan de baja
  dado_de_baja: { type: Boolean, default: false },
  baja: {
    fecha: { type: Date, default: null },
    usuario: { type: String, default: '' },
    motivo: { type: String, default: '' },
  },
}, {
  timestamps: true, // createdAt, updatedAt
});

// Para buscar rápido por cliente
clienteGeneralSchema.index({ clienteId: 1 });

// se conservan 10 años: no se borran
for (const op of ['deleteOne', 'deleteMany', 'findOneAndDelete']) {
  clienteGeneralSchema.pre(op, function () { throw new Error('Los expedientes de identificación no se pueden borrar.'); });
}

module.exports = mongoose.model('ClienteGeneral', clienteGeneralSchema);
