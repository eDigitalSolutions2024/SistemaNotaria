// pdf-templates/generarHTMLDatosGenerales.js
const fs = require('fs');
const path = require('path');
const { domicilioCompleto, esMoral, esFideicomiso } = require('../utils/expedienteIdentificacion');

// Pequeño helper para escapar caracteres especiales en HTML
function escapeHtml(text = '') {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Helper para formatear fecha sin desfase de zona horaria
function formatDate(date) {
  if (!date) return '';

  const d = new Date(date);

  // toISOString siempre es en UTC → "YYYY-MM-DDTHH:mm:ss.sssZ"
  const iso = d.toISOString().slice(0, 10); // "YYYY-MM-DD"
  const [anio, mes, dia] = iso.split('-');  // ["2000", "11", "02"]

  return `${dia}/${mes}/${anio}`;
}

/**
 * Recibe el objeto pdfData (de la ruta /pdf-data/:clienteId)
 * y devuelve un string HTML listo para que Puppeteer lo convierta en PDF.
 */
function generarHTMLDatosGenerales(pdfData) {
  const templatePath = path.join(__dirname, 'datosGenerales.html');
  let html = fs.readFileSync(templatePath, 'utf8');

  const { notaria, cliente, generales, generadoEl } = pdfData;

  // 🔹 Cargar logo en base64
  let logoSrc = '';
  try {
    const logoPath = path.join(__dirname, 'asstes', 'logo-n17.png'); // ajusta el nombre si usas otro
    if (fs.existsSync(logoPath)) {
      const imageBuffer = fs.readFileSync(logoPath);
      const base64Image = imageBuffer.toString('base64');
      // si tu logo es JPG, cambia image/png por image/jpeg
      logoSrc = `data:image/png;base64,${base64Image}`;
    }
  } catch (e) {
    console.error('No se pudo cargar el logo de la notaría:', e.message);
  }

  // 1) Armar texto de "tiene cita"
  const tieneCitaTexto = cliente.tieneCita ? 'Sí' : 'No';

  // 2) Bloques de personas
  const personas = generales?.personas || [];
  const fila = (etiqueta, valor) =>
    `<tr><th>${escapeHtml(etiqueta)}</th><td>${escapeHtml(valor || '')}</td></tr>`;
  const identificacion = (d) => [
    fila('Identificación', d.identificacion_nombre),
    fila('Autoridad que la emite', d.identificacion_autoridad),
    fila('Número de identificación', d.identificacion_numero),
  ];

  const filasFisica = (p) => [
    ...(p.primer_apellido
      ? [fila('Primer apellido', p.primer_apellido), fila('Segundo apellido', p.segundo_apellido), fila('Nombre(s)', p.nombres)]
      : [fila('Nombre completo', p.nombre_completo)]),
    fila('Fecha de nacimiento', formatDate(p.fecha_nacimiento)),
    fila('Lugar de nacimiento', p.lugar_nacimiento_display || p.lugar_nacimiento),
    fila('País de nacimiento', p.pais_nacimiento),
    fila('País de nacionalidad', p.pais_nacionalidad),
    fila('Actividad u ocupación', p.ocupacion),
    fila('Estado civil', p.estado_civil),
    ...(String(p.estado_civil || '').trim() === 'Casado/a'
      ? [fila('Con quién se casó', p.estado_civil_con_quien), fila('Lugar y fecha', p.estado_civil_lugar_fecha), fila('Régimen', p.estado_civil_regimen)]
      : []),
    fila('Domicilio', domicilioCompleto(p)),
    p.domicilio_mexico && p.domicilio_mexico.calle ? fila('Domicilio en México', domicilioCompleto({ ...p.domicilio_mexico, pais_domicilio: 'México' })) : '',
    fila('Teléfono principal', p.telefono_principal),
    fila('Teléfono secundario', p.telefono_secundario),
    fila('Correo electrónico', p.correo_electronico),
    fila('CURP', p.curp),
    fila('RFC', p.rfc),
    p.condicion_estancia ? fila('Condición de estancia en México', p.condicion_estancia === 'VISITANTE' ? 'Visitante' : 'Residente') : '',
    ...identificacion(p),
  ];

  const filasMoral = (p) => {
    const r = p.representante || {};
    if (esFideicomiso(p)) {
      return [
        fila('Fiduciario', p.denominacion),
        fila('Número o identificador del fideicomiso', p.fideicomiso_numero),
        fila('RFC del fideicomiso', p.rfc),
        fila('Teléfono', p.telefono_principal),
        fila('Correo electrónico', p.correo_electronico),
        fila('Delegado fiduciario o apoderado', [r.nombres, r.primer_apellido, r.segundo_apellido].filter(Boolean).join(' ')),
        fila('Fecha de nacimiento', formatDate(r.fecha_nacimiento)),
        fila('RFC', r.rfc),
        fila('CURP', r.curp),
        ...identificacion(r),
      ];
    }
    return [
      fila('Denominación o razón social', p.denominacion || p.nombre_completo),
      fila('Fecha de constitución', formatDate(p.fecha_constitucion)),
      fila('País de nacionalidad', p.pais_nacionalidad),
      fila('Actividad, giro u objeto social', p.ocupacion),
      fila('Domicilio', domicilioCompleto(p)),
      fila('Teléfono', p.telefono_principal),
      fila('Correo electrónico', p.correo_electronico),
      fila('RFC', p.rfc),
      p.num_identificacion_fiscal ? fila('Número de identificación fiscal extranjero', p.num_identificacion_fiscal) : '',
      fila('Representante o apoderado', [r.nombres, r.primer_apellido, r.segundo_apellido].filter(Boolean).join(' ')),
      fila('Fecha de nacimiento del representante', formatDate(r.fecha_nacimiento)),
      fila('RFC del representante', r.rfc),
      fila('CURP del representante', r.curp),
      ...identificacion(r),
    ];
  };

  // Constancia del Anexo 3, inciso b) numeral iv): se imprime, se firma y se
  // sube al expediente digital.
  const constanciaBC = (p) => {
    const marca = (v) => (p.conoce_beneficiario_controlador === v ? '[ X ]' : '[&nbsp;&nbsp;&nbsp;]');
    return `
        <div style="margin-top:12px; font-size:12px; page-break-inside:avoid;">
          <p><strong>Constancia sobre Beneficiario Controlador.</strong> La Notaría solicitó a quien suscribe que informe si tiene conocimiento de la existencia de un Beneficiario Controlador del acto u operación.</p>
          <p>${marca('SI')} Sí tengo conocimiento &nbsp;&nbsp;&nbsp; ${marca('NO')} No tengo conocimiento</p>
          <p style="margin-top:42px; text-align:center;">_______________________________________<br>${escapeHtml(p.nombre_completo)}<br>Firma &nbsp;·&nbsp; Fecha: ____ / ____ / ______</p>
        </div>`;
  };

  const CRITERIOS = { ACCIONES: '25 % o más del capital', CONTROL: 'Control por otros medios', ADMINISTRADOR: 'Administrador o alta dirección' };
  const bloqueBC = (p) => {
    const moral = esMoral(p);
    if (moral && p.bc_excepcion) {
      return `<p style="font-size:12px;"><strong>Beneficiario Controlador:</strong> no se recaba por excepción (${p.bc_excepcion === 'BOLSA' ? `cotiza en bolsa, clave ${escapeHtml(p.bc_clave_pizarra || 'pendiente')}` : 'persona moral de derecho público'}).</p>`;
    }
    if (!moral && p.conoce_beneficiario_controlador !== 'SI') return '';
    const lista = p.beneficiarios_controladores || [];
    if (!lista.length) return '<p style="font-size:12px;"><strong>Beneficiario Controlador:</strong> pendiente de captura.</p>';
    return lista.map((b, i) => `
        <h5 style="margin:12px 0 4px;">Beneficiario Controlador ${i + 1}</h5>
        <table class="info-table persona-table"><tbody>${[
          fila('Nombre', [b.nombres, b.primer_apellido, b.segundo_apellido].filter(Boolean).join(' ')),
          fila('Fecha de nacimiento', formatDate(b.fecha_nacimiento)),
          fila('País de nacionalidad', b.pais_nacionalidad),
          fila('CURP', b.curp),
          fila('RFC', b.rfc),
          ...(moral
            ? [fila('Criterio de identificación', CRITERIOS[b.criterio] || ''), b.porcentaje != null ? fila('Porcentaje', `${b.porcentaje} %`) : '']
            : [fila('País de nacimiento', b.pais_nacimiento), fila('Actividad u ocupación', b.ocupacion), fila('Domicilio', domicilioCompleto(b)),
              fila('Teléfono', b.telefono_principal), fila('Correo electrónico', b.correo_electronico), ...identificacion(b)]),
        ].join('')}</tbody></table>`).join('')
      + (moral && p.bc_procedimiento ? `<p style="font-size:12px;"><strong>Procedimiento de identificación:</strong> ${escapeHtml(p.bc_procedimiento)}</p>` : '');
  };

  const sol = pdfData.compareciente;
  const solicitanteHTML = !sol ? '' : '<article class="persona-block"><h4 class="persona-titulo">Quien solicita el instrumento</h4><table class="info-table persona-table"><tbody>' + [
    fila('Nombre', sol.nombre_completo), fila('Fecha de nacimiento', formatDate(sol.fecha_nacimiento)),
    fila('CURP', sol.curp), fila('RFC', sol.rfc), ...identificacion(sol),
  ].join('') + '</tbody></table></article>';

  const TIPOS_BENEF = { HEREDERO: 'Heredero', LEGATARIO: 'Legatario', FIDEICOMISARIO: 'Fideicomisario', OTRO: 'Otro' };
  const beneficiariosHTML = (pdfData.beneficiarios || []).map((b) => '<article class="persona-block"><h4 class="persona-titulo">Beneficiario (' + (TIPOS_BENEF[b.tipo_beneficiario] || 'Otro') + ')</h4><table class="info-table persona-table"><tbody>'
    + (b.presentado && b.datos
      ? (esMoral(b.datos) ? filasMoral(b.datos) : [fila('Nombre', b.nombre), ...filasFisica(b.datos)]).join('')
      : fila('Nombre', b.nombre) + fila('Estado', 'Pendiente de presentarse a ejercer sus derechos'))
    + '</tbody></table></article>').join('');

  const personasHTML = personas
    .map((persona) => `
      <article class="persona-block">
        <h4 class="persona-titulo">Persona ${persona.indice}${esFideicomiso(persona) ? ' (fideicomiso)' : esMoral(persona) ? ' (moral)' : ''}${persona.rol ? ` — ${escapeHtml(persona.rol)}` : ''}</h4>
        <table class="info-table persona-table">
          <tbody>
            ${[
              persona.tipo_acto ? fila('Tipo de acto u operación', persona.tipo_acto) : '',
              persona.rol ? fila('Rol en el trámite', persona.rol) : '',
              ...(esMoral(persona) ? filasMoral(persona) : filasFisica(persona)),
            ].join('')}
          </tbody>
        </table>
        ${bloqueBC(persona)}
        ${esMoral(persona) ? '' : constanciaBC(persona)}
      </article>
    `)
    .join('\n');

  // 3) Reemplazos básicos de placeholders
  html = html
    .replace('{{notaria.nombre}}', escapeHtml(notaria.nombre || ''))
    .replace('{{notaria.direccion}}', escapeHtml(notaria.direccion || ''))
    .replace('{{notaria.telefono}}', escapeHtml(notaria.telefono || ''))
    .replace('{{generadoEl}}', formatDate(generadoEl))

    .replace('{{cliente.id}}', escapeHtml(cliente.id))
    .replace('{{cliente.nombre}}', escapeHtml(cliente.nombre || ''))
    .replace('{{cliente.numero_telefono}}', escapeHtml(cliente.numero_telefono || ''))
    .replace('{{cliente.estado}}', escapeHtml(cliente.estado || ''))
    .replace('{{cliente.servicio}}', escapeHtml(cliente.servicio || ''))
    .replace('{{cliente.tieneCitaTexto}}', tieneCitaTexto)
    .replace('{{cliente.hora_llegada}}', formatDate(cliente.hora_llegada))

    .replace('{{generales.fechaRegistro}}', formatDate(generales.fechaRegistro))

    .replace('{{PERSONAS_BLOQUES}}', personasHTML + solicitanteHTML + beneficiariosHTML)
    .replace('{{LOGO_SRC}}', logoSrc || '');

  return html;
}

module.exports = generarHTMLDatosGenerales;
