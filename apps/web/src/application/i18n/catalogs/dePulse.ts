// German copy for Daily Pulse (translation of enPulse.ts). Never "teilnahmeberechtigt" (invariant I7).
import type { Translation } from '../translate';

export const dePulse = {
  pulse: {
    nav: 'Tagespuls',
    eyebrow: 'Tagespuls',
    title: 'Wie geht es Ihnen heute?',
    lede: 'Zwanzig Sekunden am Tag. Tippen Sie an, wie es Ihnen geht, tragen Sie Ihre Temperatur ein, wenn Sie gemessen haben, und sagen Sie alles andere mit Ihren eigenen Worten. Alles bleibt auf diesem Gerät.',
    notInstead: 'Das ersetzt nicht die Anweisungen Ihrer Klinik. Im Notfall rufen Sie 911 an.',
    demoNote: 'Fiktive Patientin: Diese Einträge sind für die Demo erfunden.',
    symptoms: {
      mouth_sores: 'Wunde Stellen in Mund oder Rachen',
      decreased_appetite: 'Wenig Appetit',
      nausea: 'Übelkeit',
      vomiting: 'Erbrechen',
      diarrhea: 'Durchfall (weicher oder wässriger Stuhl)',
      constipation: 'Verstopfung',
      shortness_of_breath: 'Kurzatmigkeit',
      fatigue: 'Müdigkeit oder Energiemangel',
      pain: 'Schmerzen',
      numbness_tingling: 'Taubheit oder Kribbeln in Händen oder Füßen',
      chills: 'Schüttelfrost',
    },
    attributes: {
      frequency: 'Wie oft?',
      severity: 'Wie stark, im schlimmsten Moment?',
      interference: 'Wie sehr hat es Sie bei Ihren täglichen Aktivitäten behindert?',
    },
    scale: {
      frequency0: 'Nie',
      frequency1: 'Selten',
      frequency2: 'Manchmal',
      frequency3: 'Oft',
      frequency4: 'Fast immer',
      severity0: 'Keine',
      severity1: 'Leicht',
      severity2: 'Mittel',
      severity3: 'Stark',
      severity4: 'Sehr stark',
      interference0: 'Gar nicht',
      interference1: 'Ein wenig',
      interference2: 'Etwas',
      interference3: 'Ziemlich',
      interference4: 'Sehr',
    },
    form: {
      title: 'Der heutige Eintrag',
      lede: 'Lassen Sie eine Zeile auf „Keine“, wenn Sie das heute nicht haben.',
      temperature: 'Temperatur (freiwillig)',
      temperatureHint:
        'Messen Sie, wann immer Ihnen warm ist, Sie gerötet sind, frösteln oder sich nicht wohlfühlen.',
      unitC: '°C',
      unitF: '°F',
      unit: 'Einheit',
      temperatureInvalid: 'Geben Sie eine Körpertemperatur ein, zum Beispiel 37,2 °C oder 99,0 °F.',
      weight: 'Gewicht (optional)',
      weightHint:
        'Wiegen Sie sich etwa zur gleichen Tageszeit, damit der Verlauf aussagekräftig ist.',
      unitKg: 'kg',
      unitLb: 'lb',
      weightInvalid: 'Geben Sie ein Körpergewicht ein, zum Beispiel 62,5 kg oder 138 lb.',
      ownWords: 'Sonst noch etwas, mit Ihren eigenen Worten (freiwillig)',
      ownWordsHint:
        'Zum Beispiel: „wunder Mund, kann kaum essen, letzte Nacht heiß 38,4“. Wird nur auf diesem Gerät gelesen.',
      read: 'Meine Worte auf diesem Gerät lesen',
      demoWords: 'Rosas Worte verwenden (Demo)',
      noModel:
        'Die KI auf dem Gerät ist hier nicht bereit, deshalb kann aus Ihren Worten nur eine Temperatur gelesen werden. Nutzen Sie für den Rest die Skala.',
      save: 'Heutigen Eintrag speichern',
      edit: 'Heutigen Eintrag ändern',
      cancel: 'Abbrechen',
    },
    reading: {
      title: 'Das haben wir gelesen',
      lede: 'Prüfen Sie jeden Punkt. Gespeichert wird nur, was Sie behalten.',
      item: '{symptom}: {level}',
      from: 'Aus Ihren Worten: „{quote}“',
      temperature: 'Temperatur: {value}',
      use: 'Diese übernehmen',
      discard: 'Stimmt nicht',
      nothing:
        'Wir haben in diesen Worten kein bekanntes Symptom gefunden. Nutzen Sie stattdessen die Skala oben.',
      dropped:
        '{count} weitere Ergebnisse wurden weggelassen, weil sie nicht zu Ihren Worten passten.',
      ruleOnly: 'Von einer einfachen Regel auf diesem Gerät gelesen (die KI wurde nicht genutzt).',
      onDevice: 'Von der KI auf diesem Gerät gelesen. Nichts wurde gesendet.',
    },
    result: {
      redTitle: 'Rufen Sie jetzt Ihr Onkologie-Team an',
      amberTitle: 'Sagen Sie heute Ihrem Behandlungsteam Bescheid',
      greenTitle: 'Weiter eintragen. Rufen Sie an, wenn sich etwas ändert.',
      greenBody:
        'Die heutigen Antworten zeigen kein Warnzeichen. Wenn es Ihnen schlechter geht oder etwas Neues beginnt, rufen Sie Ihr Behandlungsteam an.',
      callAfterHours: '{name} anrufen: {phone}',
      callDaytime: '{name} anrufen: {phone}',
      clinicFallback: 'Ihre Klinik',
      noClinic:
        'Tragen Sie unten die Notfallnummer Ihrer Klinik für außerhalb der Sprechzeiten ein, damit sie hier ist, wenn Sie sie brauchen.',
      emergency:
        'Wenn Sie niemanden erreichen oder schwer Luft bekommen, rufen Sie 911 an oder gehen Sie in die Notaufnahme.',
      why: 'Warum',
      source: '{publisher}: „{span}“',
      openSource: 'Quelle lesen',
      savedAt: 'Heute um {time} gespeichert.',
      rulesVersion: 'Mit den Triage-Regeln Version {revision} auf diesem Gerät geprüft.',
      tipsTitle: 'Was Sie jetzt tun können',
      activity:
        'Ihre Energie ist seit {days} Tagen in Folge niedrig. Manche Studien fragen nach der Aktivität im Alltag (ECOG). Das steht auf Ihrer Liste für den nächsten Termin.',
    },
    rule: {
      fever:
        'Eine Temperatur von 38,0 °C (100,4 °F) oder mehr während einer Krebsbehandlung braucht noch am selben Tag einen Rat. Sie kann das einzige Zeichen einer Infektion sein.',
      chills: 'Schüttelfrost kann während einer Krebsbehandlung ein Zeichen einer Infektion sein.',
      chillsMild: 'Sie hatten etwas Schüttelfrost. Das kann ein Zeichen einer Infektion sein.',
      breathSevere: 'Starke Kurzatmigkeit braucht dringend einen Rat.',
      breath: 'Kurzatmigkeit kann ein Zeichen einer Infektion sein. Sagen Sie Ihrem Team Bescheid.',
      diarrheaSevere:
        'Häufiger Durchfall kann gefährlich werden und eine Behandlung im Krankenhaus nötig machen.',
      diarrhea: 'Erzählen Sie Ihrem Team vom Durchfall, damit es Ihnen helfen kann.',
      diarrheaLasting: 'Ihr Durchfall dauert schon länger als einen Tag.',
      vomitingSevere:
        'Häufiges Erbrechen kann ein Zeichen einer Infektion sein und Sie austrocknen.',
      vomiting: 'Erzählen Sie Ihrem Team vom Erbrechen, damit es Ihnen helfen kann.',
      nausea: 'Erzählen Sie Ihrem Team von der Übelkeit, damit es Ihnen helfen kann.',
      mouthEating:
        'Schmerzen in Mund oder Rachen, die Essen, Trinken oder Schlafen schwer machen, sind ein Grund anzurufen.',
      mouthSore:
        'Eine neue wunde Stelle im Mund kann ein Zeichen einer Infektion sein. Sagen Sie Ihrem Team Bescheid.',
      pain: 'Starke oder neue Schmerzen sind ein Grund, Ihrem Team Bescheid zu sagen.',
    },
    tip: {
      takeTemperature:
        'Messen Sie Ihre Temperatur, wann immer Ihnen warm ist, Sie gerötet sind, frösteln oder sich nicht wohlfühlen.',
      keepNumbers:
        'Halten Sie die Nummern Ihrer Klinik griffbereit und wissen Sie, welche Sie anrufen, wenn die Praxis geöffnet und wenn sie geschlossen ist.',
    },
    clinic: {
      title: 'Die Nummern Ihrer Klinik',
      lede: 'Werden immer zuerst gezeigt, wenn ein Eintrag sagt, dass Sie anrufen sollen. Nur verschlüsselt auf diesem Gerät gespeichert.',
      name: 'Name der Klinik oder des Teams (freiwillig)',
      afterHours: 'Nummer außerhalb der Sprechzeiten',
      afterHoursHint: 'Die Nummer, die Ihr Team Ihnen für Nächte und Wochenenden gegeben hat.',
      daytime: 'Nummer während der Sprechzeiten (freiwillig)',
      save: 'Nummern speichern',
      saved: 'Auf diesem Gerät gespeichert.',
      invalid: 'Geben Sie eine Telefonnummer mit Ziffern, Leerzeichen, +, ( ), - oder Punkten ein.',
      edit: 'Nummern ändern',
      current: '{name}: außerhalb der Sprechzeiten {phone}',
    },
    drift: {
      title: 'Eine Änderung, die Sie vielleicht festhalten möchten',
      body: 'Ihre täglichen Aktivitäten waren an {days} der letzten {window} Tage „ziemlich“ oder stärker eingeschränkt. Manche Studien fragen nach der täglichen Aktivität (ECOG genannt).',
      question: 'Ihr ECOG ist jetzt vielleicht {value}. Ihre Angaben aktualisieren?',
      ecog2:
        'ECOG 2: Sie können sich selbst versorgen, aber nicht arbeiten, und sind mehr als den halben Tag auf den Beinen.',
      ecog3:
        'ECOG 3: Sie können sich nur teilweise selbst versorgen und sind mehr als den halben Tag im Bett oder Sessel.',
      confirm: 'Ja, meine Angaben aktualisieren',
      dismiss: 'Jetzt nicht',
      confirmed: 'Aktualisiert. Ihre Studienergebnisse wurden auf diesem Gerät neu geprüft.',
      careTeam:
        'Nur Ihr Behandlungsteam kann sagen, wie Ihr ECOG ist. Fragen Sie beim nächsten Termin danach.',
    },
    trends: {
      title: 'Ihre letzten zwei Wochen',
      lede: 'Jeder Balken ist ein Tag. Eine Lücke heißt: an diesem Tag kein Eintrag.',
      temperature: 'Temperatur',
      feverLine: 'Fiebergrenze: 38,0 °C',
      weight: 'Gewicht: {from} am {fromDate}, {to} am {toDate}.',
      none: 'Noch keine Einträge. Ihre Verläufe beginnen mit dem ersten.',
      dayValue: '{date}: {value}',
      noEntry: '{date}: kein Eintrag',
      summary: '{name}: am schlimmsten {level} am {date}.',
    },
    agenda: {
      title: 'Für Ihren nächsten Termin',
      lede: 'Punkte aus Ihren Einträgen, die Sie ansprechen sollten. Ihr Behandlungsteam entscheidet, was sie bedeuten.',
      fever: 'Fieber an {days} der letzten 14 Tage; am höchsten {max} °C (zuletzt am {date}).',
      activity:
        'Sie fühlen sich seit {days} Tagen in Folge müde. Manche Studien fragen nach der täglichen Aktivität (ECOG). Fragen Sie Ihr Team danach.',
      weight:
        'Gewicht in den letzten {window} Tagen um {percent} % gesunken: {from} kg am {date}, jetzt {to} kg. Fragen Sie Ihr Team danach.',
      symptoms: {
        mouth_sores:
          'Wunde Stellen in Mund oder Rachen: mittel oder stärker an {days} der letzten {window} Tage.',
        decreased_appetite:
          'Wenig Appetit: mittel oder stärker an {days} der letzten {window} Tage.',
        nausea: 'Übelkeit: mittel oder stärker an {days} der letzten {window} Tage.',
        vomiting: 'Erbrechen: an {days} der letzten {window} Tage.',
        diarrhea: 'Durchfall: an {days} der letzten {window} Tage.',
        constipation: 'Verstopfung: mittel oder stärker an {days} der letzten {window} Tage.',
        shortness_of_breath:
          'Kurzatmigkeit: mittel oder stärker an {days} der letzten {window} Tage.',
        fatigue: 'Müdigkeit: mittel oder stärker an {days} der letzten {window} Tage.',
        pain: 'Schmerzen: mittel oder stärker an {days} der letzten {window} Tage.',
        numbness_tingling:
          'Taubheit oder Kribbeln: mittel oder stärker an {days} der letzten {window} Tage.',
        chills: 'Schüttelfrost: an {days} der letzten {window} Tage.',
      },
    },
    story: {
      nav: 'Symptomverlauf',
      title: 'Symptomverlauf',
      lede: 'Eine Seite für Ihr Behandlungsteam: die Einträge der letzten sieben Tage, mit Ihren eigenen Bewertungen.',
      period: '{from} bis {to}',
      logged: 'Einträge: {count} von 7 Tagen',
      redDays: 'Tage mit „jetzt anrufen“: {count}',
      amberDays: 'Tage mit „dem Team Bescheid sagen“: {count}',
      temperatureMax: 'Höchste Temperatur: {value}',
      temperatureNone: 'Keine Temperaturen eingetragen.',
      feverDays: 'Tage mit 38,0 °C oder mehr: {count}',
      noSymptoms: 'Diese Woche wurde kein Symptom höher als „keine“ bewertet.',
      symptom: 'Symptom',
      worst: 'Am stärksten',
      print: 'Symptomverlauf drucken',
      open: 'Den Symptomverlauf der Woche öffnen',
      back: 'Zurück zum Tagespuls',
      empty: 'Diese Woche noch keine Einträge.',
      footer:
        'Vom Patienten berichtet, mit Skalen nach dem PRO-CTCAE des NCI. Auf dem Gerät des Patienten erstellt; keine Diagnose.',
      briefTitle: 'Symptomverlauf (letzte 7 Tage)',
    },
    reminder: {
      title: 'Tägliche Erinnerung',
      lede: 'Eine unauffällige Erinnerung jeden Tag zur selben Zeit. Ihr Text erwähnt nie Ihre Gesundheit.',
      enable: 'Jeden Tag erinnern',
      time: 'Uhrzeit',
      allow: 'Benachrichtigungen erlauben',
      blocked: 'Benachrichtigungen sind in den Einstellungen dieses Browsers blockiert.',
      calendar: 'Zu meinem Kalender hinzufügen',
      calendarHint:
        'Speichert einen täglichen Termin mit demselben unauffälligen Text, damit Ihr Kalender Sie erinnert, auch wenn die App geschlossen ist.',
      fileName: 'inclusion-taeglicher-eintrag.ics',
    },
    notify: {
      title: 'Inclusion',
      body: 'Zeit für Ihren täglichen Eintrag.',
    },
    dashboard: {
      title: 'Tagespuls',
      due: 'Sie haben heute noch keinen Eintrag gemacht.',
      done: 'Heute eingetragen.',
      open: 'Eintragen',
      openPage: 'Tagespuls öffnen',
    },
  },
} satisfies Translation;
