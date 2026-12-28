// En palabras sencillas, por qué alguien está en cada lista oficial.
const SAT = {
  presunto: 'El SAT presume que emitió facturas sin tener personal, activos o capacidad para respaldarlas (operaciones que podrían ser inexistentes). Todavía puede desvirtuarlo.',
  definitivo: 'El SAT resolvió en definitiva que sus facturas amparan operaciones inexistentes (art. 69-B del CFF).',
  desvirtuado: 'El SAT lo había señalado, pero aclaró su situación ante el SAT (desvirtuó la presunción).',
  'sentencia favorable': 'El SAT lo había señalado, pero un tribunal le dio la razón.',
};
// programas de la lista de OFAC más comunes
const OFAC = [
  [/SDNT|ILLICIT-DRUGS|NARCO/i, 'narcotráfico'],
  [/SDGT|FTO|HOSTAGES/i, 'terrorismo'],
  [/TCO/i, 'delincuencia organizada transnacional'],
  [/CYBER/i, 'ataques informáticos'],
  [/NPWMD|DPRK|NK/i, 'armas de destrucción masiva o Corea del Norte'],
  [/RUSSIA|UKRAINE/i, 'sanciones relacionadas con Rusia y Ucrania'],
  [/IRAN|IFSR|IRGC/i, 'sanciones relacionadas con Irán'],
  [/CUBA/i, 'sanciones contra Cuba'],
  [/VENEZUELA/i, 'sanciones relacionadas con Venezuela'],
  [/GLOMAG|MAGNIT/i, 'corrupción o violaciones graves de derechos humanos'],
];

function motivoDe(entrada) {
  if (entrada.lista === 'SAT69B') return SAT[String(entrada.situacion || '').trim().toLowerCase()] || 'Aparece en el listado del art. 69-B del CFF.';
  if (entrada.lista === 'OFAC') {
    const programa = (entrada.datos || []).find((d) => d.nombre === 'Programa')?.valor || entrada.detalle || '';
    const temas = OFAC.filter(([re]) => re.test(programa)).map(([, t]) => t);
    return `El Departamento del Tesoro de Estados Unidos lo sanciona${temas.length ? ` por ${temas.join(' y ')}` : ''}. Es una sanción de Estados Unidos, no un bloqueo ordenado en México.`;
  }
  if (entrada.lista === 'ONU') return 'Está sancionado por el Consejo de Seguridad de las Naciones Unidas (lista consolidada: terrorismo, armas de destrucción masiva y conflictos armados).';
  if (entrada.lista === 'BLOQUEADOS') return 'Está en la Lista de Personas Bloqueadas de la UIF (Secretaría de Hacienda) que cargó la notaría.';
  if (entrada.lista === 'PEP') return 'Es persona políticamente expuesta según la lista que cargó la notaría. No es un bloqueo ni un delito: pide revisar con más cuidado.';
  return '';
}

module.exports = { motivoDe };
