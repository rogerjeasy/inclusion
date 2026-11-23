// Spanish copy used only by the iOS app (translation of enIos.ts). Never "elegible" (invariant I7).
import type { NativeTranslation } from './native';

export const esIos: NativeTranslation = {
  ios: {
    capability: {
      rulesHint:
        'Este dispositivo no puede usar la IA del dispositivo ahora mismo. Las reglas siguen revisando cada ensayo; algunas preguntas quedan abiertas.',
      open: 'Ver dónde funciona la IA',
    },
    model: {
      title: 'IA en este dispositivo',
      lede: 'Inclusion responde a las preguntas de los ensayos con Apple Intelligence, en este dispositivo. Esto es lo que necesita.',
      available: 'Lista. Las preguntas de los ensayos y los informes se leen en este dispositivo.',
      downloading:
        'Apple Intelligence está descargando su modelo. Deje este dispositivo con wifi y cargando. Puede tardar un rato.',
      notEnabled:
        'Apple Intelligence está desactivada. Actívela en Ajustes, en Apple Intelligence y Siri, y luego vuelva.',
      notEligible:
        'Este dispositivo no puede usar Apple Intelligence. Las reglas siguen revisando cada ensayo, y algunas preguntas quedan abiertas para su equipo médico.',
      unavailable: 'La IA de este dispositivo no está lista ahora mismo. Inténtelo más tarde.',
      requirements: 'Lo que necesita la IA del dispositivo',
      reqDevice:
        'Un dispositivo compatible con Apple Intelligence: iPhone 15 Pro o posterior, o un iPad o Mac con chip M1 o posterior',
      reqEnabled: 'Apple Intelligence activada en Ajustes',
      reqModel: 'El modelo de Apple Intelligence descargado (se descarga solo con wifi)',
      met: 'Hecho',
      notMet: 'Todavía no',
      unknown: 'Aún no se sabe',
      openSettings: 'Abrir Ajustes',
      checking: 'Se vuelve a comprobar cada pocos segundos…',
      warmUp: 'Preparar la IA ahora',
      warming: 'Preparando la IA…',
      warm: 'La IA está lista para responder.',
      cloudNote:
        'Si este dispositivo no puede usar la IA, puede activar la copia privada en la nube en «Dónde funciona la IA».',
    },
    airplane: {
      title: 'Reto del modo avión',
      lede: 'Compruébelo usted: Inclusion revisa los ensayos sin nada de internet, porque todo ocurre en este dispositivo.',
      start: 'Empezar el reto del modo avión',
      step1: 'Active el modo avión. Abra el centro de control y toque el avión.',
      online: 'Este dispositivo sigue conectado.',
      offline: 'Este dispositivo está sin conexión.',
      step2: 'Ahora revise los ensayos, sin internet.',
      run: 'Revisar ensayos sin conexión',
      needOffline: 'Active primero el modo avión.',
      needFacts: 'Confirme primero sus datos, para que haya algo que revisar.',
      running: 'Revisando ensayos en este dispositivo…',
      proofTitle: 'La prueba, del registro de privacidad',
      proof:
        'Durante el reto: {onDevice} revisiones de IA en este dispositivo · {requests} solicitudes de red · {patient} con sus datos.',
      done: 'Hecho. Inclusion revisó {trials} ensayos sin internet.',
      doneBody: 'Ya puede desactivar el modo avión.',
    },
    lock: {
      title: 'Bloquear Inclusion',
      body: 'Pedir Face ID, Touch ID o su código para abrir Inclusion. Sus datos siempre están cifrados en este dispositivo.',
      toggle: 'Bloquear con {method}',
      faceID: 'Face ID',
      touchID: 'Touch ID',
      opticID: 'Optic ID',
      passcode: 'su código',
      after: 'Bloquear tras salir de Inclusion durante',
      immediately: 'Enseguida',
      minute: '1 minuto',
      minutes: '{minutes} minutos',
      unavailable: 'Configure un código en este dispositivo para usar el bloqueo.',
      locked: 'Inclusion está bloqueada',
      lockedBody: 'Desbloquee para ver sus datos y resultados.',
      unlock: 'Desbloquear',
      reason: 'Desbloquee Inclusion para ver sus datos de salud.',
    },
    notify: {
      quiet: 'Inclusion tiene una novedad',
      reminder: 'Un estudio que le interesa podría ser posible a partir de mañana.',
      remind: 'Recordármelo el día antes',
      reminderSet: 'Recordatorio para el {date}. No mostrará ningún detalle médico.',
      reminderCancel: 'Cancelar el recordatorio',
      reminderDenied:
        'Las notificaciones de Inclusion están desactivadas. Puede activarlas en Ajustes.',
      reminderFailed: 'No se pudo crear el recordatorio. Inténtelo de nuevo.',
      watchTitle: 'Vigilancia de cambios',
      watchBody:
        'Cuando un estudio cambia sus reglas, Inclusion lo vuelve a revisar en este dispositivo. Solo recibe un aviso si un estudio guardado o que podría encajarle cambia de grupo. El aviso solo dice «Inclusion tiene una novedad».',
      watchToggle: 'Avisarme cuando cambie un estudio que sigo',
      lockScreen: 'Los avisos nunca muestran detalles médicos en la pantalla bloqueada.',
      allow: 'Permitir notificaciones',
      denied: 'Las notificaciones de Inclusion están desactivadas en Ajustes.',
    },
    amend: {
      changedOn: 'Este estudio cambió sus criterios el {date}.',
      changed: 'Este estudio cambió sus criterios.',
      added: 'Regla nueva',
      removed: 'Regla eliminada',
      changedRule: 'Regla cambiada',
      before: 'Antes: «{text}»',
      after: 'Ahora: «{text}»',
      groupChanged: 'Su grupo cambió: {from} → {to}.',
      groupSame: 'Su grupo no cambió: {group}.',
      groupNew: 'Nuevo para usted: {group}.',
      sites: 'Se añadieron o reabrieron {count} centros que reclutan.',
      homeTitle: 'Cambiaron estudios que sigue',
      homeBody: 'Con la última lista de ensayos, estos estudios cambiaron de grupo para usted:',
      gone: 'Ya no está en la lista',
      shift: '{from} → {to}',
    },
    families: {
      row: '{label}: {count} estudios parecidos',
      unnamed: '{count} estudios parecidos',
      show: 'Mostrar los estudios parecidos',
      hide: 'Ocultar los estudios parecidos',
    },
    trial: {
      sitesClosed: 'Otros {count} centros aún no reclutan o ya cerraron.',
    },
    config: {
      off: 'Esto está desactivado por ahora.',
      updateTitle: 'Actualice Inclusion',
      updateBody:
        'Esta versión ya no se puede usar. Actualice Inclusion desde el App Store para seguir revisando ensayos con seguridad.',
      updateButton: 'Abrir el App Store',
    },
    telemetry: {
      title: 'Recuentos anónimos',
      usage: 'Compartir recuentos de uso anónimos',
      usageBody:
        'Cuenta por dónde fue cada revisión de IA (este dispositivo, copia en la nube o solo reglas), cuánto tardó y por qué. Nunca sus datos, preguntas, ensayos ni ubicación.',
      impact: 'Contar mis revisiones en los totales públicos',
      impactBody:
        'Suma uno a contadores públicos: revisiones hechas, resúmenes compartidos y contactos con estudios. Sin enfermedad, sin ensayo y sin lugar.',
      demo: 'La demo nunca suma a los totales públicos.',
    },
    reportCard: {
      nav: 'Boletín de los modelos',
      title: '¿Coincide la IA con los expertos?',
      lede: 'Medido con {size} preguntas etiquetadas por expertos ({benchmark}). Solo se muestran resultados publicados.',
      notMeasured: 'Aún no medido',
      agreement: 'Coincidió con los expertos: {value}',
      unsafe: 'Error que podría confundir: {value}',
      unknownRate: 'Dejó la pregunta abierta: {value}',
      measured: 'Medido con {n} preguntas, {date}.',
      thisDevice: 'Este dispositivo',
      missing: 'El boletín no está en esta versión.',
      backends: {
        'apple-foundation-models': 'Apple Intelligence (iPhone, iPad, Mac)',
        'gemini-nano-android': 'Gemini Nano (Android)',
        'gemini-nano-web': 'Gemini Nano (Chrome)',
        'cloud-judge': 'Copia privada en la nube (Gemini)',
        'rules-only': 'Solo reglas, sin IA',
      },
    },
    pdf: {
      share: 'Compartir el resumen en PDF',
      failed: 'No se pudo crear el PDF. Inténtelo de nuevo.',
      page: 'Página {n} de {total}',
      rules: 'Reglas: {pass} encajan · {open} desconocidas · {fail} no encajan',
      site: 'Centro que recluta más cercano: {site}',
      sites: 'Centros que reclutan: {count}',
      disagree: 'Registros que no coinciden',
      calendarLine: '{title} ({id}): posible desde el {date}',
      stale: 'Ficha actualizada el {date}: llame antes de viajar.',
    },
    export: {
      title: 'Importar una exportación de Apple Salud',
      body: 'En la app Salud, toque su foto y luego «Exportar todos los datos de salud». Elija aquí el archivo export.zip, o su carpeta clinical-records. Solo se leen los registros clínicos, en este dispositivo.',
      zip: 'Elegir export.zip',
      folder: 'Elegir una carpeta',
      NOT_EXPORT:
        'Esto no es una exportación de Apple Salud. Elija el archivo export.zip o su carpeta clinical-records.',
      TOO_LARGE: 'Esta exportación es demasiado grande para leerla en este dispositivo.',
    },
    contradiction: {
      question: 'Mis registros no coinciden sobre {fact}: ¿qué resultado es el correcto?',
      suggested: 'Biopsia más reciente: sugerida',
      newest: 'La más reciente',
      line: '{source}, {date}',
    },
    night: {
      theme: 'Noche (poca luz)',
      body: 'Oscuro, con colores suaves y sin movimiento, para leer de noche.',
    },
    resume: {
      paused: 'La revisión se pausó. Sigue donde se quedó cuando vuelva.',
    },
    qa: {
      unavailable:
        'Esto necesita la IA de este dispositivo, y aún no está lista. Puede leer todas las reglas en esta página.',
    },
    purposes: {
      ROUTING_TELEMETRY: 'Recuentos de uso anónimos (sin datos personales)',
      IMPACT_COUNT: 'Totales públicos: uno más (sin datos personales)',
      PUSH_REGISTRATION: 'Avisos de la lista de ensayos (iguales para todos)',
    },
    infoPlist: {
      NSCameraUsageDescription:
        'Inclusion usa la cámara para leer un informe médico en este dispositivo. La foto nunca se guarda ni se envía.',
        'Inclusion usa la cámara para escanear el código de vinculación de un círculo familiar. No se sube nada de lo que ve.',
      NSFaceIDUsageDescription:
        'Inclusion usa Face ID para bloquear sus datos de salud en este dispositivo.',
      NSHealthShareUsageDescription:
        'Inclusion lee sus registros de salud en este dispositivo para ver qué ensayos clínicos podrían encajarle. No se sube nada.',
      NSHealthClinicalHealthRecordsShareUsageDescription:
        'Inclusion lee sus registros de salud en este dispositivo para ver qué ensayos clínicos podrían encajarle. No se sube nada.',
    },
  },
};
