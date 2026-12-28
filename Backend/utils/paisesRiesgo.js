// Backend/utils/paisesRiesgo.js
// Países y jurisdicciones de riesgo para el art. 23 Bis 4. Revisar después de
// cada plenaria del GAFI (febrero, junio y octubre) y de cada reforma a la LISR.

// GAFI, plenaria del 30-oct-2026 (fuentes: FinCEN y FIAU Malta)
const GAFI_LLAMADO_A_LA_ACCION = ['Irán', 'Corea del Norte', 'Myanmar', 'Birmania'];
const GAFI_MONITOREO = ['Angola', 'Bolivia', 'Bosnia y Herzegovina', 'Camerún', 'Haití', 'Irak', 'Iraq', 'Kenia', 'Laos', 'Líbano', 'Nepal',
  'Papúa Nueva Guinea', 'Sudán del Sur', 'Siria', 'Venezuela', 'Vietnam', 'Islas Vírgenes Británicas', 'Yemen'];

// LISR, artículo noveno transitorio, fracción XLII (texto vigente, última reforma DOF 13-11-2026)
const LISR_REGIMENES_PREFERENTES = ['Anguila', 'Antigua y Barbuda', 'Antillas Neerlandesas', 'Archipiélago de Svalbard', 'Aruba', 'Ascensión',
  'Barbados', 'Belice', 'Bermudas', 'Brunei', 'Brunei Darussalam', "Campione D'Italia", 'Dominica', 'Bahamas', 'Emiratos Árabes Unidos', 'Bahréin',
  'Kuwait', 'Qatar', 'Catar', 'Samoa', 'Samoa Occidental', 'Puerto Rico', 'Gibraltar', 'Granada', 'Groenlandia', 'Guam', 'Hong Kong', 'Islas Caimán',
  'Isla de Christmas', 'Isla de Norfolk', 'San Pedro y Miquelón', 'Isla de Man', 'Isla Qeshm', 'Islas Azores', 'Islas Canarias', 'Islas Cook',
  'Islas Cocos', 'Guernesey', 'Jersey', 'Alderney', 'Islas del Canal', 'Islas Malvinas', 'Islas Pacífico', 'Islas Salomón', 'Islas Turcas y Caicos',
  'Islas Vírgenes Británicas', 'Islas Vírgenes de Estados Unidos', 'Kiribati', 'Labuán', 'Macao', 'Madeira', 'Malta', 'Montserrat', 'Nevis',
  'Niue', 'Palau', 'Pitcairn', 'Polinesia Francesa', 'Andorra', 'Liechtenstein', 'Mónaco', 'Suazilandia', 'Esuatini', 'Tonga', 'Jordania',
  'Albania', 'Cabo Verde', 'Costa Rica', 'Chipre', 'Yibuti', 'Guyana', 'Honduras', 'Islas Marshall', 'Liberia', 'Maldivas', 'Mauricio', 'Nauru',
  'Panamá', 'Seychelles', 'Trinidad y Tobago', 'Túnez', 'Vanuatu', 'Uruguay', 'Sri Lanka', 'Samoa Americana', 'San Cristóbal y Nieves',
  'San Vicente y las Granadinas', 'Santa Elena', 'Santa Lucía', 'San Marino', 'Omán', 'Tokelau', 'Trieste', 'Tristán de Cunha', 'Tuvalu',
  'Zona Especial Canaria', 'Zona Libre Ostrava'];

const PAISES_RIESGO = [...new Set([...GAFI_LLAMADO_A_LA_ACCION, ...GAFI_MONITOREO, ...LISR_REGIMENES_PREFERENTES])];

const limpio = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

// Países de riesgo que aparecen como nacionalidad o residencia en los registros.
function paisesDeRiesgo(registros, paises = PAISES_RIESGO) {
  const lista = new Set(paises.map(limpio));
  return [...new Set((registros || []).flatMap((r) => [r.pais_nacionalidad, r.pais_domicilio]).filter((v) => v && lista.has(limpio(v))))];
}

module.exports = {
  paisesDeRiesgo,
  PAISES_RIESGO,
  PAISES_GAFI: [...GAFI_LLAMADO_A_LA_ACCION, ...GAFI_MONITOREO],
  PAISES_REGIMEN_PREFERENTE: LISR_REGIMENES_PREFERENTES,
};
