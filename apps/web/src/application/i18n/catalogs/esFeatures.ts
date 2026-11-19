// Spanish copy for the remote controls, Amendment Watch, trial families, Report Snap, reminders,
// the Airplane Challenge, the vault lock, the brief PDF and the Model Report Card (translation of
// enFeatures.ts). Never "elegible" (invariant I7).
import type { Translation } from '../translate';

export const esFeatures = {
  config: {
    turnedOff: 'Esto está desactivado por ahora.',
    turnedOffBody: 'Todo lo demás en Inclusion sigue funcionando. Inténtelo más tarde.',
    updateTitle: 'Actualice Inclusion',
    updateBody:
      'Esta versión de Inclusion es demasiado antigua para usarla. Vuelva a cargar la página para obtener la última versión. Sus datos se quedan en este dispositivo.',
    updateButton: 'Volver a cargar',
    updateVersion: 'Esta versión: {current}. Necesaria: {minimum} o más reciente.',
  },
  counts: {
    title: 'Recuentos anónimos',
    lede: 'Dos recuentos opcionales nos ayudan a ver cómo funciona Inclusion en dispositivos reales. Cada uno es solo un total en nuestro servidor, nunca una ficha sobre usted.',
    usageLabel: 'Compartir recuentos de uso anónimos',
    usageBody:
      'Cuenta por qué vía se hizo cada revisión con IA (en este dispositivo, en el respaldo privado en la nube o solo con reglas), cuánto tardó y por qué se usó un respaldo. Se envía como mucho una vez por revisión.',
    impactLabel: 'Contar mis revisiones en los totales públicos',
    impactBody:
      'Suma uno a los totales públicos de revisiones hechas, resúmenes compartidos y toques en «Contactar con este estudio». Desactivado salvo que lo active.',
    impactDemo: 'Las revisiones de la demo nunca cuentan en los totales públicos.',
    never:
      'Nunca se envía: sus datos, sus preguntas, qué ensayos miró ni la hora del día. Cada envío aparece en el registro de abajo.',
  },
  amend: {
    title: 'Qué cambió en este estudio',
    updatesTitle: 'Novedades en sus ensayos',
    updatesBody: 'Con la última lista de ensayos, estos estudios cambiaron para usted:',
    changedOn: 'Cambió sus criterios el {date}.',
    changed: 'Cambió sus criterios.',
    sitesOne: 'Cambió {count} centro del estudio.',
    sitesOther: 'Cambiaron {count} centros del estudio.',
    groupChanged: 'Su grupo: {from} → {to}.',
    groupSame: 'Su grupo no cambió.',
    sectionChangedOn: 'Este estudio cambió sus criterios el {date}.',
    sectionChanged: 'Este estudio cambió sus criterios en la última lista de ensayos.',
    kinds: {
      ADDED: 'Regla nueva',
      REMOVED: 'Regla eliminada',
      CHANGED: 'Regla cambiada',
    },
    before: 'Antes',
    after: 'Ahora',
    noWording: 'El texto del registro para este cambio no está disponible.',
    source:
      'Del registro público. Inclusion volvió a revisar sus datos en este dispositivo; solo el equipo del estudio puede confirmarlo.',
    chip: 'Cambió el {date}',
    see: 'Ver qué cambió',
  },
  family: {
    title: '{label}: {count} estudios parecidos',
    defaultLabel: 'Una familia de estudios',
    lede: 'Estos estudios prueban el mismo tipo de tratamiento para el mismo cáncer. Cada uno tiene sus propias reglas y sus propios centros.',
    chip: 'Estudios parecidos',
    show: 'Mostrar los {count}',
    hide: 'Ocultarlos',
  },
  recheck: {
    partial:
      'Su último cambio se revisó en {count} de {total} ensayos: solo en los que usan lo que cambió. Los demás siguen igual.',
  },
  publicBrowse: {
    noLocation:
      'Para la distancia hace falta su código postal, que se queda en su dispositivo. Pruebe la demo o cree una cuenta para añadirlo.',
    tryTitle: 'Revise los ensayos con sus propios datos',
    tryBody:
      'Para explorar no hace falta que nos dé nada. Para ver cuáles de estos estudios podrían encajar, añada sus datos en la demo o en su propia cuenta. Se quedan en este dispositivo.',
    back: 'Todos los ensayos',
    cta: 'Explorar todos los ensayos, sin cuenta',
  },
  reportCard: {
    title: 'Boletín de los modelos',
    lede: 'Con qué frecuencia cada juez de IA coincidió con las respuestas de expertos en las mismas preguntas de prueba publicadas. Los errores peligrosos son los que más cuentan: una respuesta que acercaría por error un ensayo a una coincidencia.',
    none: 'Todavía no se han publicado resultados.',
    benchmark: 'Conjunto de prueba: {benchmark}, {count} preguntas.',
    backend: 'Juez',
    agreement: 'Coincidió con los expertos',
    unsafe: 'Errores peligrosos',
    unknown: 'Respondió «desconocido»',
    measured: 'Medido',
    n: '({count} preguntas)',
    notMeasured: 'Aún no medido',
    thisDevice: 'Este navegador',
    how: 'Medido con la evaluación abierta del repositorio de Inclusion, nunca estimado. Una respuesta «desconocido» es segura: la pregunta pasa a su equipo médico.',
    backends: {
      'gemini-nano-web': 'Gemini Nano en Chrome',
      'gemini-nano-android': 'Gemini Nano en Android',
      'apple-foundation-models': 'Modelo de Apple en el dispositivo',
      'cloud-judge': 'Respaldo privado en la nube',
      'rules-only': 'Solo reglas (sin IA)',
    },
  },
  reminder: {
    remind: 'Recordármelo en esta fecha',
    on: 'Recordatorio activado',
    ics: 'Añadir mis recordatorios a mi calendario',
    icsHint:
      'El archivo de calendario solo dice «{title}» en cada fecha: sin nombre de estudio y sin ningún detalle médico.',
    notifyAsk: 'Avisarme también en este navegador',
    notifyOn: 'Las notificaciones están activadas en este navegador. Solo dicen «{title}».',
    notifyDenied:
      'Este navegador bloquea las notificaciones de Inclusion. Los recordatorios siguen apareciendo aquí cuando abre la app.',
    notifyUnsupported:
      'Este navegador no puede mostrar notificaciones. Los recordatorios siguen apareciendo aquí cuando abre la app.',
    inApp: 'En la web, los recordatorios aparecen cuando abre Inclusion.',
    notifyTitle: 'Inclusion tiene una novedad',
    notifyBody: 'Abra Inclusion para verla.',
    arrivedTitle: 'Un estudio que le interesa podría ser posible ahora',
    arrivedBody:
      'Es la primera fecha posible, según sus registros. Solo el equipo del estudio puede confirmarlo.',
    dismiss: 'Quitar el recordatorio',
  },
  airplane: {
    online: 'Este dispositivo está conectado a internet ahora mismo.',
    offline: 'Este dispositivo está sin conexión.',
    start: 'Empezar el reto',
    retry: 'Intentar de nuevo',
    again: 'Repetir el reto',
    stillOnline:
      'Sigue conectado. Active el modo avión (o apague el Wi-Fi) y vuelva a intentarlo. El reto empieza solo en cuanto esté sin conexión.',
    noFacts: 'Primero añada y confirme algunos datos, para que haya algo que revisar.',
    noTrials:
      'La lista de ensayos aún no está en este dispositivo. Conéctese a internet una vez para descargarla y vuelva a intentarlo.',
    needs: 'Primero necesita datos confirmados y la lista de ensayos en este dispositivo.',
    running: 'Sin conexión. Revisando {trials} ensayos en este dispositivo…',
    doneTitle: 'Hecho sin internet: {trials} ensayos revisados en este dispositivo.',
    proofDeviceOne: '{count} revisión de IA en este dispositivo',
    proofDeviceOther: '{count} revisiones de IA en este dispositivo',
    proofPatientOne: '{count} solicitud con sus datos',
    proofPatientOther: '{count} solicitudes con sus datos',
    proofNetworkOne: '{count} otra solicitud de red intentada (no pudo salir)',
    proofNetworkOther: '{count} otras solicitudes de red intentadas (ninguna pudo salir)',
    proofSource:
      'Contado a partir del registro de privacidad de abajo, que muestra cada solicitud que hace esta app.',
  },
  lock: {
    title: 'Bloquear con su huella, su cara o su PIN',
    lede: 'Con el bloqueo activado, su espacio solo se abre después de que este dispositivo compruebe que es usted. Se vuelve a bloquear tras 5 minutos fuera.',
    on: 'El bloqueo está activado.',
    off: 'El bloqueo está desactivado.',
    turnOn: 'Activar el bloqueo',
    turnOff: 'Desactivar el bloqueo',
    lockNow: 'Bloquear ahora',
    passkeyName: 'Bloqueo de Inclusion en este dispositivo',
    failed: 'No funcionó. Inténtelo de nuevo.',
    unsupported:
      'Este navegador no puede usar una huella, la cara ni un PIN para bloquear Inclusion. Sus datos siguen cifrados con una clave que este navegador no puede exportar. Para que nadie más entre, bloquee su dispositivo o use un navegador compatible con llaves de acceso.',
    noAuthenticator:
      'Este dispositivo no tiene huella, reconocimiento facial ni PIN de bloqueo de pantalla que el navegador pueda usar. Sus datos siguen cifrados con una clave que este navegador no puede exportar. Configure un bloqueo de pantalla en este dispositivo para usar esta función.',
    encrypted:
      'Todo lo que Inclusion guarda aquí está cifrado en este dispositivo. El bloqueo añade una comprobación de que es usted antes de mostrar nada. No interviene ninguna cuenta ni ningún servidor.',
    lockedTitle: 'Inclusion está bloqueado',
    lockedBody: 'Use su huella, su cara o el PIN del dispositivo para abrir su espacio.',
    unlock: 'Desbloquear',
  },
  briefPlus: {
    suggested: 'Valor más reciente: sugerido',
    useSuggested: 'Usar el valor más reciente',
    questionDisputed: '(sus registros no coinciden: ¿cuál es el correcto ahora?)',
    disputesTitle: 'Registros que no coinciden',
    disputeCurrent: 'en uso ahora: {value}',
    criteria: '{rules}, {open}',
    criteriaRulesOne: '{met} de {total} regla cumplida',
    criteriaRulesOther: '{met} de {total} reglas cumplidas',
    criteriaOpenOne: '{count} aún abierta',
    criteriaOpenOther: '{count} aún abiertas',
    nearby: 'Centros de reclutamiento cercanos:',
    nothingToSend:
      'Todavía no hay nada que enviar: responda al menos una pregunta con un valor que encaje, o escriba una nota.',
  },
  pdf: {
    button: 'Compartir o guardar como PDF',
    shared: 'Compartido desde este dispositivo.',
    saved: 'Guardado en este dispositivo como PDF.',
    failed: 'No se pudo crear el PDF. Inténtelo de nuevo o imprima la página.',
    footer:
      'Inclusion · hecho en este dispositivo · solo el equipo del estudio puede confirmar una coincidencia',
    synthetic: 'Paciente ficticio (demo): no es una persona real.',
  },
  review: {
    needsTitle: 'Alguien está revisando las reglas de este estudio.',
    needsBody:
      'Su lista de criterios se preparó a partir del registro y espera a que una enfermera o un coordinador de investigación voluntario la revise. Pregunte al equipo del estudio por cualquier regla que le importe.',
  },
  snap: {
    reading: 'Leyendo la foto en este dispositivo…',
    photoAlt: 'Su foto del informe, con la frase de donde sale cada dato marcada',
    caption:
      'Las palabras marcadas muestran dónde se leyó cada dato. La foto se queda en este dispositivo y no se guarda.',
    noDetector:
      'Este navegador no puede encontrar palabras en una foto, así que las frases aparecen abajo en lugar de marcadas. La foto se queda en este dispositivo y no se guarda.',
    found: 'Marcado en la foto',
    notPlaced: 'No se pudo situar en la foto: revise este dato por su cuenta',
    show: 'Mostrar en la foto',
    errors: {
      DEMO_ONLY: 'La demo solo usa pacientes ficticios. Inicie sesión para leer su propio informe.',
      DISABLED: 'Esto está desactivado por ahora.',
      NOT_AN_IMAGE: 'Ese archivo no es una foto. Elija una imagen JPEG o PNG de una sola página.',
      TOO_LARGE:
        'Esa foto es demasiado grande para leerla. Tómela de nuevo o elija una imagen más pequeña.',
      MODEL_UNAVAILABLE:
        'Para leer fotos hace falta la IA en este dispositivo, y no está lista. Revise la IA en la página Privacidad, o escriba el informe.',
      UNREADABLE:
        'No se pudo leer la foto. Inténtelo de nuevo con la página entera plana, con buena luz, una página por foto.',
      NOTHING_FOUND:
        'No se encontró en esta página nada de lo que busca Inclusion. Puede añadir datos por su cuenta en la página Sus datos.',
    },
  },
} satisfies Translation;
