// Guías "¿Cómo se hace?": una para abogados y asistentes (A) y otra para
// recepción (R). Si cambia un botón, un campo, un permiso o un candado, se
// ajusta aquí.
//
// Cada tarea: t (título), p (pasos), n (nota final), para ('A' o 'R').
// Cada paso: [qué hacer, qué señalar, explicación, { ir, hasta }]
//   "qué señalar": nombre del botón, campo o pestaña; "css:selector" para algo
//   sin nombre; varias opciones con | (gana la primera en pantalla); '-' nada.
//   ir: sección a la que la guía lo lleva. hasta: cuando aparece eso, avanza sola.

const CLIENTE_EN_VENTANA = 'Cambiar cliente|Seleccionar cliente';
// sin los renglones grises que salen mientras carga: esos no se pueden tocar
const FILAS = 'css:.MuiDataGrid-row:not(.MuiDataGrid-rowSkeleton)';
const PANEL = { hasta: '.esc-panel' };
const VENTANA = { hasta: '.MuiDialog-root' };

// ---- pasos que se repiten en varias tareas
const abrirRenglon = (cosa) => [`Toque el renglón ${cosa}.`, FILAS, 'A la derecha se abre el detalle, con todos sus botones.', PANEL];
const buscarTramite = (ejemplo) => ['Escriba número, cliente, tipo o abogado en el buscador.', `${ejemplo}|Buscar`, 'Con parte del nombre o del número es suficiente.'];
const FILTROS = [
  ['Para ver solo los de un abogado, elíjalo en «Abogado».', 'Abogado'],
  ['Elija si quiere ver con recibo, sin recibo o justificados.', 'Recibo'],
  ['Acote por fechas con «Desde» y «Hasta».', 'Desde'],
];
const PEDIR_A_RECEPCION = 'El recibo lo hace recepción.';

