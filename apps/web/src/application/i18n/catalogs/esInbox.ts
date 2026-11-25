// Spanish copy for Results Before the Call (translation of enInbox.ts). Never "elegible" (invariant I7).
import type { Translation } from '../translate';

export const esInbox = {
  inbox: {
    nav: 'Resultados nuevos',
    eyebrow: 'Sus resultados antes de la llamada',
    title: 'Sus resultados nuevos',
    lede: 'Valores de análisis e informes nuevos, leídos en este dispositivo. Inclusion explica las palabras y prepara sus preguntas. Nunca dice lo que un resultado significa para usted: eso lo hace su equipo médico.',
    portalLabel: 'Portal del paciente',
    check: 'Buscar resultados nuevos',
    checkDemo: 'Revisar el portal ficticio',
    outcome: {
      new: 'Llegaron resultados nuevos. Están abajo.',
      nothingNew: 'No hay nada nuevo desde la última vez.',
      backfillOne: 'No hay nada nuevo. Se añadió 1 valor anterior a su historial.',
      backfillOther: 'No hay nada nuevo. Se añadieron {count} valores anteriores a su historial.',
      noSource: 'Primero conecte su portal del paciente o importe un archivo.',
      reconnect:
        'Su sesión en el portal terminó. Vuelva a conectarse para buscar resultados nuevos.',
      notFhir:
        'Este archivo no es un registro de salud FHIR. Exporte sus registros en formato FHIR (JSON) e inténtelo de nuevo.',
      demoOnly:
        'La demostración usa solo resultados ficticios. Inicie sesión para añadir los suyos.',
      disabled:
        'La lectura de fotos está desactivada en este momento. Inténtelo de nuevo más tarde.',
      notImage: 'Elija una foto en formato JPEG o PNG.',
      tooLarge: 'Esta foto es demasiado grande. Pruebe con una más pequeña.',
      modelUnavailable:
        'Para leer una foto se necesita el modelo en el dispositivo. Puede obtenerlo en la página de Privacidad.',
      unreadable:
        'Inclusion no pudo leer esta foto. Inténtelo de nuevo con buena luz, una página cada vez.',
      failed: 'Inclusion no pudo conectar con su portal. Revise su conexión e inténtelo de nuevo.',
    },
    sources: {
      title: 'De dónde vienen los resultados nuevos',
      body: 'Su portal los envía directamente a este dispositivo. También sirve un archivo FHIR o una foto de un informe en papel.',
      connect: 'Conectar mi portal',
      connected: 'Portal conectado. Inclusion le pide los resultados nuevos cuando usted revisa.',
      file: 'Importar un archivo FHIR',
      photo: 'Foto de un informe en papel',
      photoBody: 'Se lee solo en este dispositivo. La foto nunca se guarda ni se envía.',
      photoNeedsModel: 'Para leer una foto se necesita el modelo en el dispositivo.',
      demo: 'En la demostración, un portal ficticio envía resultados nuevos cada vez que usted revisa.',
    },
    calm: {
      title: '¿Cómo quiere ver los resultados nuevos?',
      body: 'A algunas personas les gusta ver los resultados enseguida. Otras prefieren que su equipo médico se los cuente primero. Puede cambiar esto en cualquier momento.',
      afterCall: 'Mostrarme los resultados solo después de que mi equipo me haya llamado',
      afterCallHint:
        'Los resultados nuevos esperan aquí. Inclusion se lo recuerda después de {days} días.',
      explain: 'Mostrarme los resultados con explicaciones',
      explainHint:
        'Los resultados nuevos aparecen enseguida, con palabras sencillas y preguntas para su equipo.',
      current: 'Su elección: {choice}',
      change: 'Cambiar',
    },
    today: {
      none: 'Nada nuevo desde la última vez.',
      newOne: '1 resultado nuevo para leer.',
      newOther: '{count} resultados nuevos para leer.',
      open: 'Abrir los resultados nuevos',
    },
    held: {
      title: 'Hay resultados esperándole',
      bodyOne:
        'Hay 1 resultado nuevo esperando. Usted eligió ver los resultados después de que su equipo le haya llamado.',
      bodyOther:
        'Hay {count} resultados nuevos esperando. Usted eligió ver los resultados después de que su equipo le haya llamado.',
      called: 'Mi equipo ya me llamó: mostrarlos',
      later: 'Recordármelo más tarde',
      reminder: 'Han pasado unos días. ¿Le ha llamado su equipo?',
    },
    notify: {
      title: 'Inclusion',
      body: 'Hay algo esperándole en Inclusion.',
    },
    empty: {
      title: 'Todavía no hay resultados nuevos',
      body: 'Cuando su portal tenga un resultado nuevo, revise aquí. Inclusion muestra solo lo que es nuevo desde la última vez.',
    },
    delivery: {
      from: 'De {source}, {date}',
      statusNew: 'Nuevo',
      statusSeen: 'Abierto',
      statusAdded: 'Añadido a sus datos',
      backfillOne: 'También se añadió 1 valor anterior a su historial.',
      backfillOther: 'También se añadieron {count} valores anteriores a su historial.',
      droppedOne: '1 línea de la foto no se pudo comprobar y se dejó fuera.',
      droppedOther: '{count} líneas de la foto no se pudieron comprobar y se dejaron fuera.',
    },
    labs: {
      title: 'Valores de análisis',
      flag: {
        LOW: 'Por debajo del rango del laboratorio',
        HIGH: 'Por encima del rango del laboratorio',
        IN_RANGE: 'Dentro del rango del laboratorio',
        NO_RANGE: 'El laboratorio no envió un rango',
      },
      range: 'Rango del laboratorio: de {low} a {high}',
      rangeLow: 'Rango del laboratorio: {low} o más',
      rangeHigh: 'Rango del laboratorio: hasta {high}',
      change: {
        FIRST: 'Este es el primer valor de su historial.',
        UP: 'Subió desde {from} el {date}.',
        DOWN: 'Bajó desde {from} el {date}.',
        SAME: 'Igual que el {date}.',
        back: 'De nuevo dentro del rango del laboratorio.',
        out: 'Ahora fuera del rango del laboratorio.',
      },
      trendLabel: '{test}: sus valores a lo largo del tiempo',
      date: 'Fecha',
      value: 'Valor',
    },
    reports: {
      title: 'Informes',
      badge: 'Leído solo en este dispositivo',
      changedTitle: 'Qué cambió desde la última vez',
      changedHint: 'Copiado palabra por palabra de su informe.',
      impression: 'Impresión diagnóstica',
      comparison: 'Comparado con',
      fullReport: 'Mostrar el informe completo',
      noReading:
        'Inclusion no encontró las frases de resumen en este informe. El informe completo está abajo.',
      droppedOne: 'Se dejó fuera 1 frase porque no estaba palabra por palabra en el informe.',
      droppedOther:
        'Se dejaron fuera {count} frases porque no estaban palabra por palabra en el informe.',
    },
    questions: {
      title: 'Preguntas para su equipo médico',
      hint: 'Listas para su próxima llamada o consulta.',
      titleFor: 'Preguntas para {name}',
    },
    doorNews: {
      one: '1 ensayo cambió con sus nuevos resultados',
      other: '{count} ensayos cambiaron con sus nuevos resultados',
    },
    notMeaning: 'Inclusion no dice lo que esto significa para usted. Su equipo médico se lo dirá.',
    add: 'Añadir estos valores a mis datos',
    addHint: 'Sus coincidencias con ensayos se actualizan enseguida, en este dispositivo.',
    addedNone: 'Valores añadidos. Ninguna regla de ensayo cambió con ellos.',
    addedNoTrials:
      'Valores añadidos. Revise los ensayos para ver cómo afectan a sus coincidencias.',
    doors: {
      leadBack: 'Su {test} volvió a {value}.',
      leadNow: 'Su {test} ahora es {value}.',
      passOne: 'Ahora se cumplen las reglas de {group} de 1 ensayo.',
      passOther: 'Ahora se cumplen las reglas de {group} de {count} ensayos.',
      failOne: 'Las reglas de {group} de 1 ensayo ya no se cumplen.',
      failOther: 'Las reglas de {group} de {count} ensayos ya no se cumplen.',
      openedTitle: 'Ensayos que se acercaron',
      closedTitle: 'Ensayos que se alejaron',
      viewTrials: 'Ver sus ensayos',
      groups: {
        BLOOD_COUNT: 'recuento sanguíneo',
        KIDNEY: 'función renal',
        LIVER: 'función hepática',
        HEART: 'función cardíaca',
        TUMOR_MARKER: 'marcadores tumorales',
        IMAGING: 'pruebas de imagen',
        PATHOLOGY: 'anatomía patológica',
      },
    },
    explain: {
      ask: '¿Qué es la prueba de {test}?',
      title: 'Sobre esta prueba',
      cloud: 'Pregunta pública, respondida en la nube',
      device: 'Respondida en este dispositivo',
      glossary: 'Del glosario integrado',
      hint: 'Solo se pregunta el nombre de la prueba. No se envía ninguno de sus resultados.',
      loading: 'Buscando…',
      disclaimer: 'Información general, no sobre su resultado.',
    },
    q: {
      whatChanged: 'Mi informe dice «{quote}» ¿Me puede explicar qué significa esto para mí?',
      compareLast: '¿Cómo se compara este informe con el anterior?',
      term: '¿Qué significa «{term}» en mi informe?',
      nextSteps:
        '¿Este informe cambia mi plan de tratamiento o la fecha de mi próxima prueba de imagen?',
      trials: '¿Podría este informe cambiar los ensayos clínicos en los que podría participar?',
      labOutside:
        'Mi {test} está fuera del rango del laboratorio. ¿Qué significa eso para mi próximo tratamiento?',
      labChange: 'Mi {test} pasó de {from} a {to}. ¿Cómo interpreta usted ese cambio?',
      labTrials:
        '¿Mis resultados nuevos cambian los ensayos clínicos en los que podría participar?',
    },
    agenda: {
      held: 'Pregunte a su equipo médico por sus resultados nuevos ({count}) que eligió escuchar primero de ellos.',
      unread: 'Pregunte por su informe del {date}: Inclusion no encontró su resumen.',
      doorsClosed:
        'Pregunte cómo afectan sus resultados nuevos a los ensayos: {count} se alejaron.',
      doorsOpened: 'Pregunte por los ensayos que sus resultados nuevos acercaron: {count}.',
    },
  },
  resultsTests: {
    anc: {
      name: 'Recuento absoluto de neutrófilos (RAN)',
      body: 'Los neutrófilos son glóbulos blancos que combaten las infecciones. El RAN cuenta cuántos hay en su sangre. Algunos tratamientos contra el cáncer lo bajan durante un tiempo, por eso el equipo médico lo revisa antes de cada tratamiento.',
    },
    platelets: {
      name: 'Recuento de plaquetas',
      body: 'Las plaquetas son células pequeñas de la sangre que ayudan a que la sangre coagule y deje de sangrar. Algunos tratamientos contra el cáncer bajan el recuento durante un tiempo, por eso se revisa a menudo.',
    },
    hemoglobin: {
      name: 'Hemoglobina',
      body: 'La hemoglobina es la proteína de los glóbulos rojos que lleva el oxígeno por todo el cuerpo. Un nivel bajo se llama anemia y puede hacer que se sienta cansado.',
    },
    wbc: {
      name: 'Recuento de glóbulos blancos (leucocitos)',
      body: 'Los glóbulos blancos ayudan al cuerpo a combatir las infecciones. Esta prueba los cuenta todos juntos. El RAN cuenta un solo tipo: los neutrófilos.',
    },
    creatinine_clearance: {
      name: 'Aclaramiento de creatinina',
      body: 'Esta prueba muestra qué tan bien sus riñones limpian de la sangre un producto de desecho llamado creatinina. El equipo médico la usa para elegir dosis seguras de algunos medicamentos.',
    },
    egfr_kidney: {
      name: 'Tasa de filtración glomerular estimada (TFGe)',
      body: 'La TFGe estima qué tan bien sus riñones filtran la sangre. Se calcula a partir de un análisis de sangre de creatinina, junto con su edad y su sexo.',
    },
    creatinine: {
      name: 'Creatinina en sangre',
      body: 'La creatinina es un producto de desecho de los músculos que los riñones eliminan. Su nivel en la sangre ayuda a mostrar qué tan bien funcionan los riñones.',
    },
    bilirubin: {
      name: 'Bilirrubina total',
      body: 'La bilirrubina es una sustancia amarilla que se forma cuando los glóbulos rojos viejos se descomponen. El hígado la elimina, así que esta prueba ayuda a mostrar qué tan bien funciona el hígado.',
    },
    ast: {
      name: 'AST (aspartato aminotransferasa)',
      body: 'La AST es una enzima que se encuentra sobre todo en el hígado. Cuando las células del hígado están irritadas, pasa más cantidad a la sangre. Forma parte de las pruebas hepáticas habituales.',
    },
    alt: {
      name: 'ALT (alanina aminotransferasa)',
      body: 'La ALT es una enzima que se encuentra sobre todo en el hígado. Cuando las células del hígado están irritadas, pasa más cantidad a la sangre. Forma parte de las pruebas hepáticas habituales.',
    },
    lvef: {
      name: 'Fracción de eyección del ventrículo izquierdo (FEVI)',
      body: 'La FEVI es la parte de la sangre que la cavidad principal de bombeo del corazón expulsa en cada latido. Se mide con una ecografía del corazón o con una prueba de imagen, a menudo antes y durante algunos tratamientos.',
    },
    cea: {
      name: 'CEA (antígeno carcinoembrionario)',
      body: 'El CEA es una proteína que producen algunos cánceres. El equipo médico puede medirlo en la sangre a lo largo del tiempo para ayudar a seguir algunos cánceres. Un solo valor dice poco por sí mismo, y otras cosas pueden cambiarlo.',
    },
    ca153: {
      name: 'CA 15-3',
      body: 'El CA 15-3 es una proteína que producen algunos cánceres de mama. El equipo médico puede medirlo a lo largo del tiempo, junto con pruebas de imagen y exploraciones. Otras cosas también pueden cambiarlo.',
    },
    ca2729: {
      name: 'CA 27.29',
      body: 'El CA 27.29 es una proteína que producen algunos cánceres de mama. Igual que el CA 15-3, el equipo médico puede seguirlo a lo largo del tiempo con pruebas de imagen y exploraciones.',
    },
    ct: {
      name: 'Tomografía computarizada (TC)',
      body: 'Una TC usa rayos X y una computadora para hacer imágenes detalladas del interior del cuerpo. Un radiólogo lee las imágenes y escribe el informe.',
    },
    mri: {
      name: 'Resonancia magnética (RM)',
      body: 'Una RM usa un imán potente y ondas de radio, no rayos X, para hacer imágenes detalladas, a menudo del cerebro, la columna o el hígado.',
    },
    pet: {
      name: 'Tomografía por emisión de positrones (PET)',
      body: 'Una PET usa una pequeña cantidad de un azúcar radiactivo para mostrar dónde las células están muy activas. A menudo se hace junto con una TC.',
    },
    pathology: {
      name: 'Informe de anatomía patológica',
      body: 'Un patólogo mira al microscopio tejido de una biopsia o de una cirugía. El informe describe las células y los resultados de pruebas especiales.',
    },
  },
  resultsGlossary: {
    terms: {
      nodule: {
        name: 'Nódulo',
        body: 'Una mancha o bulto pequeño y redondeado que se ve en una prueba de imagen. Los nódulos tienen muchas causas, y muchos no son cáncer. El equipo médico decide qué hacer.',
      },
      lesion: {
        name: 'Lesión',
        body: 'Cualquier zona de tejido que se ve distinta de lo normal en una prueba de imagen o al microscopio. La palabra sola no dice qué es.',
      },
      mass: {
        name: 'Masa',
        body: 'Un bulto o crecimiento que se ve en una prueba de imagen, por lo general más grande que un nódulo.',
      },
      lymphNode: {
        name: 'Ganglio linfático',
        body: 'Órganos pequeños con forma de frijol que forman parte del sistema inmunitario. Los informes suelen decir si se ven agrandados.',
      },
      effusion: {
        name: 'Derrame',
        body: 'Líquido de más en un espacio del cuerpo, por ejemplo alrededor de los pulmones (derrame pleural).',
      },
      sclerotic: {
        name: 'Esclerótico',
        body: 'Describe una zona de hueso que se ve más densa o más blanca de lo habitual en una prueba de imagen.',
      },
      lytic: {
        name: 'Lítico',
        body: 'Describe una zona de hueso que se ve más fina o más oscura de lo habitual en una prueba de imagen.',
      },
      enhancing: {
        name: 'Realce',
        body: 'Una zona que se ve más brillante después de administrar un medio de contraste durante la prueba.',
      },
      opacity: {
        name: 'Opacidad',
        body: 'Una zona borrosa o blanca en una imagen de los pulmones. Tiene muchas causas posibles.',
      },
      characterize: {
        name: 'Demasiado pequeño para caracterizar',
        body: 'La mancha es demasiado pequeña para que el radiólogo pueda decir qué es con esta prueba.',
      },
      impression: {
        name: 'Impresión diagnóstica',
        body: 'El resumen del radiólogo al final de un informe: los puntos principales.',
      },
      comparison: {
        name: 'Comparación',
        body: 'La prueba anterior que miró el radiólogo, para ver qué cambió.',
      },
      intracranial: {
        name: 'Intracraneal',
        body: 'Dentro del cráneo, en el cerebro o alrededor de él.',
      },
      lobe: {
        name: 'Lóbulo',
        body: 'Una parte de un órgano. El pulmón derecho tiene tres lóbulos y el izquierdo tiene dos.',
      },
    },
  },
} satisfies Translation;
