// pdf-templates/manualSistema.js
//
// Manual de usuario de TODO el sistema (todos los módulos), generado en
// HTML para que routes/manual.js lo convierta a PDF con Puppeteer — mismo
// patrón que pdf-templates/manualPLD.js. Contenido estático, no depende de
// ningún registro de la base de datos.
//
// A propósito NO importa nada de manualPLD.js: son archivos hermanos que
// duplican su CSS/helpers a propósito (ver nota de diseño en ese archivo)
// para no arriesgar el manual del módulo PLD, que ya está en uso, al tocar
// código compartido. Si algún día se vuelve a tocar manualPLD.js conviene
// extraer esto a un helper común — hoy no.
//
// El módulo de Expedientes PLD está oculto en el menú (MOSTRAR_EXPEDIENTES_PLD),
// por eso no tiene capítulo; su manual aparte es manualPLD.js.
const fs = require('fs');
const path = require('path');

function cargarLogoBase64() {
  try {
    const logoPath = path.join(__dirname, 'asstes', 'logo-n17.png');
    if (fs.existsSync(logoPath)) {
      return `data:image/png;base64,${fs.readFileSync(logoPath).toString('base64')}`;
    }
  } catch (e) {
    console.error('No se pudo cargar el logo para el manual del sistema:', e.message);
  }
  return '';
}

// Capturas reales del sistema en ejecución — viven en
// pdf-templates/asstes/manual-sistema/ (ver LEEME.txt en esa carpeta para
// el nombre exacto que espera cada una). Mientras no exista el archivo,
// figura() dibuja un recuadro de "captura pendiente" en su lugar, para que
// el manual sea útil y completo aun sin las imágenes todavía.
function cargarFiguraBase64(nombreArchivo) {
  try {
    const imgPath = path.join(__dirname, 'asstes', 'manual-sistema', nombreArchivo);
    if (fs.existsSync(imgPath)) {
      const ext = path.extname(nombreArchivo).toLowerCase() === '.png' ? 'png' : 'jpeg';
      return `data:image/${ext};base64,${fs.readFileSync(imgPath).toString('base64')}`;
    }
  } catch (e) {
    console.error(`No se pudo cargar la captura "${nombreArchivo}" del manual del sistema:`, e.message);
  }
  return '';
}

function figura(nombreArchivo, numero, titulo) {
  const src = cargarFiguraBase64(nombreArchivo);
  if (!src) {
    return `
    <div class="figura figura-pendiente">
      <div class="figura-pendiente-caja">
        <span>Captura pendiente</span>
      </div>
      <figcaption><strong>Figura ${numero}.</strong> ${titulo}</figcaption>
    </div>`;
  }
  return `
    <figure class="figura">
      <img src="${src}" alt="${titulo}" />
      <figcaption><strong>Figura ${numero}.</strong> ${titulo}</figcaption>
    </figure>`;
}

const CALLOUT_META = {
  nota:        { etiqueta: 'Nota',        icono: 'i' },
  consejo:     { etiqueta: 'Consejo',     icono: '✓' },
  advertencia: { etiqueta: 'Advertencia', icono: '!' },
  importante:  { etiqueta: 'Importante',  icono: '‼' },
};
function callout(tipo, html) {
  const meta = CALLOUT_META[tipo] || CALLOUT_META.nota;
  return `
    <div class="callout ${tipo}">
      <div class="callout-icono">${meta.icono}</div>
      <div class="callout-cuerpo">
        <div class="callout-etiqueta">${meta.etiqueta}</div>
        ${html}
      </div>
    </div>`;
}

function pasos(items) {
  const cuerpo = items.map((it, i) => `
      <div class="paso">
        <div class="num">${i + 1}</div>
        <div class="txt"><strong>${it.titulo}</strong>${it.detalle ? ` ${it.detalle}` : ''}</div>
      </div>`).join('');
  return `<div class="pasos">${cuerpo}</div>`;
}