const SECCIONES = [
  {
    id: 'registrar-cliente', nombre: 'Registrar cliente y salas', para: 'AR',
    tareas: [
      { t: 'Registrar a un cliente que acaba de llegar', p: [
        ['Escriba su nombre o nombres.', 'Nombre(s)', 'Solo el nombre, tal como está en su identificación. Sin «Lic.», sin apodos.'],
        ['Escriba su apellido paterno.', 'Apellido paterno', 'Completo, sin abreviar (no «Hdz» ni «Mtz»).'],
        ['Escriba su apellido materno.', 'Apellido materno', 'Si de verdad no tiene, active «No tiene apellido materno». Revise antes su identificación.'],
        ['Escriba su número de teléfono.', 'Número de teléfono', 'Mínimo 10 dígitos. Sirve para avisarle y para sus recibos.'],
        ['Marque a qué viene.', 'Asesoría|Trámite', 'Asesoría: solo consultar. Trámite: viene a hacerlo. Presupuesto: solo cotizar (no ocupa sala). Agendar cita: no registra su llegada.'],
        ['Revise el abogado que lo atiende.', 'Abogado que lo atiende|Abogado', 'Abogados y asistentes registran clientes para sí mismos. Recepción elige a quién le toca.'],
        ['Elija la sala.', 'Sala', 'Solo se ofrecen las libres en este momento. Puede elegir «Sin sala por ahora».'],
        ['Revise todo y presione «Registrar cliente».', 'Registrar cliente', 'Si el abogado está libre pasa a la sala; si está ocupado queda en espera.'],
      ], n: 'Aparece en la tabla «Clientes registrados» de abajo. Después capture sus datos en Registrar generales.' },
      { t: 'Registrar a alguien que viene con cita', p: [
        ['Escriba su nombre y apellidos.', 'Nombre(s)'],
        ['Escriba su teléfono.', 'Número de teléfono'],
        ['Marque a qué viene.', 'Asesoría|Trámite'],
        ['Active «Viene con cita».', 'Viene con cita', 'Así su llegada queda ligada a la cita del calendario.'],
        ['Elija el abogado con el que tiene cita.', 'Abogado con el que tiene cita|Abogado'],
        ['Elija cuál es su cita de hoy.', '¿Cuál es su cita de hoy?|Sala apartada', 'Si la cita ya apartó sala, se usa esa.'],
        ['Presione «Registrar cliente».', 'Registrar cliente'],
      ] },
      { t: 'Agendar una cita', p: [
        ['Escriba nombre y apellidos de la persona.', 'Nombre(s)'],
        ['Escriba su teléfono.', 'Número de teléfono'],
        ['Marque «Agendar cita».', 'Agendar cita', 'Así no se cuenta como si ya hubiera llegado.'],
        ['Elija quién la atiende y presione «Elegir fecha y hora».', 'Elegir fecha y hora', 'Se abre «Nuevo evento» con su nombre y teléfono ya puestos.'],
        ['Ponga fecha y hora de inicio.', 'Inicio', 'La cita dura 30 minutos; puede cambiar el fin.'],
        ['Elija la sala o «Sin sala».', 'Sala', 'Solo salen las libres en ese horario.'],
        ['Presione «Guardar».', 'Guardar', 'Aparece en el calendario y en el Outlook de la notaría.'],
      ] },
      { t: 'El sistema dice que ya se había registrado', p: [
        ['Lea el aviso «Se registró hace poco».', '-', 'Sale al registrar a alguien con el mismo nombre o teléfono que otro registro reciente.'],
        ['Si es la misma persona y el mismo trámite, presione «Usar este registro».', 'Usar este registro|Usar en protocolito', 'Así sus datos y su trámite no quedan repetidos.'],
        ['Si es otra persona u otro trámite, presione «Es otra persona u otro trámite».', 'Es otra persona u otro trámite'],
        ['Escriba por qué se registra de nuevo y confirme.', '¿Por qué se registra de nuevo?|Registrar de todos modos', 'Queda en la bitácora con su nombre.'],
      ] },
      { t: 'Terminar la atención (Liberar)', p: [
        ['Busque al cliente.', 'Buscar cliente, teléfono o ID', 'Por nombre, teléfono o número.'],
        ['En su renglón, en «Acción…», elija qué pasó.', 'css:.rcl-accion', '«Iniciar trámite» o «Finalizar trámite» si lo va a hacer; «No quiso trámite» si no.'],
        ['Elija el trámite, o el motivo si no quiso.', 'css:.rcl-accion', 'Estas listas solo salen en quien sigue en atención.'],
        ['Presione «Liberar».', 'Liberar', 'El abogado y la sala quedan libres; si alguien esperaba, pasa él.'],
      ], n: 'Solo quien quedó como «Iniciar trámite» o «Finalizar trámite» puede tomar número de escritura.' },
      { t: 'Asignar o liberar una sala', p: [
        ['Ubique el panel «Salas».', 'Salas', 'Disponible: se puede usar. Apartada: tiene cita pronto. Ocupada: hay alguien.'],
        ['Para meter a alguien, elija el abogado y presione «Asignar».', 'Asignar', 'Un abogado solo ocupa una sala a la vez.'],
        ['Al terminar, presione «Liberar» en esa sala.', 'Liberar|Salas', 'El botón sale en la sala ocupada. No se liberan solas al pasar la hora.'],
      ] },
      { t: 'Ver o quitar apartados de las salas', p: [
        ['Presione «Agenda del día».', 'Agenda del día'],
        ['Elija el día.', 'Día', 'En azul lo apartado; lo demás está libre.'],
        ['Revise sala por sala.', '-', 'Para quitar un apartado use la X de su renglón. Si dos se enciman, salen marcados.'],
      ] },
      { t: 'Buscar y filtrar clientes registrados', p: [
        ['Escriba nombre, teléfono o número.', 'Buscar cliente, teléfono o ID'],
        ['Filtre por abogado, estado, servicio o fecha.', 'Abogados|Estados|Servicios|Fechas'],
        ['Presione «Limpiar» para ver todos otra vez.', 'Limpiar'],
      ] },
      { t: 'Exportar la lista a Excel', p: [
        ['Si quiere solo una parte, fíltrela por fecha o abogado.', 'Fechas'],
        ['Presione «Exportar a Excel».', 'Exportar a Excel', 'El archivo queda en sus Descargas.'],
      ] },
    ],
    avisos: [
      { dice: 'Se registró hace poco', hacer: 'Use el registro que ya existe. Si es otra persona u otro trámite, escriba el motivo y regístrelo.' },
      { dice: 'El sistema no acepta el nombre', hacer: 'Escriba nombre y apellidos completos, sin abreviar y sin nombres de relleno.' },
      { dice: 'La sala está apartada', hacer: 'Tiene cita pronto y solo entra su abogado. Elija otra.' },
      { dice: 'No se pudo leer el calendario', hacer: 'Se registra sin ligar la cita. Avise al administrador si sigue pasando.' },
    ],
  },
  {
    id: 'registrar-generales', nombre: 'Registrar generales', para: 'AR',
    tareas: [
      { t: 'Capturar los datos de una persona', p: [
        ['Elija al cliente.', 'Cliente', 'Escriba su nombre o teléfono.'],
        ['Elija el tipo de acto u operación.', 'Tipo de acto u operación', 'Es lo que viene a hacer. En un poder fíjese si es revocable o irrevocable.'],
        ['Revise el tipo de persona.', 'Tipo de persona', 'Persona física (una persona), moral (empresa o asociación) o fideicomiso.'],
        ['Escriba nombre y apellidos.', 'Nombre(s)', 'Exactamente como en su identificación.'],
        ['Ponga su fecha de nacimiento.', 'Fecha de nacimiento'],
        ['Elija país y lugar de nacimiento.', 'País de nacimiento'],
        ['Elija su nacionalidad.', 'País de nacionalidad'],
        ['Escriba CURP y RFC.', 'CURP', 'Si no los tiene, déjelos vacíos.'],
        ['Elija su actividad u ocupación.', 'Actividad u ocupación'],
        ['Elija su estado civil.', 'Estado civil'],
        ['Escriba la calle de su domicilio.', 'Calle'],
        ['Número exterior e interior.', 'Número exterior', 'Si no tiene número, márquelo como S/N.'],
        ['Colonia y código postal.', 'Colonia', 'Complete también municipio, ciudad y estado.'],
        ['Escriba su teléfono.', 'Teléfono principal'],
        ['Tome o suba su foto.', 'Tomar foto|Subir imagen', 'Es la foto de la persona, no de su identificación.'],
        ['Revise todo y presione «Guardar datos generales».', 'Guardar datos generales', 'Si falta algo, el aviso dice qué; lo capturado no se pierde.'],
      ], n: 'La identificación, el Beneficiario Controlador y sus operaciones se completan en Expedientes digitales.' },
      { t: 'Si es extranjero', p: [
        ['En «País de nacionalidad» elija su país.', 'País de nacionalidad', 'Al no ser México aparecen campos extra.'],
        ['Elija su condición de estancia en México.', 'Condición de estancia en México', 'Visitante, residente temporal o permanente, según su documento del INM.'],
        ['Indique si cuenta con documento de Migración.', 'Cuenta con documento del Instituto Nacional de Migración'],
        ['Si vive fuera de México, capture su domicilio de allá.', 'País'],
        ['Termine los demás datos y presione «Guardar datos generales».', 'Guardar datos generales'],
      ] },
      { t: 'Si es casado', p: [
        ['En «Estado civil» elija Casado/a.', 'Estado civil', 'Aparecen los datos del matrimonio.'],
        ['Escriba con quién se casó.', 'Con quién se casó'],
        ['Escriba lugar y fecha del matrimonio.', 'Lugar y fecha', 'Ejemplo: Cd. Juárez, Chih., 15/01/2020.'],
        ['Elija el régimen.', 'Régimen', 'Sociedad conyugal o separación de bienes. Está en el acta de matrimonio.'],
      ] },
      { t: 'Si es una empresa (persona moral)', p: [
        ['En «Tipo de persona» elija persona moral.', 'Tipo de persona'],
        ['Escriba la denominación o razón social.', 'Denominación o razón social', 'Como está en su acta constitutiva.'],
        ['Ponga la fecha de constitución.', 'Fecha de constitución'],
        ['Escriba su RFC.', 'RFC'],
        ['Anote su actividad o giro.', 'Actividad, giro u objeto social'],
        ['Capture domicilio y contacto, y presione «Guardar datos generales».', 'Guardar datos generales'],
      ] },
      { t: 'Poder: poderdante y apoderado', p: [
        ['Elija al cliente.', 'Cliente'],
        ['Elija el poder que es: revocable o irrevocable.', 'Tipo de acto u operación', 'De esto dependen los candados para tomar número.'],
        ['En la primera persona marque su papel.', 'Rol en el trámite', 'Poderdante: quien otorga. Debe haber al menos uno.'],
        ['Capture todos sus datos y su foto.', 'Nombre(s)'],
        ['Presione «Añadir otra persona» para el apoderado.', 'Añadir otra persona'],
        ['Marque su papel como Apoderado y capture sus datos.', 'Rol en el trámite', 'Apoderado: quien recibe el poder.'],
        ['Presione «Guardar datos generales».', 'Guardar datos generales', 'Se guardan todas las personas juntas.'],
      ] },
      { t: 'Testamento o ratificación: comparecientes y testigos', p: [
        ['Elija al cliente y el tipo de acto.', 'Tipo de acto u operación'],
        ['Capture a quien comparece y marque «Compareciente».', 'Rol en el trámite'],
        ['Presione «Añadir otra persona» por cada testigo.', 'Añadir otra persona', 'Testamento: exactamente 1 compareciente y 3 testigos. Ratificación: al menos 1 de cada uno.'],
        ['A cada testigo marque su papel y capture sus datos.', 'Rol en el trámite'],
        ['Presione «Guardar datos generales».', 'Guardar datos generales'],
      ] },
      { t: 'Copiar datos de alguien que ya había venido', p: [
        ['Elija al cliente.', 'Cliente', 'Si ya vino antes con el mismo nombre, sale el botón para copiar.'],
        ['Presione «Copiar sus datos».', 'Copiar sus datos', 'Si no aparece, es la primera vez: capture todo.'],
        ['Confirme que es la misma persona y revise cada dato.', '-', 'Puede haber cambiado de domicilio o de estado civil.'],
        ['Tome su foto otra vez.', 'Tomar foto|Subir imagen', 'La foto y los documentos anteriores no se copian.'],
        ['Presione «Guardar datos generales».', 'Guardar datos generales', 'Hasta entonces no se guarda nada.'],
      ] },
      { t: 'Corregir lo capturado antes de guardar', p: [
        ['Para quitar una persona de más, presione «Eliminar persona».', 'Eliminar persona', 'Solo sale cuando hay dos o más.'],
        ['Para empezar de cero, presione «Borrar lo capturado».', 'Borrar lo capturado'],
      ], n: 'Lo ya guardado solo lo corrige el administrador, en Consultar generales.' },
    ],
    avisos: [
      { dice: 'Falta llenar un campo obligatorio', hacer: 'El sistema marca cuál. Complételo y guarde otra vez: no se perdió nada.' },
      { dice: 'Se requiere al menos un Poderdante', hacer: 'En un poder, marque el papel de cada persona.' },
      { dice: 'El testamento requiere 3 testigos', hacer: 'Debe haber exactamente 1 compareciente y 3 testigos.' },
      { dice: 'Se guardó pero la foto no subió', hacer: 'Presione «Reintentar». No vuelva a capturar los datos.' },
      { dice: 'El cliente no aparece en la lista', hacer: 'Primero debe estar registrado en Registrar cliente.' },
    ],
  },
  {
    id: 'consultar-generales', nombre: 'Consultar generales', para: 'AR',
    tareas: [
      { t: 'Ver los datos de un cliente', p: [
        ['Elija al cliente en «Buscar cliente».', 'Buscar cliente', 'Escriba nombre, trámite, número o teléfono.'],
        ['Revise las personas del trámite.', 'css:.cg-datos|css:.cg-acciones', 'Arriba de cada una dice si su expediente está completo o cuántos datos faltan.'],
      ] },
      { t: 'Completar lo que le falta a una persona', para: 'A', p: [
        ['Elija al cliente.', 'Buscar cliente'],
        ['Presione «Completar».', 'Completar', 'Lo lleva directo a su expediente. Si no sale el botón, no le falta nada.'],
        ['Llene los datos que faltan y guarde.', 'css:.exp-pasos', 'Vaya paso por paso: identificación, beneficiario, operaciones y riesgo.'],
      ] },
      { t: 'Descargar el cuestionario para firma', p: [
        ['Elija al cliente.', 'Buscar cliente'],
        ['Presione «Cuestionario».', 'Cuestionario', 'Solo sale para clientes de riesgo alto. Se descarga el PDF con sus datos.'],
        ['Imprímalo y recabe la firma.', '-'],
        ['Suba el firmado a su expediente digital.', '-', 'Así queda la constancia guardada.'],
      ] },
      { t: 'Ver quién cambió un dato', para: 'A', p: [
        ['Elija al cliente.', 'Buscar cliente'],
        ['Presione «Ver historial» en la persona.', 'Ver historial', 'Muestra fecha, usuario, motivo y qué cambió.'],
      ] },
      { t: 'Dar de baja o reactivar a una persona', para: 'A', p: [
        ['Elija al cliente.', 'Buscar cliente'],
        ['Presione «Dar de baja» en la persona que ya no participa.', 'Dar de baja|Reactivar', 'No se borra: queda marcada y la puede reactivar.'],
      ] },
    ],
    avisos: [{ dice: 'Solo el administrador puede editar estos datos', hacer: 'Pídale al administrador que corrija lo que esté mal escrito.' }],
  },
  {
    id: 'protocolito', nombre: 'Protocolito', para: 'AR',
    tareas: [
      { t: 'Tomar un número de trámite', para: 'A', p: [
        ['Antes de empezar: el cliente ya debe tener sus datos generales.', '-', 'Si no los tiene, el sistema no entrega número.'],
        ['Presione «+ Agregar trámite».', 'Agregar trámite', 'Se abre la ventana «Nuevo trámite».'],
        ['Elija al cliente.', CLIENTE_EN_VENTANA, 'Salen primero los que llegaron hoy. Toque su renglón.'],
        ['Si es un poder, elija el tipo.', 'Tipo de poder', 'Revocable o irrevocable. De eso depende lo que se le pide.'],
        ['Si es un poder, suba el Word ya redactado.', 'Elegir archivo .docx', 'El sistema lo revisa y le da sugerencias. Si no es poder, siga.'],
        ['Presione «Guardar» una sola vez.', 'Guardar', 'Espere a ver el número asignado.'],
      ], n: 'Si avisa que el número ya quedó tomado, corrija lo que dice y presione Guardar otra vez: usa el mismo número.' },
      { t: 'Poder revocable o irrevocable: todo lo que se pide', para: 'A', p: [
        ['Primero capture a poderdante y apoderado en Registrar generales.', 'Tipo de acto u operación', 'Cada persona con su papel. Elija el poder que es.', { ir: 'registrar-generales' }],
        ['Después vaya a su expediente y suba la identificación del poderdante.', 'Ej. Juan Pérez, 2733…|Buscar', 'Busque al cliente, entre a «Documentos» y agregue el archivo.', { ir: 'expedientes' }],
        ['Si es irrevocable, suba de ambos identificación y constancia fiscal.', 'css:.exp-clientes', 'Y complete sus datos en «Completar datos».'],
        ['Si es irrevocable, anote al menos un Beneficiario Controlador.', '-', 'En «Completar datos», paso «Beneficiario Controlador», con todos sus datos y documentos.'],
        ['Con todo completo, tome el número en Protocolito.', 'Agregar trámite', 'Si falta algo, el aviso dice qué y lo lleva a completarlo.', { ir: 'protocolito' }],
      ], n: 'Aplica a los clientes registrados a partir del 30 de diciembre de 2026.' },
      { t: 'Buscar y filtrar trámites', p: [buscarTramite('Ej. 14119, Gael, poder, Wilber'), ...FILTROS] },
      { t: 'Descargar el documento del trámite', p: [
        buscarTramite('Ej. 14119, Gael, poder, Wilber'),
        abrirRenglon('del trámite'),
        ['Presione «Descargar» y elija la plantilla.', 'css:.esc-panel-acciones', 'Se llena con los datos capturados. Revísela antes de imprimir.'],
      ] },
      { t: 'Ver el recibo de un trámite', para: 'A', p: [
        buscarTramite('Ej. 14119, Gael, poder, Wilber'),
        abrirRenglon('del trámite'),
        ['Mire el botón del recibo.', 'css:.esc-panel-acciones', `«Recibo»: toque para verlo. «Sin recibo»: aún no se cobra. «Justificado»: no lleva recibo. ${PEDIR_A_RECEPCION}`],
      ] },
      { t: 'Hacer o ver el recibo de un trámite', para: 'R', p: [
        buscarTramite('Ej. 14119, Gael, poder, Wilber'),
        abrirRenglon('del trámite'),
        ['Si dice «Recibo», tóquelo para ver el PDF.', 'Recibo|css:.esc-panel-acciones'],
        ['Si dice «No tiene recibo», tóquelo.', 'No tiene recibo|css:.esc-panel-acciones', 'Se abre una ventana con las opciones.'],
        ['Presione «Generar recibo».', 'Generar recibo', 'Lo lleva a la pantalla de recibos con los datos del trámite ya puestos.'],
      ] },
      { t: 'Vincular un recibo que ya estaba hecho', para: 'R', p: [
        buscarTramite('Ej. 14119, Gael, poder, Wilber'),
        abrirRenglon('del trámite sin recibo'),
        ['Presione «No tiene recibo».', 'No tiene recibo|css:.esc-panel-acciones', 'Si en su lugar dice «Recibo», ese ya tiene: elija otro renglón.'],
        ['Presione «Adjuntar recibo existente».', 'Adjuntar recibo existente'],
        ['Búsquelo por folio, cliente o fecha y selecciónelo.', 'Buscar por folio, cliente o fecha (AAAA-MM-DD)'],
        ['Presione «Vincular a este trámite».', 'Vincular a este trámite', 'Antes revise que el cliente y el importe coincidan.'],
      ] },
      { t: 'Entregar un trámite al cliente', para: 'R', p: [
        buscarTramite('Ej. 14119, Gael, poder, Wilber'),
        abrirRenglon('del trámite'),
        ['Presione «Entregar».', 'Entregar|Entregado|css:.esc-panel-acciones', 'Si dice «Entregado», ese ya se entregó: elija otro renglón.'],
        ['Escriba el teléfono de quien recibe.', 'Teléfono'],
        ['Anote quién se lo lleva.', 'Notas', 'Nombre y relación con el cliente.'],
        ['Presione «Entregar» para confirmar.', 'Entregar'],
      ] },
      { t: 'Mandar el expediente a recepción', para: 'A', p: [
        buscarTramite('Ej. 14119, Gael, poder, Wilber'),
        abrirRenglon('del trámite'),
        ['Presione «Enviar a recepción».', 'Enviar a recepción|css:.esc-panel-acciones', 'Solo sale si el expediente está con usted.'],
        ['Lleve el expediente en papel.', '-', 'Recepción lo marca como recibido y queda registrado.'],
      ] },
      { t: 'Recibir o regresar el expediente en papel', para: 'R', p: [
        buscarTramite('Ej. 14119, Gael, poder, Wilber'),
        abrirRenglon('del trámite'),
        ['Cuando lo tenga en la mano, presione «Marcar recibido».', 'Marcar recibido|css:.esc-panel-acciones'],
        ['Para regresarlo, presione «Entregar a» con el nombre del abogado.', 'Entregar a|css:.esc-panel-acciones', 'El abogado confirma desde su sesión.'],
      ] },
      { t: 'Importar trámites desde Excel', para: 'A', p: [
        ['Presione «Importar Excel».', 'Importar Excel', 'Elija el archivo .xlsx, .xls o .csv.'],
        ['Espere el resultado.', '-', 'Dice cuántos entraron y cuáles tuvieron error. No cierre la pantalla.'],
      ] },
      { t: 'Exportar el protocolito', para: 'R', p: [
        ['Presione «Exportar protocolito».', 'Exportar protocolito'],
        ['Elija desde y hasta qué fecha.', 'Desde'],
        ['Si quiere, filtre por cliente o abogado.', 'Cliente (contiene)'],
        ['Presione «Exportar Excel» o «Exportar PDF».', 'Exportar Excel'],
      ] },
    ],
    avisos: [
      { dice: 'Este cliente no tiene datos generales capturados', hacer: 'Acepte ir a capturarlos y vuelva a tomar el número.' },
      { dice: 'Tiene que completar estos datos', hacer: 'Acepte ir a completarlos, llene lo que dice el aviso y vuelva a intentar.' },
      { dice: 'Ya tiene 5 o más trámites sin recibo', hacer: 'Pida a recepción que ponga los recibos pendientes.' },
      { dice: 'Protocolito está deshabilitado', hacer: 'Está en solo lectura por decisión de administración.' },
    ],
  },
  {
    id: 'Escrituras', nombre: 'Escrituras', para: 'AR',
    tareas: [
      { t: 'Tomar un número de escritura', para: 'A', p: [
        ['Presione «+ Agregar escritura».', 'Agregar escritura', 'Se abre la ventana «Nueva escritura».'],
        ['Elija al cliente.', CLIENTE_EN_VENTANA, 'Solo salen los que quedaron como Iniciar o Finalizar trámite.'],
        ['Revise el tipo de trámite.', 'Tipo de trámite', 'Se toma del cliente; puede cambiarlo.'],
        ['Revise la fecha.', 'Fecha'],
        ['Revise el abogado responsable.', 'Abogado responsable'],
        ['Si lleva importes, presione «Elegir presupuesto».', 'Elegir presupuesto', 'Compraventa, donación y adjudicación lo exigen. Si no tiene, hágalo antes en Presupuesto.'],
        ['Revise el volumen.', 'Volumen', 'El sistema pone el vigente.'],
        ['Revise «Folio desde».', 'Folio desde', 'Es el siguiente disponible.'],
        ['Escriba «Folio hasta».', 'Folio hasta', 'El último folio que ocupa la escritura. No puede ser igual al primero.'],
        ['Si es testamento, ponga hora de inicio y fin.', 'Hora inicio (HH:mm)', 'Si no es testamento, siga.'],
        ['Si es poder, suba el Word.', 'Elegir archivo .docx', 'Si no es poder, siga.'],
        ['Presione «Guardar» una sola vez.', 'Guardar', 'Confirme los folios cuando se lo pregunte.'],
      ], n: 'Para un poder revocable o irrevocable se exigen los mismos datos y documentos que en Protocolito.' },
      { t: 'Revisar un poder antes de guardar', para: 'A', p: [
        ['Presione «+ Agregar escritura».', 'Agregar escritura'],
        ['Elija al cliente del poder.', CLIENTE_EN_VENTANA],
        ['Presione «Elegir archivo .docx» y suba el Word.', 'Elegir archivo .docx', 'Espere unos segundos a que lo revise.'],
        ['Presione «Ver documento y sugerencias».', 'Ver documento y sugerencias', 'Toque una sugerencia para ir a esa parte del texto. La decisión es suya.'],
      ] },
      { t: 'Buscar y filtrar escrituras', p: [buscarTramite('Ej. 48, Carlos Alberto, poder, Alexa'), ...FILTROS] },
      { t: 'Descargar el documento de una escritura', p: [
        buscarTramite('Ej. 48, Carlos Alberto, poder, Alexa'),
        abrirRenglon('de la escritura'),
        ['Presione «Descargar» y elija la plantilla.', 'css:.esc-panel-acciones', 'Se llena con los datos capturados. Revísela antes de imprimir.'],
      ] },
      { t: 'Anotar qué documentos faltan', p: [
        buscarTramite('Ej. 48, Carlos Alberto, poder, Alexa'),
        abrirRenglon('de la escritura'),
        ['Presione «Ver estatus y documentos».', 'Ver estatus y documentos', 'Se abre el estatus, con varias pestañas.', VENTANA],
        ['Entre a «Documentación».', 'Documentación', 'Arriba dice cuántos van y cuántos faltan. Marque los que ya entregaron.'],
        ['Escriba el documento que falta.', 'Documento que falta', 'Ejemplo: INE del comprador, predial actualizado.'],
        ['Presione «Agregar».', 'Agregar'],
        ['Presione «Guardar».', 'Guardar', 'Si cierra sin guardar se pierden los cambios.'],
      ] },
      { t: 'Ver el expediente digital desde la escritura', para: 'A', p: [
        abrirRenglon('de la escritura'),
        ['Presione «Ver estatus y documentos».', 'Ver estatus y documentos', '', VENTANA],
        ['Entre a «Expediente digital».', 'Expediente digital', 'Los documentos del cliente sin salir de la escritura.'],
      ] },
      { t: 'Registrar pagos de la operación y el canal', p: [
        abrirRenglon('de la escritura'),
        ['Presione «Ver estatus y documentos».', 'Ver estatus y documentos', '', VENTANA],
        ['Entre a «Pago y canal».', 'Pago y canal'],
        ['Elija el canal de atención.', 'Canal de atención', 'Presencial, por representante o a distancia.'],
        ['Presione «+ Agregar pago».', 'Agregar pago'],
        ['Elija forma, monto y fecha.', 'Forma de pago', 'Capture cada pago de la operación por separado.'],
        ['Presione «Guardar pago».', 'Guardar pago'],
        ['Si la pide, descargue la declaración para firma.', 'Declaración para firma (PDF)'],
      ] },
      { t: 'Poner notas y fecha de envío', p: [
        abrirRenglon('de la escritura'),
        ['Presione «Ver estatus y documentos».', 'Ver estatus y documentos', '', VENTANA],
        ['Entre a «Notas».', 'Notas'],
        ['Si ya se envió, ponga la «Fecha envío NTD».', 'Fecha envío NTD'],
        ['Escriba el comentario.', 'Comentario'],
        ['Presione «Agregar» y luego «Guardar».', 'Agregar|Guardar'],
      ] },
      { t: 'Ver recibos, presupuesto y saldo', p: [
        abrirRenglon('de la escritura'),
        ['Presione «Ver estatus y documentos».', 'Ver estatus y documentos', '', VENTANA],
        ['Entre a «Recibos».', 'Recibos', 'Arriba: total de la escritura, lo abonado y el saldo.'],
        ['Para ver el presupuesto, presione «Ver presupuesto».', 'Ver presupuesto'],
        ['En cada recibo presione «Ver PDF».', 'Ver PDF', 'Si no aparece alguno, presione «Refrescar».'],
      ] },
      { t: 'Adjuntar recibos a la escritura', para: 'R', p: [
        abrirRenglon('de la escritura'),
        ['Presione «Ver estatus y documentos».', 'Ver estatus y documentos', '', VENTANA],
        ['Entre a «Recibos».', 'Recibos'],
        ['Presione «Adjuntar recibos».', 'Adjuntar recibos'],
        ['Busque y marque los recibos.', 'Ej. E22A, 14, Juan o 2026-12-23', 'Puede marcar varios.'],
        ['Presione «Adjuntar» para confirmar.', 'Adjuntar', 'Se activa al marcar al menos un recibo.'],
      ] },
      { t: 'Revisar el cumplimiento PLD', p: [
        abrirRenglon('de la escritura'),
        ['Presione «Ver estatus y documentos».', 'Ver estatus y documentos', '', VENTANA],
        ['Presione «Cumplimiento PLD».', 'Cumplimiento PLD', 'Dice qué obligaciones tiene ese acto y qué falta.'],
      ] },
      { t: 'Ver el recibo de una escritura', para: 'A', p: [
        buscarTramite('Ej. 48, Carlos Alberto, poder, Alexa'),
        abrirRenglon('de la escritura'),
        ['Mire el botón del recibo.', 'css:.esc-panel-acciones', `«Recibo»: toque para verlo. «Sin recibo»: aún no se cobra. «Justificado»: no lleva recibo. ${PEDIR_A_RECEPCION}`],
      ] },
      { t: 'Hacer el recibo de una escritura', para: 'R', p: [
        buscarTramite('Ej. 48, Carlos Alberto, poder, Alexa'),
        abrirRenglon('de la escritura'),
        ['Presione «No tiene recibo».', 'No tiene recibo|Recibo', 'Si dice «Recibo», ya tiene: tóquelo para verlo.'],
        ['Presione «Generar recibo».', 'Generar recibo', 'Lo lleva a la pantalla de recibos con los datos ya puestos.'],
      ] },
      { t: 'Vincular un recibo que ya estaba hecho', para: 'R', p: [
        buscarTramite('Ej. 48, Carlos Alberto, poder, Alexa'),
        abrirRenglon('de la escritura sin recibo'),
        ['Presione «No tiene recibo».', 'No tiene recibo|css:.esc-panel-acciones', 'Si en su lugar dice «Recibo», ese ya tiene: elija otro renglón.'],
        ['Presione «Adjuntar recibo existente».', 'Adjuntar recibo existente'],
        ['Búsquelo por folio, cliente o fecha y selecciónelo.', 'Buscar por folio, cliente o fecha (AAAA-MM-DD)'],
        ['Presione «Vincular a este control».', 'Vincular a este control', 'Antes revise cliente e importe.'],
      ] },
      { t: 'Entregar una escritura', para: 'R', p: [
        buscarTramite('Ej. 48, Carlos Alberto, poder, Alexa'),
        abrirRenglon('de la escritura'),
        ['Presione «Entregar».', 'Entregar|Entregado|css:.esc-panel-acciones', 'Si dice «Entregado», ese ya se entregó: elija otro renglón.'],
        ['Escriba el teléfono de quien recibe.', 'Teléfono'],
        ['Anote quién se la lleva.', 'Notas', 'Nombre y relación con el cliente.'],
        ['Presione «Entregar» para confirmar.', 'Entregar'],
      ] },
      { t: 'Mandar el expediente a recepción', para: 'A', p: [
        buscarTramite('Ej. 48, Carlos Alberto, poder, Alexa'),
        abrirRenglon('de la escritura'),
        ['Presione «Enviar a recepción».', 'Enviar a recepción|css:.esc-panel-acciones', 'Solo sale si el expediente está con usted.'],
        ['Lleve el expediente en papel.', '-', 'Recepción lo marca como recibido.'],
      ] },
      { t: 'Recibir o regresar el expediente en papel', para: 'R', p: [
        buscarTramite('Ej. 48, Carlos Alberto, poder, Alexa'),
        abrirRenglon('de la escritura'),
        ['Cuando lo tenga en la mano, presione «Marcar recibido».', 'Marcar recibido|css:.esc-panel-acciones'],
        ['Para regresarlo, presione «Entregar a» con el nombre del abogado.', 'Entregar a|css:.esc-panel-acciones'],
      ] },
      { t: 'Folios cancelados o sin entregar (con permiso)', p: [
        abrirRenglon('de la escritura'),
        ['Para inutilizar folios dañados, presione «Cancelar folios».', 'Cancelar folios|css:.esc-panel-acciones', 'Pide justificación y no se puede deshacer. Si no ve el botón, no tiene ese permiso.'],
        ['Para marcar folios pendientes, presione «Folios no entregados».', 'Folios no entregados|css:.esc-panel-acciones', 'Solo lo ve quien tiene ese permiso.'],
      ] },
      { t: 'Exportar escrituras', para: 'R', p: [
        ['Presione «Exportar escrituras».', 'Exportar escrituras'],
        ['Elija desde y hasta qué fecha.', 'Desde'],
        ['Si quiere, filtre por cliente o abogado.', 'Cliente (contiene)'],
        ['Presione «Exportar Excel» o «Exportar PDF».', 'Exportar Excel'],
      ] },
    ],
    avisos: [
      { dice: 'Folio desde y Folio hasta no pueden ser el mismo', hacer: 'En «Folio hasta» escriba el último folio que ocupa la escritura.' },
      { dice: 'Traslape de folio', hacer: 'Esos folios ya los usa otra escritura. Revise el número que indica el aviso.' },
      { dice: 'Tiene 5 o más escrituras sin recibo', hacer: 'Hay que poner recibo o justificante a las pendientes.' },
      { dice: 'Faltan por devolver folios', hacer: 'Entregue los folios marcados; al confirmarse se le habilita.' },
      { dice: 'Este trámite requiere presupuesto', hacer: 'Haga el presupuesto y elíjalo en la escritura.' },
      { dice: 'Tiene que completar estos datos', hacer: 'Acepte ir a completarlos y vuelva a intentar.' },
    ],
  },
  {
    id: 'presupuesto', nombre: 'Presupuesto', para: 'AR',
    tareas: [
      { t: 'Hacer un presupuesto', p: [
        ['Elija al cliente.', 'Cliente', 'Si no existe, use «+ Cliente express».'],
        ['Elija el tipo de trámite.', 'Tipo de trámite', 'De esto dependen los cargos.'],
        ['Elija el año de derechos de registro.', 'Año Derechos Registro'],
        ['Revise el responsable o abogado.', 'Responsable / Abogado'],
        ['Escriba el valor de operación.', 'Valor de operación', 'Es el precio de la operación.'],
        ['Escriba el valor del terreno.', 'Valor Terreno'],
        ['Escriba el valor de la construcción.', 'Valor Construcción', 'Terreno más construcción debe dar el valor de operación.'],
        ['Revise el porcentaje de honorarios.', 'Porcentaje honorarios|Honorarios'],
        ['Revise los cargos y ajústelos si hace falta.', 'Cargos', 'Traslación de dominio, registro público y gastos.'],
        ['Anote observaciones.', 'Observaciones'],
        ['Revise el total y presione «Guardar presupuesto».', 'Guardar presupuesto', 'Máximo 2 al día para el mismo cliente.'],
      ] },
      { t: 'Dar de alta un cliente express', p: [
        ['Presione «+ Cliente express».', 'Cliente express', 'Para quien solo quiere cotizar y no está registrado.'],
        ['Escriba su nombre.', 'Nombre(s)'],
        ['Escriba su apellido paterno.', 'Apellido paterno'],
        ['Escriba su apellido materno.', 'Apellido materno'],
        ['Presione «Guardar cliente».', 'Guardar cliente', 'Queda elegido en el presupuesto y a su nombre.'],
      ] },
      { t: 'Ver o reimprimir un presupuesto', p: [
        ['Presione «Consultar presupuestos».', 'Consultar presupuestos'],
        ['Búsquelo por cliente, número o trámite.', 'Buscar por cliente, número de cliente, trámite o ID…'],
        ['Presione «Ver PDF».', 'Ver PDF', 'Desde ahí lo imprime o lo guarda.'],
      ], n: 'Modificar un presupuesto ya guardado solo lo puede hacer el administrador.' },
    ],
    avisos: [
      { dice: 'Ya tiene 2 presupuestos hoy', hacer: 'No se permiten más de 2 al día para el mismo cliente. Pida el permiso al administrador.' },
      { dice: 'La suma debe ser igual al valor de operación', hacer: 'Corrija el terreno o la construcción.' },
    ],
  },
  {
    id: 'recibo', nombre: 'Generar recibo', para: 'R',
    tareas: [
      { t: 'Cobrar un trámite (hacer recibo)', p: [
        ['Revise la fecha.', 'Fecha'],
        ['Elija si es escritura o protocolito.', 'Tipo de trámite'],
        ['Busque el trámite en la lista.', 'Buscar en la lista', 'Se llenan cliente y abogado.'],
        ['Revise quién paga.', 'Recibí de', 'Puede ser otra persona distinta del cliente.'],
        ['Revise el abogado responsable.', 'Abogado responsable'],
        ['Revise el concepto.', 'Concepto'],
        ['Escriba el total del trámite.', 'Total del trámite', 'En escrituras con presupuesto se toma de ahí. Si ya hubo pagos no se cambia.'],
        ['Escriba cuánto abona hoy.', 'Abono (este recibo)', 'Puede ser una parte. No puede pasar del máximo que aparece abajo.'],
        ['Elija la forma de pago.', 'Forma de pago'],
        ['Revise el resumen y presione «Guardar y generar PDF».', 'Guardar y generar PDF'],
        ['Imprima o guarde el PDF.', 'Imprimir / Guardar PDF', 'El de escritura se envía solo por WhatsApp.'],
      ] },
      { t: 'Cobrar el resto de un trámite (segundo abono)', p: [
        ['Elija escritura o protocolito.', 'Tipo de trámite'],
        ['Busque el mismo trámite.', 'Buscar en la lista', 'A la derecha salen los pagos anteriores y lo que falta.'],
        ['Escriba el abono de hoy.', 'Abono (este recibo)', 'No puede pasar del saldo.'],
        ['Elija la forma de pago.', 'Forma de pago'],
        ['Presione «Guardar y generar PDF».', 'Guardar y generar PDF'],
      ] },
      { t: 'Cobrar con dos formas de pago', p: [
        ['Elija el trámite.', 'Buscar en la lista'],
        ['Escriba el abono total.', 'Abono (este recibo)'],
        ['Presione «+ Pagó con más de una forma».', 'Pagó con más de una forma'],
        ['Ponga cada forma con su monto.', 'Monto', 'La suma debe dar el abono.'],
        ['Presione «Guardar y generar PDF».', 'Guardar y generar PDF'],
      ] },
      { t: 'Consultar precios de referencia', p: [
        ['Presione «Ver precios de referencia».', 'Ver precios de referencia', 'Son honorarios sin impuestos. Sale en constitución de sociedades.'],
      ] },
    ],
    avisos: [
      { dice: 'No se permiten recibos menores a $100', hacer: 'Revise la cantidad. Si es correcta, el administrador puede dar el permiso.' },
      { dice: 'El abono está en cero y no se puede cambiar', hacer: 'El trámite ya está liquidado. Vea sus pagos a la derecha.' },
      { dice: 'Revise los campos marcados', hacer: 'Falta algo obligatorio: está en rojo.' },
    ],
  },
  {
    id: 'recibos-consultar', nombre: 'Consultar recibos', para: 'R',
    tareas: [
      { t: 'Buscar y reimprimir un recibo', p: [
        ['Escriba cliente, folio, trámite o importe.', 'Buscar cliente, folio, trámite, importe…|Buscar'],
        ['Toque el renglón del recibo.', FILAS, 'A la derecha sale su detalle.', PANEL],
        ['Presione «Abrir PDF».', 'Abrir PDF', 'Desde ahí lo imprime.'],
      ] },
      { t: 'Ver los recibos de un periodo', p: [
        ['Ponga la fecha inicial en «Desde».', 'Desde'],
        ['Ponga la fecha final en «Hasta».', 'Hasta'],
        ['Presione «Limpiar» para volver a verlos todos.', 'Limpiar'],
      ] },
      { t: 'Exportar recibos a Excel', p: [
        ['Presione «Exportar Excel».', 'Exportar Excel', 'Se abre la ventana de exportación.', VENTANA],
        ['Elija desde y hasta qué fecha.', 'Desde'],
        ['Si quiere solo de ciertos abogados, márquelos.', 'Buscar abogado (texto)'],
        ['Presione «Exportar».', 'Exportar'],
      ] },
      { t: 'Ver por qué se canceló un recibo', p: [
        ['Busque el recibo cancelado.', 'Buscar'],
        ['Toque su renglón.', FILAS, '', PANEL],
        ['Presione «Ver motivo».', 'Ver motivo', 'Cancelar un recibo solo lo hace el administrador.'],
      ] },
    ],
    avisos: [{ dice: 'Se muestran los 5,000 más recientes', hacer: 'Use las fechas «Desde» y «Hasta» para ver los anteriores.' }],
  },
  {
    id: 'calendario', nombre: 'Calendario', para: 'AR',
    tareas: [
      { t: 'Ver las citas', p: [
        ['Cambie entre mes, semana y día.', 'css:.fc-toolbar|Semana', 'Con las flechas avanza o regresa; «Hoy» lo trae al día actual.'],
        ['Toque una cita para ver su detalle.', 'css:.cal-ev|css:.fc-view-harness'],
      ] },
      { t: 'Buscar una cita', p: [
        ['Escriba el nombre del cliente o del abogado.', 'Buscar… Ej. nombre del cliente o del abogado|Buscar'],
        ['Toque el resultado para abrirla.', '-'],
      ] },
      { t: 'Crear una cita', p: [
        ['Presione «Nuevo evento».', 'Nuevo evento'],
        ['Escriba el título.', 'Título', 'Ejemplo: Firma de escritura, Juan Pérez.'],
        ['Elija el calendario.', 'Calendario'],
        ['Ponga fecha y hora de inicio.', 'Inicio'],
        ['Revise el fin.', 'Fin'],
        ['Elija la sala o «Sin sala».', 'Sala', 'Hay que elegir una de las dos.'],
        ['Si invita a alguien, escriba su correo y Enter.', 'Asistentes'],
        ['Anote los detalles.', 'Descripción', 'Asunto y documentos que debe traer.'],
        ['Presione «Guardar».', 'Guardar', 'Aparece también en Outlook.'],
      ] },
      { t: 'Cambiar la sala de una cita', p: [
        ['Toque la cita.', 'css:.cal-ev|css:.fc-view-harness', '', VENTANA],
        ['En «Sala apartada» póngala, cámbiela o quítela.', 'Sala apartada', 'Solo sale en citas que todavía no pasan y que no son de todo el día.'],
      ] },
      { t: 'Eliminar una cita', para: 'R', p: [
        ['Toque la cita.', 'css:.cal-ev|css:.fc-view-harness'],
        ['Presione «Eliminar cita».', 'Eliminar cita'],
        ['Confirme con «Sí, eliminar».', 'Sí, eliminar', 'Se borra también de Outlook y no se puede deshacer.'],
      ] },
      { t: 'No aparecen las citas nuevas', p: [
        ['Presione «Actualizar».', 'Actualizar', 'Trae de Outlook lo que cambió.'],
        ['Revise que estén marcados los calendarios.', 'Todos|Solo principal|css:.cal-filtros > .ui-campo', 'Abra la lista de calendarios; abajo están «Todos» y «Solo principal».'],
      ] },
    ],
    avisos: [{ dice: 'Outlook desconectado', hacer: 'Presione el botón para conectar o «Reintentar». Si sigue igual, avise al administrador.' }],
  },
  {
    id: 'expedientes', nombre: 'Expedientes digitales', para: 'A',
    tareas: [
      { t: 'Abrir un expediente y ver qué falta', p: [
        ['Busque al cliente por nombre o número.', 'Ej. Juan Pérez, 2733…|Buscar'],
        ['Toque su nombre en la lista.', 'css:.exp-clientes', 'El triángulo indica que le faltan datos; la palomita, que está completo.', { hasta: '.exp-ficha' }],
        ['Arriba salen cuántos datos y documentos le faltan.', 'css:.exp-mini', 'Toque cualquiera de esos números para ir a verlo.'],
        ['En «Resumen» revise cada persona.', 'css:.exp-resumen', '«Completar datos» llena lo que falta; «Subir documento» agrega el archivo.'],
        ['Si es de riesgo alto, presione «Ver qué falta».', 'Ver qué falta|css:.exp-resumen', 'Ese botón solo sale en clientes de riesgo alto. Lista cada pendiente con su botón.'],
      ] },
      { t: 'Completar identificación, beneficiario, operaciones y riesgo', p: [
        ['Busque y toque al cliente.', 'css:.exp-clientes', '', { hasta: '.exp-ficha' }],
        ['Entre a «Completar datos».', 'Completar datos', 'Si hay varias personas, elija arriba a cuál.'],
        ['Paso «Identificación».', 'css:.exp-paso:nth-of-type(1)', 'Nombre del documento, quién lo emite y su número.'],
        ['Paso «Beneficiario Controlador».', 'css:.exp-paso:nth-of-type(2)', 'Indique si alguien más se beneficia del acto o lo controla. Si sí, capture sus datos.'],
        ['Paso «Operaciones».', 'css:.exp-paso:nth-of-type(3)', 'Cuánto estima operar, de dónde vienen los recursos y para qué son.'],
        ['Paso «Grado de riesgo».', 'css:.exp-paso:nth-of-type(4)', 'Uso interno; el cliente no lo ve.'],
        ['Guarde cada paso antes de pasar al siguiente.', 'Guardar|css:.exp-card', 'Si cambia algo ya guardado, le pide el motivo.'],
      ] },
      { t: 'Indicar quién solicita el instrumento', p: [
        ['Busque y toque al cliente.', 'css:.exp-clientes', '', { hasta: '.exp-ficha' }],
        ['Entre a «Completar datos».', 'Completar datos'],
        ['Entre al paso «Solicitante».', 'Solicitante'],
        ['Elija a la persona, o «Otra persona» y capture sus datos.', 'Solicitante'],
        ['Presione «Guardar solicitante».', 'Guardar solicitante'],
      ] },
      { t: 'Anotar herederos, legatarios o fideicomisarios', p: [
        ['Busque y toque al cliente.', 'css:.exp-clientes', '', { hasta: '.exp-ficha' }],
        ['Entre a «Completar datos».', 'Completar datos'],
        ['Entre al paso «Beneficiarios».', 'Beneficiarios', 'Solo aplica en testamentos y fideicomisos.'],
        ['Escriba el nombre, elija el tipo y presione «Anotar beneficiario».', 'Nombre del beneficiario'],
        ['Cuando se presente, use «Se presentó» y capture sus datos.', 'Se presentó|Editar datos', 'Con «Dar de baja» se retira sin borrarlo.'],
      ] },
      { t: 'Subir documentos', p: [
        ['Busque y toque al cliente.', 'css:.exp-clientes', '', { hasta: '.exp-ficha' }],
        ['Entre a «Documentos».', 'Documentos', 'Arriba salen los documentos básicos del trámite y cuáles faltan.'],
        ['Presione «Agregar documentos».', 'Agregar documentos', 'PDF, JPG o PNG. En tableta puede tomar foto.'],
        ['En cada archivo elija el tipo.', 'Tipo', 'Identificación, constancia fiscal, comprobante de domicilio…'],
        ['Elija de qué persona es.', 'Persona', 'Si es del beneficiario, elíjalo a él.'],
        ['Elija a qué trámite aplica.', 'Aplica a', 'Si sirve para todo, déjelo como general del cliente.'],
        ['Presione «Subir» y espere.', 'Subir', 'No cierre la pantalla hasta que termine.'],
      ] },
      { t: 'Ver o descargar un documento', p: [
        ['Busque y toque al cliente.', 'css:.exp-clientes', '', { hasta: '.exp-ficha' }],
        ['Entre a «Documentos».', 'Documentos'],
        ['Busque en el «Historial de escaneos».', 'Ej. INE, predial, Juan, escritura 48…'],
        ['Abra el grupo y presione «Ver» o «Descargar».', 'Historial de escaneos', 'Anular un documento mal subido lo hace el administrador.'],
      ] },
      { t: 'Cuestionario de un cliente de riesgo alto', p: [
        ['Busque y toque al cliente.', 'css:.exp-clientes', '', { hasta: '.exp-ficha' }],
        ['Presione «Ver qué falta».', 'Ver qué falta', 'Solo sale en clientes de riesgo alto. Para los demás, el cuestionario se descarga en «Consultar generales».'],
        ['En el cuestionario presione «Descargar».', 'Descargar', 'Que lo firme el cliente.'],
        ['Presione «Subir» y adjunte el firmado.', 'Subir'],
      ] },
      { t: 'Ver los cambios de datos y los movimientos', p: [
        ['Busque y toque al cliente.', 'css:.exp-clientes', '', { hasta: '.exp-ficha' }],
        ['En «Resumen», presione «Historial generales» en la persona.', 'Historial generales', 'Qué dato cambió, quién y por qué.'],
        ['Cierre la ventana y entre a «Historial».', 'css:.ui-segmentos[aria-label="Sección del expediente"] > button:last-child', 'Todo lo que se ha hecho en el expediente: archivos, datos y alertas.'],
      ] },
      { t: 'Avisos de 24 horas (solo el abogado)', p: [
        ['Busque y toque al cliente.', 'css:.exp-clientes', '', { hasta: '.exp-ficha' }],
        ['Entre a «Avisos PLD».', 'Avisos PLD', 'Si no ve la pestaña, su usuario no la tiene.'],
        ['Si detectó algo urgente, presione «Nuevo aviso de 24 horas».', 'Nuevo aviso de 24 horas'],
        ['Elija el motivo.', 'Motivo'],
        ['Indique cuándo se conoció.', '¿Cuándo se conoció?', 'Desde ese momento corren las 24 horas.'],
        ['Describa qué se detectó.', 'Qué se detectó'],
        ['Presione «Registrar» y avise al notario.', 'Registrar'],
        ['Al presentarlo, guarde el folio y el acuse.', 'Folio del acuse'],
      ] },
    ],
    avisos: [
      { dice: 'Primero registre sus datos generales', hacer: 'Presione «Registrar sus datos generales»: lo lleva a capturarlos.' },
      { dice: 'Solo el abogado asignado puede modificar este expediente', hacer: 'Pídalo al abogado asignado o al administrador.' },
      { dice: 'El archivo excede el tamaño', hacer: 'Vuelva a escanear con menor calidad o divida el documento.' },
    ],
  },
  {
    id: 'consolidado', nombre: 'Consolidado y alertas', para: 'A',
    tareas: [
      { t: 'Atender una alerta', p: [
        ['Entre a «Alertas».', 'Alertas', 'Lo que hay que revisar, separado por cliente.'],
        ['Toque el renglón de la alerta.', 'css:table tbody tr', 'Se abre con lo que se detectó.', VENTANA],
        ['Lea qué se detectó y revise al cliente.', '-', 'Puede usar «Ver cliente».'],
        ['Escriba qué revisó y su conclusión.', 'Qué se revisó / conclusión'],
        ['Presione «Marcar atendida» o «Descartar».', 'Marcar atendida|Confirmar coincidencia', 'Queda su nombre y la fecha.'],
      ] },
      { t: 'Buscar alertas de un cliente o de un tipo', p: [
        ['Entre a «Alertas».', 'Alertas'],
        ['Elija el cliente, el tipo o el estado.', 'Cliente'],
        ['O escriba en el buscador.', 'Ej. Juan, SAT, efectivo…|Buscar'],
        ['Cambie entre «Por atender» y «Ya resueltas».', 'Por atender|Ya resueltas'],
      ] },
      { t: 'Ver el riesgo y lo acumulado de un cliente', p: [
        ['Entre a «Clientes».', 'Clientes'],
        ['Busque al cliente.', 'Ej. Juan Pérez, RFC, escritura 48…|Buscar'],
        ['Toque su renglón.', 'css:table.ui-clientes tbody tr', 'Se abre su ficha.', { hasta: '.ui-segmentos[aria-label="Sección"]' }],
        ['Revise «Riesgo», «Perfil transaccional», trámites y alertas.', 'css:.ui-segmentos[aria-label="Sección"]', 'Ahí está el grado, por qué, y lo acumulado en 6 meses.'],
        ['Presione «Volver» para regresar a la lista.', 'Volver'],
      ] },
      { t: 'Filtrar clientes por riesgo, monto o alertas', p: [
        ['Entre a «Clientes».', 'Clientes'],
        ['Filtre por grado de riesgo.', 'Grado de riesgo'],
        ['Filtre por identificación o por acumulado.', 'Identificación|Acumulado', 'A un lado también puede dejar solo los que tienen alertas.'],
        ['Cambie el orden.', 'Ordenar por'],
      ] },
      { t: 'Buscar en listas oficiales', p: [
        ['Entre a «Listas y búsqueda».', 'Listas y búsqueda'],
        ['Escriba nombre, razón social, RFC o CURP.', 'Nombre, razón social, RFC o CURP', 'Mínimo 3 letras.'],
        ['Presione «Buscar».', 'Buscar'],
        ['Presione «Ver resultados».', 'Ver resultados'],
        ['Si hay coincidencia, confirme que sea la misma persona.', '-', 'Compare fecha de nacimiento y RFC, y avise al notario.'],
      ] },
    ],
    avisos: [{ dice: 'Coincidencia en listas sin revisar', hacer: 'No continúe el trámite hasta revisar si es la misma persona y avisar al notario.' }],
  },
  {
    id: 'custodia', nombre: 'Custodia de documentos', para: 'AR',
    tareas: [
      { t: 'Saber dónde está un expediente', p: [
        ['Entre a «Estado actual».', 'Estado actual'],
        ['Busque por cliente, abogado o número.', 'Ej. Juan Pérez, Wilber, 14119…|Buscar'],
        ['Mire la columna «Estado».', 'Estado', 'Con abogado, enviado a recepción, en recepción o pendiente de confirmar.'],
      ] },
      { t: 'Mandar un expediente a recepción', para: 'A', p: [
        ['Busque el trámite.', 'Ej. Juan Pérez, Wilber, 14119…|Buscar'],
        ['Presione «Enviar a recepción».', 'Enviar a recepción'],
        ['Lleve el expediente en papel.', '-', 'Recepción debe marcarlo como recibido.'],
      ] },
      { t: 'Confirmar que le regresaron un expediente', para: 'A', p: [
        ['Cuando lo tenga en la mano, busque el trámite.', 'Ej. Juan Pérez, Wilber, 14119…|Buscar'],
        ['Presione «Confirmo que lo recibí».', 'Confirmo que lo recibí', 'Solo puede confirmarlo quien lo recibe. También está en el aviso «Por confirmar» de arriba.'],
      ] },
      { t: 'Recibir un expediente', para: 'R', p: [
        ['Cuando lo tenga en la mano, busque el trámite.', 'Ej. Juan Pérez, Wilber, 14119…|Buscar'],
        ['Presione «Marcar recibido».', 'Marcar recibido', 'También desde el aviso «Por recibir» de arriba.'],
      ] },
      { t: 'Regresar un expediente al abogado', para: 'R', p: [
        ['Busque el trámite.', 'Ej. Juan Pérez, Wilber, 14119…|Buscar'],
        ['Presione «Entregar a» con el nombre del abogado.', 'Entregar a|Entregar al abogado'],
        ['Entréguele el expediente.', '-', 'Queda pendiente hasta que él confirme desde su sesión.'],
      ] },
      { t: 'Ver todos los movimientos', p: [
        ['Entre a «Historial completo».', 'Historial completo'],
        ['Busque por trámite o cliente.', 'Ej. 14119, Wilber, Juan Pérez…|Buscar'],
        ['Filtre por tipo o por acción.', 'Acción'],
      ] },
    ],
    avisos: [],
  },
  {
    id: 'gestiones', nombre: 'Gestiones especiales', para: 'AR',
    tareas: [
      { t: 'Registrar los documentos de una entrega', p: [
        ['Presione «+ Agregar trámite».', 'Agregar trámite'],
        ['Escriba quién entregó.', 'Entrego'],
        ['Ponga la fecha.', 'Fecha'],
        ['Elija el tipo de documento.', 'Tipo de documento', 'Aforo, uso de suelo, etc.'],
        ['Capture las hojas.', 'Hojas'],
        ['Capture la cantidad y el costo.', 'Cantidad'],
        ['Para más documentos use «Agregar otro documento».', 'Agregar otro documento'],
        ['Adjunte el soporte de la entrega.', 'css:.MuiDialog-root input[type="file"] ~ *|Soporte', 'Es obligatorio y vale para todas las filas.'],
        ['Presione «Guardar».', 'Guardar'],
      ] },
      { t: 'Buscar una entrega y ver sus documentos', p: [
        ['Escriba quién entregó.', 'Buscar por Entrego…'],
        ['Presione «Ver» o «Soporte» en el renglón.', 'Ver|Soporte'],
        ['Desde la vista previa puede descargarlo.', '-', 'Corregir o eliminar un renglón lo hace el administrador.'],
      ] },
      { t: 'Importar entregas desde Excel', p: [
        ['Presione «Importar Excel».', 'Importar Excel', 'Elija el archivo .xlsx.'],
        ['Espere el resultado.', '-'],
      ] },
      { t: 'Consultar facturas y acuses', p: [
        ['Presione «Facturas».', 'Facturas'],
        ['Presione «Ver» en la factura para ver sus documentos.', 'Ver'],
        ['Con «Ver acuse» abre el acuse del SAT.', 'Ver acuse'],
      ] },
      { t: 'Armar una factura', para: 'R', p: [
        ['Presione «Nueva factura».', 'Nueva factura'],
        ['Elija el periodo y presione «Buscar documentos».', 'Buscar documentos'],
        ['Marque los documentos que van en la factura.', '-', 'Solo salen los que no están en otra factura.'],
        ['Escriba el número de factura.', 'Número de factura'],
        ['Ponga la fecha de la factura.', 'Fecha de factura'],
        ['Presione «Crear factura».', 'Crear factura'],
      ] },
      { t: 'Completar pedido, entrada y acuse', para: 'R', p: [
        ['Presione «Facturas».', 'Facturas'],
        ['Capture «Pedido» cuando llegue y guárdelo.', 'Pedido'],
        ['Capture «Entrada» y guárdela.', 'Entrada'],
        ['Presione «Subir acuse».', 'Subir acuse', 'Cambiar lo ya capturado lo hace el administrador.'],
      ] },
      { t: 'Exportar a Excel', p: [
        ['Presione «Exportar Excel».', 'Exportar Excel', '', VENTANA],
        ['Elija las fechas.', 'Desde', 'Vacías exportan todo.'],
        ['Presione «Exportar Excel» para descargar.', 'Exportar Excel'],
      ] },
    ],
    avisos: [],
  },
];

const aplica = (para, rol) => !para || para.includes(rol);

export default function guiaPara(rol) {
  return SECCIONES.filter((s) => aplica(s.para, rol)).map((s) => ({ ...s, tareas: s.tareas.filter((t) => aplica(t.para, rol)) }));
}
