// Spanish copy for Daily Pulse (translation of enPulse.ts). Never "elegible" (invariant I7).
import type { Translation } from '../translate';

export const esPulse = {
  pulse: {
    nav: 'Pulso diario',
    eyebrow: 'Pulso diario',
    title: '¿Cómo se siente hoy?',
    lede: 'Veinte segundos al día. Marque cómo se siente, añada su temperatura si se la tomó y cuente lo demás con sus propias palabras. Todo se queda en este dispositivo.',
    notInstead:
      'Esto no reemplaza las instrucciones de su clínica. En una emergencia, llame al 911.',
    demoNote: 'Paciente ficticia: estos registros son inventados para la demostración.',
    symptoms: {
      mouth_sores: 'Llagas en la boca o la garganta',
      decreased_appetite: 'Falta de apetito',
      nausea: 'Náuseas',
      vomiting: 'Vómitos',
      diarrhea: 'Diarrea (heces blandas o líquidas)',
      constipation: 'Estreñimiento',
      shortness_of_breath: 'Falta de aire',
      fatigue: 'Cansancio o falta de energía',
      pain: 'Dolor',
      numbness_tingling: 'Entumecimiento u hormigueo en manos o pies',
      chills: 'Escalofríos con temblores',
    },
    attributes: {
      frequency: '¿Con qué frecuencia?',
      severity: '¿Qué tan fuerte, en el peor momento?',
      interference: '¿Cuánto le impidió hacer sus actividades diarias?',
    },
    scale: {
      frequency0: 'Nunca',
      frequency1: 'Pocas veces',
      frequency2: 'A veces',
      frequency3: 'Con frecuencia',
      frequency4: 'Casi siempre',
      severity0: 'Nada',
      severity1: 'Leve',
      severity2: 'Moderado',
      severity3: 'Fuerte',
      severity4: 'Muy fuerte',
      interference0: 'Nada',
      interference1: 'Un poco',
      interference2: 'Algo',
      interference3: 'Bastante',
      interference4: 'Muchísimo',
    },
    form: {
      title: 'El registro de hoy',
      lede: 'Deje una fila en «Nada» si hoy no tiene ese síntoma.',
      temperature: 'Temperatura (opcional)',
      temperatureHint:
        'Tómela siempre que sienta calor, enrojecimiento, escalofríos o que no se encuentre bien.',
      unitC: '°C',
      unitF: '°F',
      unit: 'Unidad',
      temperatureInvalid: 'Escriba una temperatura corporal, por ejemplo 37,2 °C o 99,0 °F.',
      weight: 'Peso (opcional)',
      weightHint:
        'Pésese más o menos a la misma hora del día, para que la tendencia tenga sentido.',
      unitKg: 'kg',
      unitLb: 'lb',
      weightInvalid: 'Escriba un peso corporal, por ejemplo 62,5 kg o 138 lb.',
      ownWords: 'Algo más, con sus propias palabras (opcional)',
      ownWordsHint:
        'Por ejemplo: «llagas en la boca, casi no puedo comer, anoche sentí calor 38,4». Se lee solo en este dispositivo.',
      read: 'Leer mis palabras en este dispositivo',
      demoWords: 'Usar las palabras de Rosa (demostración)',
      noModel:
        'La IA del dispositivo no está lista aquí, así que solo se puede leer una temperatura en sus palabras. Use la escala para lo demás.',
      save: 'Guardar el registro de hoy',
      edit: 'Cambiar el registro de hoy',
      cancel: 'Cancelar',
    },
    reading: {
      title: 'Esto es lo que leímos',
      lede: 'Revise cada uno. Solo se guarda lo que usted conserve.',
      item: '{symptom}: {level}',
      from: 'De sus palabras: «{quote}»',
      temperature: 'Temperatura: {value}',
      use: 'Usar estos',
      discard: 'No es correcto',
      nothing: 'No encontramos ningún síntoma conocido en esas palabras. Use la escala de arriba.',
      dropped: 'Se dejaron fuera {count} lecturas más porque no coincidían con sus palabras.',
      ruleOnly: 'Leído por una regla sencilla en este dispositivo (no se usó la IA).',
      onDevice: 'Leído por la IA de este dispositivo. No se envió nada.',
    },
    result: {
      redTitle: 'Llame ahora a su equipo de oncología',
      amberTitle: 'Avise hoy a su equipo de atención',
      greenTitle: 'Siga registrando. Llame si algo cambia.',
      greenBody:
        'Las respuestas de hoy no muestran señales de alarma. Si se siente peor, o aparece algo nuevo, llame a su equipo de atención.',
      callAfterHours: 'Llamar a {name}: {phone}',
      callDaytime: 'Llamar a {name}: {phone}',
      clinicFallback: 'su clínica',
      noClinic:
        'Añada abajo el número de su clínica para fuera de horario, para tenerlo aquí cuando lo necesite.',
      emergency:
        'Si no puede comunicarse con ellos, o le cuesta respirar, llame al 911 o vaya a urgencias.',
      why: 'Por qué',
      source: '{publisher}: «{span}»',
      openSource: 'Leer la fuente',
      savedAt: 'Guardado hoy a las {time}.',
      rulesVersion: 'Revisado con las reglas de triaje versión {revision}, en este dispositivo.',
      tipsTitle: 'Lo que puede hacer ahora',
      activity:
        'Ha tenido poca energía {days} días seguidos. Algunos ensayos preguntan por la actividad diaria (ECOG). Está en su lista para la próxima consulta.',
    },
    rule: {
      fever:
        'Una temperatura de 38,0 °C (100,4 °F) o más durante el tratamiento del cáncer necesita consejo el mismo día. Puede ser la única señal de una infección.',
      chills:
        'Los escalofríos pueden ser una señal de infección durante el tratamiento del cáncer.',
      chillsMild: 'Tuvo algunos escalofríos. Los escalofríos pueden ser una señal de infección.',
      breathSevere: 'La falta de aire fuerte necesita consejo urgente.',
      breath: 'La falta de aire puede ser una señal de infección. Avise a su equipo.',
      diarrheaSevere:
        'La diarrea frecuente puede volverse peligrosa y quizá necesite atención en el hospital.',
      diarrhea: 'Cuéntele a su equipo sobre la diarrea, para que le ayuden a controlarla.',
      diarrheaLasting: 'Su diarrea ha durado más de un día.',
      vomitingSevere:
        'Los vómitos frecuentes pueden ser una señal de infección y pueden deshidratarle.',
      vomiting: 'Cuéntele a su equipo sobre los vómitos, para que le ayuden.',
      nausea: 'Cuéntele a su equipo sobre las náuseas, para que le ayuden.',
      mouthEating:
        'El dolor de boca o garganta que dificulta comer, beber o dormir es un motivo para llamar.',
      mouthSore: 'Una llaga nueva en la boca puede ser una señal de infección. Avise a su equipo.',
      pain: 'Un dolor fuerte o nuevo es motivo para avisar a su equipo.',
    },
    tip: {
      takeTemperature:
        'Tómese la temperatura siempre que sienta calor, enrojecimiento, escalofríos o que no se encuentre bien.',
      keepNumbers:
        'Tenga a mano los números de su clínica y sepa a cuál llamar cuando la consulta está abierta y cuando está cerrada.',
    },
    clinic: {
      title: 'Los números de su clínica',
      lede: 'Se muestran primero cada vez que un registro dice que llame. Se guardan cifrados solo en este dispositivo.',
      name: 'Nombre de la clínica o del equipo (opcional)',
      afterHours: 'Número fuera de horario',
      afterHoursHint: 'El número que su equipo le dio para las noches y los fines de semana.',
      daytime: 'Número en horario de oficina (opcional)',
      save: 'Guardar números',
      saved: 'Guardado en este dispositivo.',
      invalid: 'Escriba un número de teléfono con dígitos, espacios, +, ( ), - o puntos.',
      edit: 'Cambiar números',
      current: '{name}: fuera de horario {phone}',
    },
    drift: {
      title: 'Un cambio que quizá quiera anotar',
      body: 'Sus actividades diarias se vieron limitadas «bastante» o más {days} de los últimos {window} días. Algunos estudios preguntan por la actividad diaria (llamada ECOG).',
      question: 'Su ECOG podría ser ahora {value}. ¿Actualizar sus datos?',
      ecog2:
        'ECOG 2: puede cuidarse solo, pero no puede trabajar, y está levantado más de la mitad del día.',
      ecog3:
        'ECOG 3: solo puede hacer parte de su cuidado personal, y pasa más de la mitad del día en la cama o en una silla.',
      confirm: 'Sí, actualizar mis datos',
      dismiss: 'Ahora no',
      confirmed:
        'Actualizado. Sus resultados de estudios se volvieron a revisar en este dispositivo.',
      careTeam:
        'Solo su equipo de atención puede decir cuál es su ECOG. Pregúnteles en su próxima visita.',
    },
    trends: {
      title: 'Sus últimas dos semanas',
      lede: 'Cada barra es un día. Un hueco significa que ese día no hubo registro.',
      temperature: 'Temperatura',
      feverLine: 'Línea de fiebre: 38,0 °C',
      weight: 'Peso: {from} el {fromDate}, {to} el {toDate}.',
      none: 'Aún no hay registros. Sus tendencias empiezan con el primero.',
      dayValue: '{date}: {value}',
      noEntry: '{date}: sin registro',
      summary: '{name}: lo peor fue {level} el {date}.',
    },
    agenda: {
      title: 'Para su próxima visita',
      lede: 'Cosas de sus registros que vale la pena mencionar. Su equipo de atención decide lo que significan.',
      fever:
        'Fiebre en {days} de los últimos 14 días; la más alta fue {max} °C (la última el {date}).',
      activity:
        'Se ha sentido cansado(a) {days} días seguidos. Algunos estudios preguntan por la actividad diaria (ECOG). Pregúntele a su equipo.',
      weight:
        'Peso un {percent} % más bajo en los últimos {window} días: {from} kg el {date}, {to} kg ahora. Pregunte a su equipo.',
      symptoms: {
        mouth_sores:
          'Llagas en la boca o la garganta: moderadas o peor {days} de los últimos {window} días.',
        decreased_appetite: 'Poco apetito: moderado o peor {days} de los últimos {window} días.',
        nausea: 'Náuseas: moderadas o peor {days} de los últimos {window} días.',
        vomiting: 'Vómitos: {days} de los últimos {window} días.',
        diarrhea: 'Diarrea: {days} de los últimos {window} días.',
        constipation: 'Estreñimiento: moderado o peor {days} de los últimos {window} días.',
        shortness_of_breath: 'Falta de aire: moderada o peor {days} de los últimos {window} días.',
        fatigue: 'Cansancio: moderado o peor {days} de los últimos {window} días.',
        pain: 'Dolor: moderado o peor {days} de los últimos {window} días.',
        numbness_tingling:
          'Entumecimiento u hormigueo: moderado o peor {days} de los últimos {window} días.',
        chills: 'Escalofríos: {days} de los últimos {window} días.',
      },
    },
    story: {
      nav: 'Historia de síntomas',
      title: 'Historia de síntomas',
      lede: 'Una página para su equipo de atención: los últimos siete días de registros, con sus propias calificaciones.',
      period: 'Del {from} al {to}',
      logged: 'Registros: {count} de 7 días',
      redDays: 'Días que decían llamar ahora: {count}',
      amberDays: 'Días que decían avisar al equipo: {count}',
      temperatureMax: 'Temperatura más alta: {value}',
      temperatureNone: 'No se anotaron temperaturas.',
      feverDays: 'Días con 38,0 °C o más: {count}',
      noSymptoms: 'Esta semana no se calificó ningún síntoma por encima de «nada».',
      symptom: 'Síntoma',
      worst: 'Lo peor',
      print: 'Imprimir la Historia de síntomas',
      open: 'Abrir la Historia de síntomas de la semana',
      back: 'Volver al Pulso diario',
      empty: 'Aún no hay registros esta semana.',
      footer:
        'Informado por el paciente, con escalas adaptadas del PRO-CTCAE del NCI. Hecho en el dispositivo del paciente; no es un diagnóstico.',
      briefTitle: 'Historia de síntomas (últimos 7 días)',
    },
    reminder: {
      title: 'Recordatorio diario',
      lede: 'Un recordatorio discreto a la misma hora cada día. Su texto nunca menciona su salud.',
      enable: 'Recordármelo cada día',
      time: 'Hora',
      allow: 'Permitir notificaciones',
      blocked: 'Las notificaciones están bloqueadas en la configuración de este navegador.',
      calendar: 'Añadir a mi calendario',
      calendarHint:
        'Guarda un evento diario con el mismo texto discreto, para que su calendario se lo recuerde aunque esta app esté cerrada.',
      fileName: 'inclusion-registro-diario.ics',
    },
    notify: {
      title: 'Inclusion',
      body: 'Es hora de su registro diario.',
    },
    dashboard: {
      title: 'Pulso diario',
      due: 'Hoy todavía no ha hecho su registro.',
      done: 'Registro de hoy hecho.',
      open: 'Hacer el registro',
      openPage: 'Abrir el Pulso diario',
    },
  },
} satisfies Translation;
