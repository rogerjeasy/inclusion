// Spanish copy for Visit Loop (translation of enVisitLoop.ts). Never "elegible" (invariant I7).
import type { Translation } from '../translate';

export const esVisitLoop = {
  visitLoop: {
    nav: 'Citas',
    eyebrow: 'Ciclo de la consulta',
    title: 'Sus citas',
    lede: 'Llegue con las preguntas correctas. Salga con sus opciones de ensayos al día. Todo se queda en este dispositivo.',
    careTeamDecides: 'Son preguntas para hacer, no consejos. Su equipo de atención decide.',
    summaryTitle: 'Resumen de la consulta',
    upcomingTitle: 'Próximas citas',
    noVisits: 'Aún no hay citas. Añada su próxima cita para preparar sus preguntas.',
    addTitle: 'Añadir una cita',
    editTitle: 'Cambiar esta cita',
    date: 'Fecha',
    time: 'Hora (opcional)',
    clinician: 'A quién verá (opcional)',
    clinicianHint: 'Por ejemplo, Dra. Patel',
    place: 'Dónde (opcional)',
    placeHint: 'Clínica u hospital',
    save: 'Guardar cita',
    cancel: 'Cancelar',
    edit: 'Cambiar',
    delete: 'Eliminar',
    addSample: 'Añadir una cita ficticia para hoy',
    today: 'Hoy',
    visitAt: '{date} a las {time}',
    errors: {
      DATE_INVALID: 'Escriba la fecha de la cita.',
      TIME_INVALID: 'Escriba una hora como 09:30, o déjela vacía.',
      TOO_LONG: 'Acorte los nombres (hasta 120 caracteres), o elimine una cita antigua.',
    },
    reminderNote:
      'La mañana de cada cita, Inclusion se la recuerda. El recordatorio nunca dice de qué se trata.',
    ics: 'Añadir mis citas a mi calendario',
    notifyTitle: 'Inclusion: un recordatorio para hoy',
    notifyBody: 'Abra Inclusion para verlo.',
    notifyAsk: 'Recordármelo con una notificación',
    todayTitle: 'Su cita es hoy',
    todayBody:
      'Sus preguntas están listas abajo. Llévelas consigo o compártalas con su equipo de atención.',
    agendaTitle: 'Preguntas para su cita',
    agendaFor: 'Para su cita del {date}',
    agendaLede:
      'Ordenadas en este dispositivo: primero lo urgente, luego las preguntas que deciden más ensayos y luego los resultados para comentar.',
    agendaEmpty:
      'Aún no hay preguntas. Primero revise los ensayos: Inclusion encontrará los datos que decidirían más ensayos.',
    print: 'Imprimir',
    share: 'Compartir con mi equipo de atención',
    shared: 'Enlace cifrado listo. Solo quien tenga este enlace puede abrirlo, hasta el {date}.',
    copy: 'Copiar enlace',
    copied: 'Enlace copiado',
    shareFailed: 'No se pudo crear el enlace. Revise su conexión e inténtelo de nuevo.',
    answersHint:
      'Cuando su equipo de atención responda, usted aprueba cada respuesta una por una en el resumen.',
    openBrief: 'Abrir el resumen',
    urgency: {
      '3': 'Llame ahora',
      '2': 'Para hablar en esta visita',
      '1': 'Pregunte',
      '0': 'Para saber',
    },
    agenda: {
      openIn:
        'Pida su resultado de {fact}. Cuenta en {count} ensayos que requieren una conversaci\u00f3n.',
      openInOne:
        'Pida su resultado de {fact}. Cuenta en {count} ensayo que requiere una conversaci\u00f3n.',
      unknown: 'Pida su resultado de {fact}. Decide {settles} ensayos.',
      unknownOne: 'Pida su resultado de {fact}. Decide {settles} ensayo.',
      doorAlert:
        'Empezar {drug} cerraría {count} ensayos que hoy siguen abiertos para usted. Pregunte por ellos antes de la primera dosis.',
      doorAlertOne:
        'Empezar {drug} cerraría {count} ensayo que hoy sigue abierto para usted. Pregunte por él antes de la primera dosis.',
      calendar:
        '{nctId} podría abrirse el {date}. Pregunte si importa el momento de su tratamiento.',
      nearRetest:
        'Una regla sobre {fact} mantiene cerrado {nctId}. Pregunte si toca una nueva prueba.',
      nearTime: 'Un plazo sobre {fact} mantiene cerrado {nctId}. Pregunte cuándo podría abrirse.',
    },
    afterTitle: 'Después de su cita',
    afterLede:
      'Tome una foto del resumen impreso de la consulta o escriba sus notas. Se lee solo en este dispositivo y no se guarda nada hasta que confirme cada elemento.',
    photo: 'Foto del resumen',
    photoHint:
      'JPEG o PNG. La lee el modelo del dispositivo; la foto nunca sale de este dispositivo.',
    notes: 'O escriba sus notas',
    notesHint: 'Por ejemplo: Eco: FEVI 58 %. Plan: empezar capecitabina.',
    read: 'Leer en este dispositivo',
    useSample: 'Usar el resumen ficticio de la consulta',
    sampleNote: 'Demo: este resumen de la consulta es ficticio.',
    readErrors: {
      DEMO_ONLY: 'La demo solo lee su resumen ficticio. Inicie sesión para leer el suyo.',
      DISABLED: 'La lectura de fotos está desactivada ahora. Escriba sus notas en su lugar.',
      EMPTY: 'Primero añada una foto o escriba sus notas.',
      NOT_AN_IMAGE: 'Elija una foto JPEG o PNG.',
      TOO_LARGE: 'Esta foto es demasiado grande. Tome una más pequeña.',
      MODEL_UNAVAILABLE:
        'Leer una foto necesita el modelo del dispositivo. Escriba sus notas, u obtenga el modelo en Privacidad.',
      NOTHING_FOUND: 'No se encontró nada para guardar. Puede añadir datos usted en Sus datos.',
    },
    reviewTitle: 'Revise lo que se encontró',
    reviewLede:
      'Confirme cada elemento que coincide con su resumen. Solo se guardan los elementos confirmados.',
    groupAnswers: 'Respuestas a sus preguntas abiertas',
    groupMeds: 'Medicamentos nuevos o previstos',
    groupPlans: 'Pruebas previstas y próxima cita',
    confirm: 'Confirmar',
    confirmed: 'Confirmado',
    quoteChecked: 'Encontrado palabra por palabra en el resumen.',
    quoteUnchecked: 'No se pudo comprobar en la foto. Compárelo con su papel.',
    fromModel: 'Leído por el modelo del dispositivo',
    answersAgenda: 'Responde a una pregunta de su lista',
    status: {
      PLANNED: 'Previsto',
      NEW: 'Empezado',
      CURRENT: 'Continúa',
      STOPPED: 'Suspendido',
    },
    procedures: {
      ECHO: 'Ecocardiograma',
      CT: 'Tomografía (TC)',
      MRI: 'Resonancia magnética',
      PET: 'PET',
      BONE_SCAN: 'Gammagrafía ósea',
      BIOPSY: 'Biopsia',
      SURGERY: 'Cirugía',
      RADIATION: 'Radioterapia',
      BLOOD_TEST: 'Análisis de sangre',
      OTHER: 'Otro',
    },
    nextVisitLine: 'Próxima cita: {date}',
    nextVisitAdds: 'Al confirmarla se añade a sus citas.',
    saveConfirmed: 'Guardar los elementos confirmados',
    nothingConfirmed: 'Confirme al menos un elemento para guardar.',
    discard: 'Empezar de nuevo',
    saved:
      'Guardado. Ensayos revisados de nuevo: {rescreened}. Ahora posible coincidencia: {possible}.',
    medsSaved:
      'Medicamentos anotados: {count}. No se añaden a su historial de tratamiento hasta que los empiece.',
    alertTitle: 'Antes de la primera dosis',
    alertBody: 'Empezar {drug} cerraría {count} ensayos que hoy siguen abiertos para usted.',
    alertBodyOne: 'Empezar {drug} cerraría {count} ensayo que hoy sigue abierto para usted.',
    alertAsk:
      'Considere preguntar a su oncólogo por estos ensayos antes de la primera dosis. Su equipo de atención decide.',
    alertUntil: 'Se muestra hasta el {date}. La pregunta está en su lista.',
    dismiss: 'Ocultar',
    openDoorCheck: 'Abrir Door Check',
    alertBodyNear:
      'Empezar {drug} cerraría {count} ensayos que hoy están abiertos para usted, incluido uno a {km} km.',
    alertBodyOneNear:
      'Empezar {drug} cerraría {count} ensayo que hoy está abierto para usted, a {km} km.',
    drugAsk: '¿Qué es {drug}?',
    drugTitle: 'Sobre {drug}',
    drugHint:
      'Solo se pregunta el nombre público del medicamento. No se envía nada sobre usted ni sobre su tratamiento.',
    drugDisclaimer: 'Información general, no sobre su tratamiento.',
    drugGlossaryNone:
      'Aún no hay una entrada incluida para este medicamento. Su equipo médico puede explicarle qué es y por qué se eligió.',
    polish: 'Mejorar la redacción en este dispositivo',
    polished:
      'Redacción mejorada por el modelo del dispositivo. Las preguntas y su orden son los mismos.',
    polishOriginal: 'Ver la redacción original',
    polishShow: 'Ver la redacción mejorada',
    polishUnavailable:
      'Esto necesita la IA de este dispositivo, que aquí no está lista. Las preguntas están completas tal como están.',
    polishNothing:
      'El modelo del dispositivo no pudo mejorar la redacción de forma segura, así que se queda como está.',
    polishShareNote:
      'El enlace para su equipo médico conserva la redacción estándar, en su propio idioma.',
    drugGlossary: {
      ADC_OTHER:
        'Un anticuerpo conjugado: un anticuerpo que encuentra una señal en las células del cáncer y les lleva directamente un medicamento potente contra el cáncer.',
      ADC_TOPO1:
        'Un anticuerpo conjugado que lleva un inhibidor de la topoisomerasa I, un medicamento que impide que las células del cáncer copien su ADN, directamente a las células que busca.',
      ALK_TKI:
        'Una pastilla dirigida que bloquea la proteína ALK, que impulsa algunos cánceres de pulmón con un cambio en ALK.',
      ANTHRACYCLINE:
        'Un tipo de quimioterapia que daña el ADN de las células que crecen rápido. El equipo suele revisar el corazón antes y durante el tratamiento.',
      ANTIMETABOLITE:
        'Un tipo de quimioterapia que se parece a las piezas que las células usan para fabricar ADN, así las células del cáncer no pueden copiarse.',
      ANTI_HER2_ANTIBODY:
        'Un anticuerpo que se une a la proteína HER2 de las células del cáncer y bloquea las señales de crecimiento que envía.',
      ANTI_HER2_TKI:
        'Una pastilla dirigida que bloquea la señal de crecimiento HER2 desde dentro de la célula del cáncer.',
      ANTI_VEGF:
        'Un medicamento que bloquea el VEGF, una señal que los tumores usan para formar nuevos vasos sanguíneos.',
      AROMATASE_INHIBITOR:
        'Una pastilla de terapia hormonal que baja el estrógeno del cuerpo al bloquear la enzima aromatasa. Se usa en el cáncer de mama con receptores hormonales positivos.',
      CDK46_INHIBITOR:
        'Una pastilla dirigida que bloquea CDK4 y CDK6, proteínas que ayudan a las células del cáncer a dividirse. Suele darse junto con terapia hormonal.',
      CHEMOTHERAPY:
        'Un medicamento que mata las células que crecen rápido, como las del cáncer, o impide que se dividan.',
      CTLA4_INHIBITOR:
        'Una inmunoterapia que quita un freno del sistema inmunitario llamado CTLA-4, para que pueda atacar a las células del cáncer.',
      EGFR_TKI:
        'Una pastilla dirigida que bloquea el EGFR, una señal de crecimiento que impulsa algunos cánceres de pulmón con un cambio en EGFR.',
      ENDOCRINE:
        'Una terapia hormonal que baja hormonas como el estrógeno, o bloquea su efecto en las células del cáncer que las necesitan para crecer.',
      KRAS_G12C_INHIBITOR:
        'Una pastilla dirigida que bloquea un cambio concreto en la proteína KRAS, llamado G12C, presente en algunos cánceres.',
      MET_INHIBITOR:
        'Una pastilla dirigida que bloquea la proteína MET, que impulsa algunos cánceres con un cambio en MET.',
      OTHER_TARGETED:
        'Una terapia dirigida: un medicamento que bloquea una proteína o señal concreta que ayuda a crecer a algunos cánceres.',
      PARP_INHIBITOR:
        'Una pastilla dirigida que bloquea PARP, una proteína que las células usan para reparar su ADN. Se usa sobre todo en cánceres con un cambio en BRCA.',
      PD1_PDL1_INHIBITOR:
        'Una inmunoterapia que bloquea el punto de control PD-1 o PD-L1, para que el sistema inmunitario reconozca y ataque a las células del cáncer.',
      PI3K_AKT_MTOR_INHIBITOR:
        'Una pastilla dirigida que bloquea la vía PI3K, AKT o mTOR, una señal de crecimiento demasiado activa en algunos cánceres.',
      PLATINUM:
        'Un tipo de quimioterapia hecha con platino. Se une al ADN para que las células del cáncer no puedan dividirse.',
      RET_INHIBITOR:
        'Una pastilla dirigida que bloquea la proteína RET, que impulsa algunos cánceres con un cambio en RET.',
      SERD: 'Una terapia hormonal que se une al receptor de estrógeno y lo destruye, para que el estrógeno no alimente a las células del cáncer.',
      TAXANE: 'Un tipo de quimioterapia que impide que las células del cáncer se dividan en dos.',
    },
    nextTitle: 'Próxima cita',
    nextNone: 'No hay cita prevista.',
    openVisits: 'Abrir citas',
    nextQuestions: 'Preguntas listas: {count}',
    briefAgendaTitle: 'Agenda de la consulta',
    briefVisitOn: 'Consulta del {date}',
  },
} satisfies Translation;