function generarHTMLManualSistema() {
  const logoSrc = cargarLogoBase64();
  const fechaGenerado = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>Manual del Sistema Notarial</title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    font-size: 10.5pt;
    color: #1e293b;
    background: #ffffff;
  }
  h1, h2, h3, h4 { font-weight: 700; color: #0f172a; margin: 0; }
  p { margin: 0 0 3.5mm; line-height: 1.65; }
  li { line-height: 1.6; margin-bottom: 1.8mm; }
  ul, ol.normal { margin: 0 0 4mm 5.5mm; padding: 0; }
  a { color: #2563eb; }
  strong { color: #0f172a; }
  code {
    font-family: "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace;
    background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 3px;
    padding: 0.3mm 1.3mm; font-size: 92%; color: #0f172a;
  }

  /* ===== Portada ===== */
  .portada {
    min-height: 247mm;
    display: flex; flex-direction: column; justify-content: center;
  }
  .portada-logo { height: 90px; width: auto; align-self: center; margin: 0 auto 10mm; }
  .portada-eyebrow {
    font-size: 10pt; color: #2563eb; letter-spacing: 0.12em; text-transform: uppercase;
    font-weight: 700; margin-bottom: 5mm;
  }
  .portada-titulo { font-size: 30pt; line-height: 1.15; margin-bottom: 6mm; max-width: 140mm; }
  .portada-linea { width: 26mm; height: 3px; background: #2563eb; margin-bottom: 8mm; }
  .portada-subtitulo { font-size: 12.5pt; color: #475569; max-width: 130mm; line-height: 1.6; margin-bottom: 18mm; }
  .portada-meta { border-top: 1px solid #e2e8f0; padding-top: 5mm; font-size: 9.5pt; color: #94a3b8; }
  .portada-meta div { margin-bottom: 1mm; }
  .portada-alcance {
    margin-top: 10mm; padding: 5mm 6mm; background: #eff6ff; border: 1px solid #bfdbfe;
    border-radius: 6px; max-width: 140mm; font-size: 9.5pt; color: #1e3a8a; line-height: 1.55;
  }
  .portada-alcance strong { color: #1e3a8a; }

  /* ===== Índice ===== */
  .toc { page-break-before: always; }
  .toc-titulo { font-size: 20pt; margin-bottom: 3mm; }
  .toc-sub { font-size: 10.5pt; color: #64748b; margin-bottom: 10mm; }
  .toc-parte {
    font-size: 9pt; color: #2563eb; text-transform: uppercase; letter-spacing: 0.1em;
    font-weight: 700; margin: 7mm 0 2mm;
  }
  .toc { counter-reset: toc; }
  .toc ol { list-style: none; margin: 0; padding: 0; }
  .toc li {
    counter-increment: toc; padding: 2mm 0; font-size: 10.5pt;
    border-bottom: 1px dotted #e2e8f0; display: flex; gap: 2mm;
  }
  .toc li::before { content: counter(toc) "."; font-weight: 700; color: #2563eb; min-width: 6mm; }

  /* ===== Capítulos ===== */
  .chapter-eyebrow {
    font-size: 9pt; color: #2563eb; text-transform: uppercase; letter-spacing: 0.1em;
    font-weight: 700; margin-bottom: 2mm;
  }
  h1.chapter-title { font-size: 21pt; margin-bottom: 4mm; page-break-after: avoid; }
  .chapter-rule { border: none; border-top: 3px solid #2563eb; width: 22mm; margin: 0 0 8mm; }
  .chapter-intro { font-size: 11pt; color: #334155; }

  h2.section-title {
    font-size: 14pt; margin: 10mm 0 3.5mm; padding-bottom: 2mm;
    border-bottom: 1px solid #e2e8f0; page-break-after: avoid;
  }
  h3.subsection-title { font-size: 11.5pt; margin: 6mm 0 2.5mm; page-break-after: avoid; }
  h4.minititle { font-size: 10.5pt; margin: 4mm 0 1.5mm; color: #1e293b; page-break-after: avoid; }

  /* ===== Cajas de admonición ===== */
  .callout {
    display: flex; gap: 3mm; border-radius: 6px; padding: 4mm 5mm;
    margin: 4.5mm 0; page-break-inside: avoid; border: 1px solid;
  }
  .callout-icono {
    flex-shrink: 0; width: 6mm; height: 6mm; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-weight: 700; font-size: 9pt; color: #fff; margin-top: 0.3mm;
  }
  .callout-etiqueta { font-weight: 700; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 1mm; }
  .callout p:last-child { margin-bottom: 0; }
  .callout.nota { background: #eff6ff; border-color: #bfdbfe; }
  .callout.nota .callout-icono { background: #2563eb; }
  .callout.nota .callout-etiqueta { color: #1d4ed8; }
  .callout.consejo { background: #f0fdf4; border-color: #bbf7d0; }
  .callout.consejo .callout-icono { background: #16a34a; }
  .callout.consejo .callout-etiqueta { color: #15803d; }
  .callout.advertencia { background: #fffbeb; border-color: #fde68a; }
  .callout.advertencia .callout-icono { background: #d97706; }
  .callout.advertencia .callout-etiqueta { color: #b45309; }
  .callout.importante { background: #fef2f2; border-color: #fecaca; }
  .callout.importante .callout-icono { background: #dc2626; }
  .callout.importante .callout-etiqueta { color: #b91c1c; }

  /* ===== Tablas ===== */
  table.tabla { width: 100%; border-collapse: collapse; margin: 4mm 0 5mm; font-size: 9.5pt; }
  table.tabla th {
    text-align: left; font-weight: 700; color: #0f172a; padding: 2.3mm 3mm;
    border-bottom: 2px solid #cbd5e1; background: #f8fafc;
  }
  table.tabla td { padding: 2.3mm 3mm; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  table.tabla tr { page-break-inside: avoid; }
  table.tabla thead { display: table-header-group; }
  table.tabla tr:last-child td { border-bottom: none; }

  /* ===== Pasos numerados ===== */
  .pasos { margin: 4mm 0 5mm; }
  .paso { display: flex; gap: 3.5mm; margin-bottom: 3.5mm; page-break-inside: avoid; align-items: flex-start; }
  .paso .num {
    flex-shrink: 0; width: 7mm; height: 7mm; border-radius: 50%; background: #2563eb; color: #fff;
    display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 9.5pt;
  }
  .paso .txt { padding-top: 0.6mm; }
  .paso .txt strong { display: block; margin-bottom: 0.5mm; }

  /* ===== Figuras (capturas) ===== */
  .figura { margin: 5mm 0 6.5mm; page-break-inside: avoid; text-align: center; }
  .figura img {
    width: 100%; border: 1px solid #e2e8f0; border-radius: 6px;
    box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
  }
  .figura figcaption { font-size: 8.8pt; color: #64748b; margin-top: 2.5mm; text-align: left; line-height: 1.5; }
  .figura figcaption strong { color: #334155; }
  .figura-pendiente-caja {
    width: 100%; min-height: 28mm; border: 1.5px dashed #cbd5e1; border-radius: 6px;
    background: #f8fafc; display: flex; align-items: center; justify-content: center;
    color: #94a3b8; font-size: 9.5pt; font-weight: 600; letter-spacing: 0.03em;
  }

  /* ===== Chips de rol ===== */
  .chip { display: inline-block; padding: 0.6mm 2.6mm; border-radius: 10px; font-size: 8.3pt; font-weight: 700; color: #fff; white-space: nowrap; }
  .chip.azul { background: #2563eb; }
  .chip.verde { background: #16a34a; }
  .chip.naranja { background: #d97706; }
  .chip.gris { background: #64748b; }

  .footer-final { font-size: 8.5pt; color: #94a3b8; text-align: center; margin-top: 10mm; padding-top: 4mm; border-top: 1px solid #e2e8f0; }

  /* ===== Vista en pantalla (botón flotante) =====
     Todo lo de arriba está pensado para el PDF (hojas A4, "mm", saltos de
     página). routes/manual.js fuerza @media print al generar el PDF
     (page.emulateMediaType('print')), así que este bloque SOLO se ve en la
     vista previa embebida del navegador — nunca en el PDF descargado — y
     ahí reacomoda el mismo contenido como una página de documentación
     normal: ancho de lectura cómodo, centrado, sin la "hoja" de portada ni
     los saltos de página forzados. */
  @media screen {
    body { background: #eef1f6; }
    .portada, .toc, section.capitulo {
      max-width: 760px; margin-left: auto; margin-right: auto;
      padding-left: 36px; padding-right: 36px;
    }
    .portada {
      min-height: 0; padding-top: 48px; padding-bottom: 40px;
      border-bottom: 1px solid #e2e8f0; background: #ffffff;
    }
    .toc { page-break-before: auto; padding-top: 36px; padding-bottom: 8px; background: #ffffff; }
    section.capitulo { background: #ffffff; padding-top: 36px; padding-bottom: 8px; }
    section.capitulo + section.capitulo { border-top: 1px solid #e2e8f0; }
    .figura img { box-shadow: none; }
  }
</style>
</head>
<body>

<!-- ===================== PORTADA ===================== -->
<div class="portada">
  ${logoSrc ? `<img class="portada-logo" src="${logoSrc}" alt="Notaría 17" />` : ''}
  <div class="portada-eyebrow">Sistema Notarial · Notaría Pública No. 17</div>
  <h1 class="portada-titulo">Manual de Usuario del Sistema</h1>
  <div class="portada-linea"></div>
  <p class="portada-subtitulo">
    Guía completa de todos los módulos del sistema: qué hace cada pantalla, cómo se usa día a día y
    qué reglas (candados, permisos, validaciones) hay que conocer.
  </p>
  <div class="portada-alcance">
    <strong>Alcance de este manual:</strong> los módulos en uso del sistema, con sus reglas y candados.
  </div>
  <div class="portada-meta">
    <div>Versión 2.0</div>
    <div>Generado el ${fechaGenerado}</div>
    <div>Ciudad Juárez, Chihuahua</div>
  </div>
</div>

<!-- ===================== ÍNDICE ===================== -->
<div class="toc">
  <h2 class="toc-titulo">Contenido</h2>
  <p class="toc-sub">18 secciones organizadas en 6 partes.</p>

  <div class="toc-parte">Parte 1 — Empecemos</div>
  <ol start="1">
    <li>Bienvenida y cómo usar este manual</li>
  </ol>

  <div class="toc-parte">Parte 2 — Recepción y captura</div>
  <ol start="2">
    <li>Registrar Cliente</li>
    <li>Citas y salas</li>
    <li>Registrar y consultar Generales</li>
    <li>Registrar Abogado</li>
  </ol>

  <div class="toc-parte">Parte 3 — Expedientes y trámites</div>
  <ol start="6">
    <li>Protocolito</li>
    <li>Escrituras</li>
    <li>Validación de Poderes con Inteligencia Artificial</li>
    <li>Expedientes digitales</li>
    <li>Custodia de documentos</li>
  </ol>

  <div class="toc-parte">Parte 4 — Cobros y gestión</div>
  <ol start="11">
    <li>Presupuesto</li>
    <li>Recibos</li>
    <li>Gestiones especiales</li>
  </ol>

  <div class="toc-parte">Parte 5 — Cumplimiento</div>
  <ol start="14">
    <li>Consolidado y alertas</li>
    <li>Metodología de riesgos</li>
  </ol>

  <div class="toc-parte">Parte 6 — Organización, administración y referencia</div>
  <ol start="16">
    <li>Calendario y Anuncios</li>
    <li>Panel de administrador y bitácora</li>
    <li>Glosario</li>
  </ol>
</div>

<section class="capitulo" id="bienvenida">
  <div class="chapter-eyebrow">Parte 1 · Empecemos</div>
  <h1 class="chapter-title">1. Bienvenida y cómo usar este manual</h1>
  <div class="chapter-rule"></div>
  <p class="chapter-intro">Este manual explica, módulo por módulo, qué hace cada pantalla y cómo se usa en el trabajo diario de la notaría. No hace falta leerlo de corrido: busque en el índice lo que necesita.</p>
  <p>El botón redondo con un libro, visible en cualquier pantalla (se puede arrastrar para moverlo), abre este mismo manual con su menú de secciones. También está en el menú lateral, como «Manual de usuario», y desde ahí se descarga en PDF.</p>
  <h2 class="section-title">Lo que es igual en todas las pantallas</h2>
  <ul>
    <li>El <strong>menú lateral</strong> se puede encoger con la flecha de su borde. Cada persona ve solo los módulos que le corresponden.</li>
    <li>Las tablas traen <strong>buscador arriba</strong> y muestran 10 o 15 renglones por página, según elija.</li>
    <li>Las capturas y ediciones se hacen en <strong>ventanas</strong> sobre la pantalla; se cierran con la X o con «Cerrar».</li>
    <li>La barra de arriba avisa lo pendiente: coincidencias en listas sin revisar, expedientes por confirmar y, en recepción, los que están «Por recibir».</li>
    <li>En Protocolito, Escrituras y Consultar Recibos, la <strong>flecha «›»</strong> al inicio de cada renglón abre sus opciones.</li>
  </ul>
  <h2 class="section-title">Quién ve qué</h2>
  <table class="tabla">
    <thead><tr><th>Módulo</th><th>Quién lo ve</th></tr></thead>
    <tbody>
      <tr><td style="width:30%"><strong>Recibos</strong></td><td>Administrador y Recepción.</td></tr>
      <tr><td style="width:30%"><strong>Expedientes digitales</strong></td><td>Administrador, Abogados y Asistentes.</td></tr>
      <tr><td style="width:30%"><strong>Anuncios y Panel de administrador</strong></td><td>Solo Administrador.</td></tr>
      <tr><td style="width:30%"><strong>Registrar Generales</strong></td><td>El usuario de Protocolito entra directo a esta pantalla.</td></tr>
    </tbody>
  </table>
  ${callout('consejo', `<p>Si una pantalla rechaza de pronto algo que antes dejaba hacer, revise primero que su sesión siga abierta: tras una hora sin uso, el sistema la cierra y pide entrar de nuevo.</p>`)}
</section>

<section class="capitulo" id="registrar-cliente">
  <div class="chapter-eyebrow">Parte 2 · Recepción y captura</div>
  <h1 class="chapter-title">2. Registrar Cliente</h1>
  <div class="chapter-rule"></div>
  <p>Es la pantalla principal de recepción: el alta de quien llega, las salas y la lista de clientes registrados. Se actualiza sola.</p>
  ${figura('v2-registrar-cliente.png', 1, 'Registrar Cliente: alta a la izquierda, salas a la derecha y clientes abajo.')}
  <h2 class="section-title">Dar de alta a quien llega</h2>
  ${pasos([
    { titulo: 'Nombre completo.', detalle: 'Nombre(s), apellido paterno y apellido materno, cada uno en su campo y como aparecen en su identificación.' },
    { titulo: 'Teléfono.', detalle: 'Diez dígitos como mínimo.' },
    { titulo: '¿A qué viene?', detalle: 'Asesoría, Trámite, Presupuesto o Agendar cita.' },
    { titulo: '¿Viene con cita?', detalle: 'Actívelo y elija cuál es su cita de hoy. Si no está en el calendario, marque esa opción.' },
    { titulo: 'Abogado.', detalle: 'Quién lo atiende.' },
    { titulo: 'Sala.', detalle: 'Elija una de las libres en ese momento, o «Sin sala por ahora».' },
    { titulo: 'Registrar cliente.', detalle: 'Si el abogado está libre, pasa a la sala; si está ocupado, el cliente queda en espera y la sala se le da al desocuparse.' },
  ])}
  <h2 class="section-title">Reglas del nombre</h2>
  <ul>
    <li>Estas reglas y el interruptor «No tiene apellido materno» aplican igual en «Cliente express», desde Presupuesto.</li>
    <li>Se admiten las abreviaturas «MA.» (María) y «J.» (José) antes del apellido.</li>
    <li>No se aceptan apellidos abreviados (Hdz, Mtz), nombres de relleno («prueba», «cliente») ni títulos («Lic.»).</li>
    <li>Si de verdad no tiene apellido materno, active «No tiene apellido materno»: el sistema pide confirmar que ya revisó su identificación.</li>
  </ul>
  ${callout('importante', `<p>El sistema no puede saber si un nombre está bien escrito. Cotéjelo siempre contra la identificación.</p>`)}
  <h2 class="section-title">No registrar dos veces</h2>
  <p>Si en la última hora ya se registró alguien con ese nombre (completo o parecido), sale la ventana <strong>«Se registró hace poco»</strong>. Use ese registro, para que el trámite y los generales queden juntos. Si es otra persona u otro trámite, se puede registrar escribiendo el motivo, que queda en la bitácora.</p>
  <h2 class="section-title">Agendar cita</h2>
  <p>Con «Agendar cita» no se registra una llegada: se abre la ventana de Nuevo evento con el nombre y el teléfono ya puestos.</p>
  <p>Para liberar a un cliente se elige la acción y, de la lista, el trámite (o el motivo si no quiso hacerlo). Si no está en la lista, use «Otro (escribirlo)»; se aceptan palabras, no números sueltos.</p>
  <h2 class="section-title">Terminar la atención</h2>
  <p>En la tabla de clientes, elija la acción, escriba el motivo y pulse <strong>Liberar</strong>. Se desocupan el abogado y su sala, y si alguien esperaba a ese abogado, se le asigna.</p>
</section>

<section class="capitulo" id="salas">
  <div class="chapter-eyebrow">Parte 2 · Recepción y captura</div>
  <h1 class="chapter-title">3. Citas y salas</h1>
  <div class="chapter-rule"></div>
  <p>Las salas (incluida la Oficina del Notario) se apartan junto con la cita, para dar prioridad a quien agendó.</p>
  <h2 class="section-title">Apartar al agendar</h2>
  <p>En <strong>Nuevo evento</strong> elija fecha y horario (30 minutos de inicio; se puede cambiar) y después la <strong>Sala</strong>: solo aparecen las libres en ese horario. Debajo dice cuáles están ocupadas y por quién. Hay que elegir una o «Sin sala».</p>
  ${figura('v2-nuevo-evento.png', 2, 'Nuevo evento, con el campo Sala.')}
  <h2 class="section-title">En una cita ya creada</h2>
  <p>Ábrala en el Calendario: en «Sala apartada» se puede poner, cambiar o quitar. Sirve también para las citas creadas directamente en Outlook.</p>
  <h2 class="section-title">Cómo se ve una sala</h2>
  <table class="tabla">
    <thead><tr><th>Estado</th><th>Qué significa</th></tr></thead>
    <tbody>
      <tr><td style="width:30%"><strong>Disponible</strong></td><td>Se puede usar. Si dice «Cita 05:00 p.m.», está apartada más tarde.</td></tr>
      <tr><td style="width:30%"><strong>Apartada</strong></td><td>La cita es ahora o empieza en los próximos 30 minutos. Solo entra su abogado.</td></tr>
      <tr><td style="width:30%"><strong>Ocupada</strong></td><td>Hay alguien dentro.</td></tr>
    </tbody>
  </table>
  <h2 class="section-title">Reglas</h2>
  <ul>
    <li>Una sala no se aparta dos veces en el mismo horario.</li>
    <li>Un abogado ocupa una sola sala a la vez.</li>
    <li>Sin cita no se puede usar una sala apartada en los próximos 30 minutos.</li>
    <li>Las salas <strong>no se liberan por la hora</strong>: hay que dar «Liberar» al terminar.</li>
    <li>Si se borra la cita, aquí o en Outlook, su sala queda libre. Si en Outlook se cambia la hora, el apartado se mueve. Lo hecho en Outlook tarda unos minutos en reflejarse.</li>
  </ul>
  <h2 class="section-title">Agenda del día</h2>
  <p>El botón <strong>Agenda del día</strong>, en el panel de Salas, muestra sala por sala lo apartado y los huecos libres; desde ahí se puede quitar un apartado. Si dos quedaron encimados, se marcan en rojo.</p>
  ${figura('v2-agenda-salas.png', 3, 'Agenda de salas de un día.')}
</section>

<section class="capitulo" id="generales">
  <div class="chapter-eyebrow">Parte 2 · Recepción y captura</div>
  <h1 class="chapter-title">4. Registrar y consultar Generales</h1>
  <div class="chapter-rule"></div>
  <p>«Generales» son los datos personales de cada persona que interviene en un trámite: nombre, CURP, RFC, domicilio, lugar de nacimiento, estado civil, nacionalidad, ocupación e identificación. Se capturan una o varias personas, ligadas a un cliente.</p>
  <p>Al elegir al cliente, el nombre y los apellidos capturados en recepción <strong>se llenan solos</strong>. El botón «¿Necesita ayuda?» guía paso a paso.</p>
  ${figura('v2-generales.png', 4, 'Registrar Generales.')}
  <h2 class="section-title">Quien ya había venido</h2>
  <p>Si el cliente elegido no tiene generales pero ya vino antes con el mismo nombre, aparece un aviso con el registro anterior y el botón <strong>Copiar sus datos</strong>. Confirme que es la misma persona, revise los datos, tome la foto de identificación y presione <strong>Guardar</strong>: hasta entonces no se guarda nada. La foto y los documentos anteriores no se copian.</p>
  <h2 class="section-title">Foto en tablets y avisos al guardar</h2>
  <p>En las tablets, «Tomar foto» abre la cámara del equipo. Al guardar, el sistema confirma si los datos <strong>se guardaron</strong>; si no, dice el motivo y lo capturado sigue en pantalla para corregirlo.</p>
  <p><strong>Consultar Generales</strong> sirve para buscar un cliente y ver o corregir lo ya capturado.</p>
  ${figura('v2-consultar-generales.png', 5, 'Consultar Generales.')}
  ${callout('consejo', `<p>Capture con cuidado: son los datos que usa la revisión con Inteligencia Artificial de los Poderes (capítulo 8) y el expediente del cliente.</p>`)}
</section>

<section class="capitulo" id="registrar-abogado">
  <div class="chapter-eyebrow">Parte 2 · Recepción y captura</div>
  <h1 class="chapter-title">5. Registrar Abogado</h1>
  <div class="chapter-rule"></div>
  <p>Alta de abogados y personal, con su turno, rol y contraseña. La tabla muestra quién está disponible y en qué sala se encuentra, y se puede filtrar por Abogados, Asistentes u Otros.</p>
  ${figura('v2-abogados.png', 6, 'Gestión de Abogados.')}
  ${callout('nota', `<p>Registrar personas y cambiar contraseñas es tarea de administración.</p>`)}
</section>

<section class="capitulo" id="protocolito">
  <div class="chapter-eyebrow">Parte 3 · Expedientes y trámites</div>
  <h1 class="chapter-title">6. Protocolito</h1>
  <div class="chapter-rule"></div>
  <p>Control de los trámites de protocolo: poderes, ratificaciones, compraventas, actas y en general lo que no es una Escritura numerada. Cada trámite recibe un número consecutivo y el volumen se calcula solo.</p>
  ${figura('v2-protocolito.png', 7, 'Protocolito. Los nombres de clientes aparecen difuminados.')}
  <h2 class="section-title">Cómo se usa</h2>
  ${pasos([
    { titulo: 'Agregar trámite.', detalle: 'Se elige el cliente (salen primero los que llegaron hoy) y se toma su número.' },
    { titulo: 'Abrir el trámite.', detalle: 'Con la flecha «›» del renglón se abre un panel a la derecha con sus acciones y observaciones.' },
    { titulo: 'Generar el documento.', detalle: 'Con «Descargar», el sistema llena la plantilla con los datos capturados.' },
    { titulo: 'Cobrar y entregar.', detalle: 'Desde el mismo panel: recibo o justificante, y «Entregar».' },
  ])}
  ${callout('advertencia', `<p><strong>Candados:</strong> no se entrega número si el cliente <strong>no tiene datos generales</strong> capturados. Tampoco se pueden tener 5 o más trámites de Protocolito sin recibo o justificante por abogado.</p>`)}
  <p>Arriba de la tabla se puede filtrar por abogado, por si tiene recibo y por fechas. Escrituras tiene los mismos filtros.</p>
  <p>El encabezado muestra el volumen actual y cuánto falta para cambiar. Con acceso de administrador se pueden configurar las alertas de volumen o deshabilitar el módulo. La tabla se puede importar y exportar en Excel.</p>
</section>

<section class="capitulo" id="escrituras">
  <div class="chapter-eyebrow">Parte 3 · Expedientes y trámites</div>
  <h1 class="chapter-title">7. Escrituras</h1>
  <div class="chapter-rule"></div>
  <p>Control de las escrituras numeradas, con su folio y volumen. Normalmente cada abogado ve solo las suyas; a algunas personas se les permite verlas todas. Si no aparece una escritura que espera ver, probablemente no es suya.</p>
  ${figura('v2-escrituras.png', 8, 'Escrituras. Los nombres de otorgantes aparecen difuminados.')}
  <h2 class="section-title">Tomar un número</h2>
  <p>Con <strong>+ Agregar escritura</strong> se capturan sus datos.</p>
  ${callout('advertencia', `<p><strong>Candado:</strong> no se pueden tener más de 5 Escrituras sin recibo ni justificante. Si el sistema lo rechaza, primero cierre alguna pendiente.</p>`)}
  <h2 class="section-title">En cada Escritura</h2>
  <ul>
    <li>Con la flecha «›» del renglón se abre su panel: datos, importes, acciones y observaciones.</li>
    <li>La tabla se filtra por abogado, por si tiene recibo y por fechas.</li>
    <li>Se puede editar, entregar, adjuntar justificante, cancelar folios o marcarlos como no entregados (según permisos).</li>
    <li>La columna Custodia dice quién tiene el expediente en papel (capítulo 10).</li>
    <li>La tabla se puede exportar a Excel.</li>
  </ul>
</section>

<section class="capitulo" id="ia-poderes">
  <div class="chapter-eyebrow">Parte 3 · Expedientes y trámites</div>
  <h1 class="chapter-title">8. Validación de Poderes con Inteligencia Artificial</h1>
  <div class="chapter-rule"></div>
  <p>Al dar de alta una Escritura de tipo <strong>Poder</strong>, se sube el documento Word ya redactado y una Inteligencia Artificial lo revisa antes de asignar el número. No redacta ni modifica nada: solo opina sobre lo que el abogado escribió.</p>
  <h2 class="section-title">Qué entrega la revisión</h2>
  <ul>
    <li>Un porcentaje de qué tan completo y consistente se ve el documento.</li>
    <li>Un resumen del hallazgo más importante.</li>
    <li>Sugerencias concretas: datos incompletos, facultades mal redactadas, cláusula de revocabilidad ausente o ambigua, espacios sin llenar.</li>
    <li>Comparación campo por campo contra los Generales capturados.</li>
  </ul>
  ${callout('importante', `<p>La revisión es <strong>informativa y no bloquea</strong>. La decisión final siempre es del abogado.</p>`)}
</section>

<section class="capitulo" id="expedientes">
  <div class="chapter-eyebrow">Parte 3 · Expedientes y trámites</div>
  <h1 class="chapter-title">9. Expedientes digitales</h1>
  <div class="chapter-rule"></div>
  <p>El expediente de cada cliente en digital: sus datos, sus documentos y lo que ha pasado con ellos. Se busca por nombre o número, y se puede filtrar y ordenar (por ejemplo, para ver primero lo más nuevo). El botón para subir documentos está arriba y en la sección Documentos.</p>
  ${figura('v2-expedientes.png', 9, 'Expedientes digitales.')}
  <table class="tabla">
    <thead><tr><th>Sección</th><th>Para qué sirve</th></tr></thead>
    <tbody>
      <tr><td style="width:30%"><strong>Resumen</strong></td><td>Lo que ya está y lo que falta.</td></tr>
      <tr><td style="width:30%"><strong>Completar datos</strong></td><td>Capturar los datos que aún faltan.</td></tr>
      <tr><td style="width:30%"><strong>Documentos</strong></td><td>Subir (archivo o foto) y consultar los documentos; los requeridos dependen del tipo de acto.</td></tr>
      <tr><td style="width:30%"><strong>Historial de movimientos</strong></td><td>Quién subió, cambió o anuló cada cosa.</td></tr>
    </tbody>
  </table>
  ${callout('nota', `<p>Un documento no se borra: se <strong>anula</strong> indicando el motivo, y queda registrado. Si el cliente no tiene datos generales, el botón «Registrar sus datos generales» lleva directo a capturarlos.</p>`)}
</section>

<section class="capitulo" id="custodia">
  <div class="chapter-eyebrow">Parte 3 · Expedientes y trámites</div>
  <h1 class="chapter-title">10. Custodia de documentos</h1>
  <div class="chapter-rule"></div>
  <p>Quién tiene el expediente en papel (Escritura o Protocolito) en cada momento.</p>
  ${figura('v2-custodia.png', 10, 'Custodia de documentos. Los nombres de clientes aparecen difuminados.')}
  <h2 class="section-title">Del abogado a recepción</h2>
  ${pasos([
    { titulo: 'Enviar a recepción.', detalle: 'El abogado avisa que lo manda.' },
    { titulo: 'Marcar recibido.', detalle: 'Recepción confirma que lo tiene en la mano.' },
  ])}
  <h2 class="section-title">De recepción al abogado</h2>
  ${pasos([
    { titulo: 'Entregar.', detalle: 'Recepción marca a quién se lo entregó.' },
    { titulo: 'Confirmar.', detalle: 'Solo ese abogado, desde su sesión, confirma que lo recibió.' },
  ])}
  <p>«Historial completo» muestra todos los movimientos; no se editan ni se borran. Un aviso en la parte superior recuerda los pendientes de confirmar. A recepción le aparece <strong>«Por recibir»</strong>, desde donde puede marcar «Marcar recibido» sin entrar al módulo.</p>
</section>

<section class="capitulo" id="presupuestos">
  <div class="chapter-eyebrow">Parte 4 · Cobros y gestión</div>
  <h1 class="chapter-title">11. Presupuesto</h1>
  <div class="chapter-rule"></div>
  <p>Cotización de un trámite: se elige el cliente y el tipo de trámite, se capturan los valores de operación, terreno y construcción, y el sistema arma honorarios, cargos y total. Si el cliente aún no existe, «Cliente express» lo da de alta.</p>
  ${figura('v2-presupuesto.png', 11, 'Presupuesto.')}
  <p><strong>Consultar presupuestos</strong> abre los ya guardados; desde ahí se ven sus versiones.</p>
  ${callout('nota', `<p>Cuando un presupuesto se liga a una Escritura, su total es la base del cobro: el recibo toma el del presupuesto más reciente.</p>`)}
</section>

<section class="capitulo" id="recibos">
  <div class="chapter-eyebrow">Parte 4 · Cobros y gestión</div>
  <h1 class="chapter-title">12. Recibos</h1>
  <div class="chapter-rule"></div>
  <p>Si usted genera recibos verá este menú; si no, los maneja Recepción o un administrador.</p>
  ${figura('v2-recibo.png', 12, 'Nuevo recibo, con su resumen a la derecha.')}
  <p>Se elige el trámite, quién paga y la forma de pago (se puede capturar más de una). «Guardar y generar PDF» crea el recibo.</p>
  <p>Cada recibo de <strong>Escritura</strong> se envía solo por WhatsApp al notario, junto con su presupuesto en un mismo PDF. Si la escritura no tiene presupuesto ligado, va solo el recibo. La bitácora anota si salió o falló.</p>
  ${callout('advertencia', `<p><strong>Candado de monto mínimo:</strong> no se generan recibos de $1 a menos de $100, salvo que el abogado dueño del trámite tenga la excepción. La habilita un administrador.</p>`)}
  <p><strong>Consultar Recibos</strong> permite buscar por fecha o texto, reabrir el PDF, exportar a Excel y cancelar un recibo; la cancelación queda en la bitácora.</p>
  ${figura('v2-recibos.png', 13, 'Consultar Recibos. Los nombres aparecen difuminados.')}
</section>

<section class="capitulo" id="gestiones-especiales">
  <div class="chapter-eyebrow">Parte 4 · Cobros y gestión</div>
  <h1 class="chapter-title">13. Gestiones especiales</h1>
  <div class="chapter-rule"></div>
  <p>Para clientes con trámites administrativos recurrentes (hoy Cervecería y Controladora). Cada uno tiene su propio submenú; el administrador puede crear más.</p>
  ${figura('v2-gestiones.png', 14, 'Control de Cervecería. Los nombres aparecen difuminados.')}
  <h2 class="section-title">Registrar documentos</h2>
  <p>Con <strong>+ Agregar trámite</strong> se capturan varias filas a la vez (tipo, hojas, cantidad, costo y archivo). Cada entrega lleva un <strong>SOPORTE</strong>: un documento obligatorio compartido por todas sus filas.</p>
  <h2 class="section-title">Armar una factura</h2>
  ${pasos([
    { titulo: 'Nueva factura.', detalle: 'Se eligen los documentos aún no facturados y se captura número y fecha.' },
    { titulo: 'Descargar soportes (opcional).', detalle: 'Baja en un .zip los soportes de lo seleccionado, sin repetir.' },
    { titulo: 'Pedido y Entrada.', detalle: 'Se capturan cuando lleguen; cambiarlos después pide contraseña de administrador.' },
    { titulo: 'Acuse SAT.', detalle: 'Se sube el comprobante; reemplazarlo pide contraseña de administrador.' },
  ])}
  <p>Todo se puede exportar a Excel, eligiendo el rango de fechas.</p>
</section>

<section class="capitulo" id="consolidado">
  <div class="chapter-eyebrow">Parte 5 · Cumplimiento</div>
  <h1 class="chapter-title">14. Consolidado y alertas</h1>
  <div class="chapter-rule"></div>
  <p>Cada cliente con todos sus actos juntos, su grado de riesgo y lo que ha acumulado, para cumplir con la ley contra el lavado de dinero.</p>
  ${figura('v2-consolidado.png', 15, 'Consolidado y alertas. Los nombres aparecen difuminados.')}
  <table class="tabla">
    <thead><tr><th>Pestaña</th><th>Qué contiene</th></tr></thead>
    <tbody>
      <tr><td style="width:30%"><strong>Clientes</strong></td><td>Grado de riesgo y por qué, montos acumulados y alertas de cada quien.</td></tr>
      <tr><td style="width:30%"><strong>Alertas</strong></td><td>Lo que hay que revisar; cada una se atiende o se descarta.</td></tr>
      <tr><td style="width:30%"><strong>Listas y búsqueda</strong></td><td>Búsqueda en las listas oficiales y su actualización.</td></tr>
      <tr><td style="width:30%"><strong>Efectivo</strong></td><td>Registro de los pagos en efectivo. Las cantidades de arriba suman lo que esté filtrado.</td></tr>
      <tr><td style="width:30%"><strong>Avisos de 24 horas</strong></td><td>Los avisos urgentes y su folio de presentación.</td></tr>
    </tbody>
  </table>
  ${callout('importante', `<p>Una coincidencia en una lista <strong>no prueba</strong> que sea la misma persona: hay que revisarla y confirmarla o descartarla antes de continuar.</p>`)}
</section>

<section class="capitulo" id="metodologia">
  <div class="chapter-eyebrow">Parte 5 · Cumplimiento</div>
  <h1 class="chapter-title">15. Metodología de riesgos</h1>
  <div class="chapter-rule"></div>
  <p>Qué tan expuesta está la notaría y qué hace para reducirlo: riesgo <strong>inherente</strong>, <strong>mitigación</strong> y riesgo <strong>residual</strong>.</p>
  ${figura('v2-metodologia.png', 16, 'Metodología de riesgos.')}
  <ul>
    <li><strong>Elementos de riesgo</strong> y <strong>Mitigantes:</strong> cada mitigante dice cómo se aplica y con qué se comprueba.</li>
    <li>Los cambios se guardan como <strong>borrador</strong>; «Aprobar versión» la deja fija. Las aprobadas quedan en «Versiones aprobadas».</li>
    <li>«Modelo por cliente» define cómo se califica a cada cliente.</li>
  </ul>
  ${callout('nota', `<p>Los valores y pesos iniciales son una propuesta: la notaría debe revisarlos, aprobarlos y describirlos en su Manual de Políticas Internas.</p>`)}
</section>

<section class="capitulo" id="calendario">
  <div class="chapter-eyebrow">Parte 6 · Organización, administración y referencia</div>
  <h1 class="chapter-title">16. Calendario y Anuncios</h1>
  <div class="chapter-rule"></div>
  <h2 class="section-title">Calendario</h2>
  <p>Es el mismo Outlook de la notaría: lo que se crea o se borra en uno aparece en el otro. Tiene vistas de mes, semana y día, buscador y selección de calendarios.</p>
  ${figura('v2-calendario.png', 17, 'Vista mensual. Las citas aparecen difuminadas.')}
  <p>Al agendar se elige calendario, horario y sala (capítulo 3). Las categorías son las etiquetas de color de Outlook.</p>
  <h2 class="section-title">Anuncios</h2>
  <p>Avisos para el personal. En el historial, al abrir un anuncio se ve quién lo vio y quién falta. Pueden ser <strong>Normales</strong> o <strong>Urgentes</strong> (bloquean la pantalla), para todos o para ciertos roles o personas, y enviarse al momento o quedar <strong>programados</strong>. El historial conserva los enviados.</p>
  ${figura('v2-anuncios.png', 18, 'Nuevo anuncio.')}
</section>

<section class="capitulo" id="admin">
  <div class="chapter-eyebrow">Parte 6 · Organización, administración y referencia</div>
  <h1 class="chapter-title">17. Panel de administrador y bitácora</h1>
  <div class="chapter-rule"></div>
  <p>Solo para administradores.</p>
  <table class="tabla">
    <thead><tr><th>Sección</th><th>Para qué sirve</th></tr></thead>
    <tbody>
      <tr><td style="width:30%"><strong>Usuarios y candados</strong></td><td>Quién usa el sistema y qué permisos especiales tiene cada persona.</td></tr>
      <tr><td style="width:30%"><strong>Bitácora</strong></td><td>Quién hizo qué, cuándo y desde qué equipo.</td></tr>
      <tr><td style="width:30%"><strong>Sistema</strong></td><td>Obligar a todas las computadoras a tomar la versión más reciente.</td></tr>
    </tbody>
  </table>
  <h2 class="section-title">Bitácora</h2>
  <p>Registra entradas al sistema, altas, cambios, borrados, citas y salas, custodia, documentos, recibos, avisos y los intentos de hacer algo sin permiso. Se filtra por texto, usuario, acción y fecha; al hacer clic en un renglón se ve completo. Las acciones delicadas salen en rojo.</p>
  ${figura('v2-bitacora.png', 19, 'Bitácora. El detalle aparece difuminado.')}
  ${callout('nota', `<p>Al abrir un renglón se ve <strong>qué cambió</strong> (antes y después), desde qué equipo y con qué navegador. También queda quién abrió un expediente, y quién vio o descargó sus documentos. Los recibos y presupuestos en PDF que se abren en otra pestaña no registran quién los abrió.</p>`)}
</section>

<section class="capitulo" id="glosario">
  <div class="chapter-eyebrow">Parte 6 · Organización, administración y referencia</div>
  <h1 class="chapter-title">18. Glosario</h1>
  <div class="chapter-rule"></div>
  <table class="tabla">
    <tbody>
      <tr><td style="width:30%"><strong>Candado</strong></td><td>Regla que bloquea una acción hasta que se cumple una condición.</td></tr>
      <tr><td style="width:30%"><strong>Abogado responsable</strong></td><td>El dueño de un trámite, distinto de quien genera su recibo.</td></tr>
      <tr><td style="width:30%"><strong>Sala apartada</strong></td><td>Reservada para una cita en un horario.</td></tr>
      <tr><td style="width:30%"><strong>SOPORTE</strong></td><td>En Gestiones especiales, el documento que comparten todas las filas de una entrega.</td></tr>
      <tr><td style="width:30%"><strong>Generales</strong></td><td>Datos personales de quienes intervienen en un trámite.</td></tr>
      <tr><td style="width:30%"><strong>PLD / LFPIORPI</strong></td><td>Prevención de lavado de dinero, y la ley que la regula.</td></tr>
      <tr><td style="width:30%"><strong>UMA</strong></td><td>Unidad de Medida y Actualización, con la que se calculan los montos de ley.</td></tr>
    </tbody>
  </table>
  <p class="footer-final">Manual generado automáticamente por el Sistema Notarial — Notaría Pública No. 17, Ciudad Juárez, Chihuahua.</p>
</section>

</body>
</html>`;
}

module.exports = { generarHTMLManualSistema };
