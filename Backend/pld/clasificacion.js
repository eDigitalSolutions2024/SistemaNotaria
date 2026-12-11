'use strict';

// Clasificación de la actividad de un aviso: la automática por el nombre del
// trámite, o la que alguien fijó a mano (que se respeta mientras el trámite de
// la escritura no cambie).
const { detectarObligacion, calcularFechaVencimiento } = require('./detectorObligacion');
const { ACTIVIDADES_PLD, calcularUmbralPesos } = require('./umbrales');

const NO_APLICA = 'NO_APLICA';
const pesos = (n) => `$${Number(n).toLocaleString('es-MX')}`;

// Precio capturado en la escritura o avalúo, el mayor.
const montoDe = (escritura) => Math.max(escritura.pagoOperacion?.valor || 0, escritura.valorAvaluo || 0) || null;

const manualVigente = (escritura, aviso) => {
  const m = aviso?.clasificacionManual;
  return m?.inciso && m.tramite === String(escritura.tipoTramite || '') ? m : null;
};

function deteccionManual(escritura, { inciso, motivo }) {
  const fechaVencimiento = escritura.fecha ? calcularFechaVencimiento(escritura.fecha) : null;
  const actividad = ACTIVIDADES_PLD.find((a) => a.id === inciso);
  if (!actividad) {
    return {
      aplica: false, actividad: null, portal: undefined, tipoFEP: null, incisoLegal: null,
      fechaVencimiento, razon: `Marcado a mano como no vulnerable: ${motivo}`,
    };
  }
  const monto = montoDe(escritura);
  const umbral = actividad.requiereMonto ? calcularUmbralPesos(actividad.umbralUMAs) : null;
  const bajoUmbral = !!(umbral && monto && monto < umbral);
  return {
    aplica: !bajoUmbral, actividad, portal: actividad.portal, tipoFEP: actividad.tipoFEP, incisoLegal: actividad.id, fechaVencimiento,
    razon: `Clasificado a mano (inciso ${actividad.id}): ${motivo}`
      + (bajoUmbral ? `. El monto ${pesos(monto)} no alcanza el umbral de ${pesos(umbral)}.` : '')
      + (umbral && !monto ? '. Falta el monto para comparar con el umbral.' : ''),
  };
}

function deteccionDe(escritura, aviso) {
  const manual = manualVigente(escritura, aviso);
  if (manual) return deteccionManual(escritura, manual);
  return detectarObligacion({ ...escritura, monto: montoDe(escritura) });
}

// El motor de diagnóstico reconoce por el nombre del trámite: si se clasificó a
// mano, se le da el nombre que corresponde a esa actividad.
const NOMBRE_PARA_MOTOR = {
  a: 'Compraventa',
  b: 'Poder irrevocable',
  c_constitucion: 'Acta constitutiva',
  c_modificacion: 'Aumento de capital',
  c_fusion: 'Fusión',
  c_escision: 'Escisión',
  c_acciones: 'Compraventa de acciones',
  d: 'Constitución de fideicomiso traslativo de dominio',
  c_cesion: 'Cesión de derechos de fideicomisario',
  e: 'Contrato de mutuo',
};

function diagnosticar(escritura, aviso, evaluarEscritura) {
  const manual = manualVigente(escritura, aviso);
  if (!manual) return evaluarEscritura(escritura);
  const nombre = NOMBRE_PARA_MOTOR[manual.inciso];
  const base = evaluarEscritura({ ...escritura, tipoTramite: nombre || escritura.tipoTramite, valorAvaluo: montoDe(escritura) });
  if (nombre) return { ...base, motivo: `${aviso.justificacion || ''} ${base.motivo || ''}`.trim() };
  return {
    ...base, aplicaPLD: false, motivo: aviso.justificacion, fundamentoLegal: null, actividadPLD: null,
    umbral: null, documentosRequeridos: [], datosFaltantes: [], advertencias: [], acciones: [],
  };
}

module.exports = { NO_APLICA, montoDe, manualVigente, deteccionManual, deteccionDe, diagnosticar };
