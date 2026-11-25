// Spanish: the Android app's own screens and system surfaces (see enAndroid.ts).

export const esAndroid = {
  android: {
    capabilityRulesHint:
      'Este teléfono no puede usar la IA en el dispositivo ahora mismo. Las reglas siguen revisando cada ensayo; algunas preguntas quedan abiertas.',
    capabilityLabel: 'Dónde se responden las preguntas sobre ensayos: {state}',
    off: 'Esto está desactivado por ahora.',
    update: {
      title: 'Actualice Inclusion',
      body: 'Esta versión de Inclusion es demasiado antigua para revisar ensayos con seguridad. Actualícela desde Google Play para continuar. Sus datos se quedan en este dispositivo.',
      button: 'Abrir Google Play',
    },
    screening: {
      preparing: 'Preparando la IA en este dispositivo…',
      retrying: 'La IA en este dispositivo está ocupada. Volviendo a intentarlo en un momento…',
      pausedBusy:
        'La IA en este dispositivo siguió ocupada, así que la revisión se pausó. Continúa sola en un minuto. Su progreso está guardado.',
      pausedQuota:
        'La IA en este dispositivo llegó a su límite por ahora, así que la revisión se pausó. Continuará sola más tarde. Su progreso está guardado.',
      pausedBattery:
        'La revisión se pausó para ahorrar batería. Continuará sola más tarde. Su progreso está guardado.',
      pausedBackground:
        'La revisión se pausó mientras Inclusion estaba en segundo plano. Continúa cuando vuelva.',
      resume: 'Seguir revisando',
      resumed: 'Continuando donde se detuvo la revisión.',
    },
    notify: {
      title: 'Inclusion',
      publicText: 'Inclusion tiene una novedad',
      progress: 'Revisando ensayos en este dispositivo: {done} de {total}',
      working: 'Revisando ensayos en este dispositivo…',
      paused: 'Revisión en pausa. Abra Inclusion para continuar.',
      stop: 'Detener',
      reminder: 'Un estudio que le interesa podría ser posible a partir de mañana.',
      channelUpdates: 'Novedades',
      channelUpdatesBody:
        'Cuando algo cambia en los estudios que sigue. Nunca con detalles de salud.',
      channelReminders: 'Recordatorios',
      channelRemindersBody: 'Los recordatorios que puso para fechas de «Próximamente».',
      channelWork: 'Revisión de ensayos',
      channelWorkBody: 'Muestra el progreso mientras se revisan ensayos en este dispositivo.',
      askTitle: '¿Permitir notificaciones discretas?',
      askBody:
        'Inclusion puede avisarle cuando algo cambia. La pantalla de bloqueo solo dice «Inclusion tiene una novedad», nunca nada sobre su salud.',
      allow: 'Permitir',
      later: 'Ahora no',
      denied:
        'Las notificaciones de Inclusion están desactivadas. Puede activarlas en los ajustes del teléfono.',
    },
    resultsCheck: {
      connected:
        'Portal conectado. Varias veces al día, y cada vez que usted revisa, este teléfono le pide los resultados nuevos.',
    },
    watch: {
      title: 'Vigilancia de cambios',
      body: 'Cuando sale una nueva lista de ensayos, este teléfono vuelve a revisar sus ensayos, en el dispositivo. El servidor nunca sabe qué estudios sigue. Si un estudio guardado o posible cambia, recibe una notificación discreta.',
      label: 'Vigilar cambios en mis ensayos',
      changedOn: 'Este estudio cambió sus criterios el {date}.',
      changedRecently: 'Este estudio cambió sus criterios en la última lista de ensayos.',
      changesTitle: 'Qué cambió',
      ADDED: 'Regla nueva',
      REMOVED: 'Regla eliminada',
      CHANGED: 'Regla cambiada',
      before: 'Antes',
      after: 'Ahora',
      sitesChanged: 'Centros de reclutamiento añadidos o reabiertos: {count}',
      groupChanged: 'Su resultado cambió de «{from}» a «{to}».',
      groupSame: 'Su resultado no cambió: «{group}».',
      groupNew: 'Este estudio es nuevo en la lista de ensayos.',
      homeTitle: 'Estudios que cambiaron sus criterios',
      homeBody: 'Estos estudios guardados o posibles cambiaron en la última lista de ensayos:',
    },
    reminder: {
      set: 'Recordármelo',
      on: 'Recordatorio el día antes del {date}',
      cancel: 'Cancelar el recordatorio',
    },
    lock: {
      title: 'Bloquear Inclusion',
      body: 'Pedir su huella, su cara o el bloqueo de pantalla al abrir Inclusion y después de un minuto fuera.',
      label: 'Bloquear con huella o bloqueo de pantalla',
      unavailable: 'Primero configure un bloqueo de pantalla en este teléfono.',
      lockedTitle: 'Inclusion está bloqueado',
      lockedBody: 'Sus datos están cifrados en este dispositivo.',
      unlock: 'Desbloquear',
      promptTitle: 'Desbloquear Inclusion',
      promptSubtitle: 'Sus datos se quedan en este dispositivo.',
    },
    snap: {
      camera: 'Tomar una foto',
      gallery: 'Elegir una foto',
      reading: 'Leyendo la foto en este dispositivo…',
      foundTitle: 'Encontrado en esta página',
      foundLine: '{fact}: «{quote}»',
      imageLabel: 'Su foto, con las palabras de donde sale cada dato marcadas',
      notMarked: 'Leído en la página, pero no se pudo marcar su lugar exacto.',
      notSaved: 'La foto se queda en este dispositivo y se borra al salir de esta pantalla.',
      errors: {
        IMAGE_UNREADABLE: 'No se pudo abrir esta foto. Pruebe con otra.',
        NO_TEXT:
          'No encontramos texto en esta foto. Tómela de nuevo con buena luz, plana y enfocada.',
        MODEL_UNAVAILABLE:
          'Report Snap necesita la IA en este dispositivo. Configúrela en la página Privacidad, o pegue el texto del informe.',
        MODEL_FAILED:
          'La IA en este dispositivo no pudo leer esta foto. Inténtelo de nuevo, o pegue el texto del informe.',
        NOTHING_FOUND:
          'Leímos la página pero no encontramos datos para ensayos. Puede añadir datos a mano.',
        NOT_GROUNDED:
          'La IA sugirió datos, pero no encontramos sus palabras en la foto, así que no se añadió nada. Pruebe con una foto más nítida.',
        DEMO_ONLY: 'En la demostración solo se pueden usar pacientes ficticios.',
      },
    },
    facts: {
      ageRecent: 'Medido en el último mes.',
      ageMonths: 'Medido hace unos {months} meses.',
      ageExplain:
        'La mayoría de los estudios repiten estas pruebas en la selección. Un valor antiguo no es un problema.',
      tooOld:
        'Es demasiado antiguo para algunas reglas de ensayos, así que quedan abiertas hasta una prueba más reciente. Eso nunca le descarta.',
      latestBiopsy: 'Biopsia más reciente',
      usedForNow: 'Usado por ahora',
      sideBySide: 'Lado a lado',
    },
    brief: {
      pdf: 'Compartir como PDF',
      pdfFailed: 'No se pudo crear el PDF. Pruebe a imprimir.',
      pdfPage: 'Página {n} de {total}',
      conflictsTitle: 'Registros que no coinciden',
      conflictQuestion:
        '{fact}: mis registros no coinciden ({values}). ¿Qué resultado es el correcto?',
      sites: 'Centro de reclutamiento más cercano: {site}',
      criteria: 'Reglas revisadas: {pass} · {open}',
      criteriaPassOne: '{count} encaja',
      criteriaPassOther: '{count} encajan',
      criteriaOpenOne: '{count} abierta',
      criteriaOpenOther: '{count} abiertas',
      possibleFrom: '{id}: posible a partir del {date}',
    },
    family: {
      row: '{label}: {n} estudios parecidos',
      unlabeled: 'Estudios parecidos',
      show: 'Mostrar los {n} estudios',
      hide: 'Ocultarlos',
    },
    explain: {
      title: 'En palabras sencillas',
      inclusion: 'El estudio solo acepta a personas para quienes esto es cierto.',
      exclusion: 'El estudio no acepta a personas para quienes esto es cierto.',
      PASS: 'Sus datos confirmados encajan con esta regla.',
      FAIL: 'Sus datos confirmados no encajan con esta regla. Por eso este estudio «No coincide».',
      OPEN: 'Todavía no podemos saberlo, así que esta regla queda abierta. Una regla abierta nunca le descarta.',
      checks: 'Mira: {facts}.',
    },
    qa: {
      unavailable:
        'Esto necesita la IA en este dispositivo, y este teléfono aún no la tiene lista. Puede seguir leyendo cada regla en esta página.',
    },
    counts: {
      title: 'Recuentos anónimos',
      body: 'Ayude a mejorar Inclusion sin compartir nada sobre usted. Estos recuentos nunca incluyen sus datos, sus ensayos, sus preguntas ni horas exactas.',
      telemetry: 'Compartir recuentos de uso anónimos',
      telemetryHint:
        'Por qué vía se hizo cada revisión con IA (en este dispositivo, en la copia en la nube o solo reglas), cuánto tardó y por qué cambió de vía. Se envía como mucho una vez por revisión.',
      impact: 'Contar mis revisiones en los totales públicos',
      impactHint:
        'Suma 1 a los totales públicos cuando revisa ensayos, comparte un resumen o contacta con un estudio. Desactivado salvo que lo active.',
      demo: 'La demostración nunca suma a los totales públicos.',
    },
    reportCard: {
      title: 'Boletín de los modelos',
      lede: 'Con qué frecuencia cada IA coincidió con las respuestas de expertos en nuestro conjunto de prueba ({benchmark}, {size} preguntas). Medido con casos de prueba, nunca con sus datos.',
      notMeasured: 'Aún no medido',
      agreement: 'Coincidió con los expertos: {value}',
      unsafe: 'Errores peligrosos: {value}',
      unknown: 'Respondió «desconocido»: {value}',
      measured: 'Medido el {date} con {n} preguntas.',
      thisDevice: 'Este dispositivo',
      backends: {
        'gemini-nano-web': 'Gemini Nano en Chrome',
        'gemini-nano-android': 'Gemini Nano en Android',
        'apple-foundation-models': 'Apple Foundation Models',
        'cloud-judge': 'Copia en la nube',
        'rules-only': 'Solo reglas',
      },
    },
    portal: {
      opening: 'Abriendo el inicio de sesión de su portal…',
      inBrowser:
        'Inicie sesión en la página del portal y luego vuelva aquí. No se lee nada hasta que usted lo permita.',
      errors: {
        CANCELLED:
          'El inicio de sesión se cerró antes de terminar, así que no se leyó nada. Toque el botón para intentarlo de nuevo.',
        DENIED:
          'El portal no compartió sus registros porque no se permitió el acceso. Inténtelo de nuevo y elija Permitir.',
        EXPIRED:
          'El inicio de sesión tardó demasiado, o Inclusion se cerró mientras tanto. Inténtelo de nuevo.',
        OFFLINE:
          'No pudimos conectar con el portal. Revise su conexión a internet e inténtelo de nuevo.',
        NO_BROWSER:
          'Este teléfono no tiene un navegador para abrir el inicio de sesión del portal. Active o instale un navegador e inténtelo de nuevo.',
        FAILED: 'No pudimos obtener los registros del portal. Inténtelo de nuevo en unos minutos.',
        NOTHING_FOUND:
          'El portal envió sus registros, pero no encontramos en ellos datos útiles para los ensayos. Puede añadir datos a mano.',
        DEMO_ONLY:
          'En la demostración solo se puede usar el portal de prueba con pacientes ficticios.',
      },
    },
    purposes: {
      PUSH_TOPIC: 'Vigilar una nueva lista de ensayos (la misma para todos)',
      ROUTING_TELEMETRY: 'Recuentos de uso anónimos (nada sobre usted)',
      IMPACT_COUNT: 'Recuento de impacto público (nada sobre usted)',
    },
  },
};
