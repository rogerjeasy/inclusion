// German copy for Visit Loop (translation of enVisitLoop.ts). Never "teilnahmeberechtigt" (I7).
import type { Translation } from '../translate';

export const deVisitLoop = {
  visitLoop: {
    nav: 'Termine',
    eyebrow: 'Termin-Kreislauf',
    title: 'Ihre Termine',
    lede: 'Mit den richtigen Fragen hinein. Mit aktuellen Studienoptionen hinaus. Alles bleibt auf diesem Gerät.',
    careTeamDecides: 'Das sind Fragen, keine Ratschläge. Ihr Behandlungsteam entscheidet.',
    summaryTitle: 'Arztbrief nach dem Termin',
    upcomingTitle: 'Nächste Termine',
    noVisits:
      'Noch kein Termin geplant. Tragen Sie Ihren nächsten Termin ein, um Ihre Fragen vorzubereiten.',
    addTitle: 'Termin hinzufügen',
    editTitle: 'Diesen Termin ändern',
    date: 'Datum',
    time: 'Uhrzeit (optional)',
    clinician: 'Bei wem (optional)',
    clinicianHint: 'Zum Beispiel Dr. Patel',
    place: 'Wo (optional)',
    placeHint: 'Praxis oder Klinik',
    save: 'Termin speichern',
    cancel: 'Abbrechen',
    edit: 'Ändern',
    delete: 'Löschen',
    addSample: 'Einen synthetischen Termin für heute hinzufügen',
    today: 'Heute',
    visitAt: '{date} um {time}',
    errors: {
      DATE_INVALID: 'Geben Sie das Datum des Termins ein.',
      TIME_INVALID: 'Geben Sie eine Uhrzeit wie 09:30 ein oder lassen Sie das Feld leer.',
      TOO_LONG: 'Kürzen Sie die Namen (bis 120 Zeichen) oder löschen Sie einen alten Termin.',
    },
    reminderNote:
      'Am Morgen jedes Termins erinnert Inclusion Sie daran. Die Erinnerung sagt nie, worum es geht.',
    ics: 'Meine Termine in meinen Kalender übernehmen',
    notifyTitle: 'Inclusion: eine Erinnerung für heute',
    notifyBody: 'Öffnen Sie Inclusion, um sie zu sehen.',
    notifyAsk: 'Mit einer Mitteilung erinnern',
    todayTitle: 'Ihr Termin ist heute',
    todayBody:
      'Ihre Fragen stehen unten bereit. Nehmen Sie sie mit oder teilen Sie sie mit Ihrem Behandlungsteam.',
    agendaTitle: 'Fragen für Ihren Termin',
    agendaFor: 'Für Ihren Termin am {date}',
    agendaLede:
      'Auf diesem Gerät geordnet: zuerst Dringendes, dann die Fragen, die die meisten Studien klären, dann Befunde zum Besprechen.',
    agendaEmpty:
      'Noch keine Fragen. Prüfen Sie zuerst Studien: Dann findet Inclusion die Angaben, die die meisten Studien klären würden.',
    print: 'Drucken',
    share: 'Mit meinem Behandlungsteam teilen',
    shared: 'Verschlüsselter Link bereit. Nur wer diesen Link hat, kann ihn öffnen, bis {date}.',
    copy: 'Link kopieren',
    copied: 'Link kopiert',
    shareFailed:
      'Der Link konnte nicht erstellt werden. Prüfen Sie Ihre Verbindung und versuchen Sie es erneut.',
    answersHint:
      'Wenn Ihr Behandlungsteam antwortet, bestätigen Sie jede Antwort einzeln in der Zusammenfassung.',
    openBrief: 'Zusammenfassung öffnen',
    urgency: {
      '3': 'Jetzt anrufen',
      '2': 'Bei diesem Termin ansprechen',
      '1': 'Nachfragen',
      '0': 'Gut zu wissen',
    },
    agenda: {
      openIn:
        'Fragen Sie nach Ihrem Wert f\u00fcr {fact}. Er z\u00e4hlt bei {count} Studien, die ein Gespr\u00e4ch brauchen.',
      openInOne:
        'Fragen Sie nach Ihrem Wert f\u00fcr {fact}. Er z\u00e4hlt bei {count} Studie, die ein Gespr\u00e4ch braucht.',
      unknown: 'Fragen Sie nach Ihrem Wert für {fact}. Er klärt {settles} Studien.',
      unknownOne: 'Fragen Sie nach Ihrem Wert für {fact}. Er klärt {settles} Studie.',
      doorAlert:
        'Der Beginn mit {drug} würde {count} Studien schließen, die Ihnen heute offenstehen. Fragen Sie vor der ersten Dosis danach.',
      doorAlertOne:
        'Der Beginn mit {drug} würde {count} Studie schließen, die Ihnen heute offensteht. Fragen Sie vor der ersten Dosis danach.',
      calendar:
        '{nctId} könnte sich am {date} öffnen. Fragen Sie, ob der Zeitpunkt Ihrer Behandlung eine Rolle spielt.',
      nearRetest:
        'Eine Regel zu {fact} hält {nctId} geschlossen. Fragen Sie, ob ein neuer Test fällig ist.',
      nearTime:
        'Eine Frist zu {fact} hält {nctId} geschlossen. Fragen Sie, wann sie sich öffnen könnte.',
    },
    afterTitle: 'Nach Ihrem Termin',
    afterLede:
      'Fotografieren Sie den ausgedruckten Arztbrief oder tippen Sie Ihre Notizen. Er wird nur auf diesem Gerät gelesen, und nichts wird gespeichert, bevor Sie jeden Punkt bestätigen.',
    photo: 'Foto des Arztbriefs',
    photoHint:
      'JPEG oder PNG. Vom Modell auf dem Gerät gelesen; das Foto verlässt dieses Gerät nie.',
    notes: 'Oder tippen Sie Ihre Notizen',
    notesHint: 'Zum Beispiel: Echo: LVEF 58 %. Plan: Beginn mit Capecitabin.',
    read: 'Auf diesem Gerät lesen',
    useSample: 'Den synthetischen Arztbrief verwenden',
    sampleNote: 'Demo: Dieser Arztbrief ist synthetisch.',
    readErrors: {
      DEMO_ONLY:
        'Die Demo liest nur ihren synthetischen Arztbrief. Melden Sie sich an, um Ihren eigenen zu lesen.',
      DISABLED:
        'Das Lesen von Fotos ist gerade ausgeschaltet. Tippen Sie stattdessen Ihre Notizen.',
      EMPTY: 'Fügen Sie zuerst ein Foto hinzu oder tippen Sie Ihre Notizen.',
      NOT_AN_IMAGE: 'Wählen Sie ein JPEG- oder PNG-Foto.',
      TOO_LARGE: 'Dieses Foto ist zu groß. Nehmen Sie ein kleineres auf.',
      MODEL_UNAVAILABLE:
        'Zum Lesen eines Fotos braucht es das Modell auf dem Gerät. Tippen Sie Ihre Notizen oder laden Sie das Modell unter Datenschutz.',
      NOTHING_FOUND:
        'Es wurde nichts zum Speichern gefunden. Sie können Angaben selbst unter Ihre Angaben eintragen.',
    },
    reviewTitle: 'Prüfen Sie, was gefunden wurde',
    reviewLede:
      'Bestätigen Sie jeden Punkt, der zu Ihrem Arztbrief passt. Nur bestätigte Punkte werden gespeichert.',
    groupAnswers: 'Antworten auf Ihre offenen Fragen',
    groupMeds: 'Neue oder geplante Medikamente',
    groupPlans: 'Geplante Untersuchungen und nächster Termin',
    confirm: 'Bestätigen',
    confirmed: 'Bestätigt',
    quoteChecked: 'Wortgenau im Arztbrief gefunden.',
    quoteUnchecked: 'Konnte nicht am Foto geprüft werden. Vergleichen Sie es mit Ihrem Papier.',
    fromModel: 'Vom Modell auf dem Gerät gelesen',
    answersAgenda: 'Beantwortet eine Frage auf Ihrer Liste',
    status: {
      PLANNED: 'Geplant',
      NEW: 'Begonnen',
      CURRENT: 'Wird fortgesetzt',
      STOPPED: 'Abgesetzt',
    },
    procedures: {
      ECHO: 'Herzultraschall (Echo)',
      CT: 'CT',
      MRI: 'MRT',
      PET: 'PET',
      BONE_SCAN: 'Knochenszintigrafie',
      BIOPSY: 'Biopsie',
      SURGERY: 'Operation',
      RADIATION: 'Bestrahlung',
      BLOOD_TEST: 'Blutuntersuchung',
      OTHER: 'Sonstiges',
    },
    nextVisitLine: 'Nächster Termin: {date}',
    nextVisitAdds: 'Mit der Bestätigung kommt er zu Ihren Terminen.',
    saveConfirmed: 'Bestätigte Punkte speichern',
    nothingConfirmed: 'Bestätigen Sie mindestens einen Punkt, um zu speichern.',
    discard: 'Neu beginnen',
    saved:
      'Gespeichert. Erneut geprüfte Studien: {rescreened}. Jetzt mögliche Übereinstimmung: {possible}.',
    medsSaved:
      'Notierte Medikamente: {count}. Sie kommen erst in Ihre Behandlungsgeschichte, wenn Sie sie beginnen.',
    alertTitle: 'Vor der ersten Dosis',
    alertBody:
      'Der Beginn mit {drug} würde {count} Studien schließen, die Ihnen heute offenstehen.',
    alertBodyOne:
      'Der Beginn mit {drug} würde {count} Studie schließen, die Ihnen heute offensteht.',
    alertAsk:
      'Fragen Sie Ihre Onkologin oder Ihren Onkologen vor der ersten Dosis nach diesen Studien. Ihr Behandlungsteam entscheidet.',
    alertUntil: 'Angezeigt bis {date}. Die Frage steht auf Ihrer Liste.',
    dismiss: 'Ausblenden',
    openDoorCheck: 'Door Check öffnen',
    alertBodyNear:
      'Der Beginn mit {drug} würde {count} Studien schließen, die Ihnen heute offenstehen, darunter eine in {km} km Entfernung.',
    alertBodyOneNear:
      'Der Beginn mit {drug} würde {count} Studie schließen, die Ihnen heute offensteht, in {km} km Entfernung.',
    drugAsk: 'Was ist {drug}?',
    drugTitle: 'Über {drug}',
    drugHint:
      'Gefragt wird nur der öffentliche Name des Medikaments. Nichts über Sie oder Ihre Behandlung wird gesendet.',
    drugDisclaimer: 'Allgemeine Information, nicht über Ihre Behandlung.',
    drugGlossaryNone:
      'Für dieses Medikament gibt es noch keinen eingebauten Eintrag. Ihr Behandlungsteam kann erklären, was es ist und warum es gewählt wurde.',
    polish: 'Formulierung auf diesem Gerät verbessern',
    polished:
      'Formulierung vom Modell auf dem Gerät verbessert. Die Fragen und ihre Reihenfolge bleiben gleich.',
    polishOriginal: 'Ursprüngliche Formulierung zeigen',
    polishShow: 'Verbesserte Formulierung zeigen',
    polishUnavailable:
      'Dafür braucht es die KI auf diesem Gerät, und sie ist hier nicht bereit. Die Fragen sind so vollständig.',
    polishNothing:
      'Das Modell auf dem Gerät konnte die Formulierung nicht sicher verbessern, daher bleibt sie, wie sie ist.',
    polishShareNote:
      'Der Link für Ihr Behandlungsteam behält die Standardformulierung, in dessen eigener Sprache.',
    drugGlossary: {
      ADC_OTHER:
        'Ein Antikörper-Wirkstoff-Konjugat: ein Antikörper, der ein Merkmal auf Krebszellen findet und ein starkes Krebsmedikament direkt zu ihnen bringt.',
      ADC_TOPO1:
        'Ein Antikörper-Wirkstoff-Konjugat mit einem Topoisomerase-I-Hemmer, einem Medikament, das Krebszellen daran hindert, ihre DNA zu kopieren, direkt zu den Zielzellen.',
      ALK_TKI:
        'Eine zielgerichtete Tablette, die das Eiweiß ALK blockiert, das manche Lungenkrebsarten mit einer ALK-Veränderung antreibt.',
      ANTHRACYCLINE:
        'Eine Art Chemotherapie, die die DNA schnell wachsender Zellen schädigt. Das Team prüft oft vorher und währenddessen das Herz.',
      ANTIMETABOLITE:
        'Eine Art Chemotherapie, die den Bausteinen ähnelt, aus denen Zellen ihre DNA bauen, sodass sich schnell wachsende Krebszellen nicht kopieren können.',
      ANTI_HER2_ANTIBODY:
        'Ein Antikörper, der sich an das Eiweiß HER2 auf Krebszellen bindet und dessen Wachstumssignale blockiert.',
      ANTI_HER2_TKI:
        'Eine zielgerichtete Tablette, die das HER2-Wachstumssignal im Inneren der Krebszelle blockiert.',
      ANTI_VEGF:
        'Ein Medikament, das VEGF blockiert, ein Signal, mit dem Tumoren neue Blutgefäße bilden.',
      AROMATASE_INHIBITOR:
        'Eine Tablette zur Hormontherapie, die das Östrogen im Körper senkt, indem sie das Enzym Aromatase blockiert. Sie wird bei hormonrezeptor-positivem Brustkrebs eingesetzt.',
      CDK46_INHIBITOR:
        'Eine zielgerichtete Tablette, die CDK4 und CDK6 blockiert, Eiweiße, die Krebszellen bei der Teilung helfen. Sie wird meist mit einer Hormontherapie gegeben.',
      CHEMOTHERAPY:
        'Ein Medikament, das schnell wachsende Zellen wie Krebszellen abtötet oder ihre Teilung stoppt.',
      CTLA4_INHIBITOR:
        'Eine Immuntherapie, die eine Bremse des Immunsystems namens CTLA-4 löst, damit es Krebszellen angreifen kann.',
      EGFR_TKI:
        'Eine zielgerichtete Tablette, die EGFR blockiert, ein Wachstumssignal, das manche Lungenkrebsarten mit einer EGFR-Veränderung antreibt.',
      ENDOCRINE:
        'Eine Hormontherapie, die Hormone wie Östrogen senkt oder ihre Wirkung auf Krebszellen blockiert, die sie zum Wachsen brauchen.',
      KRAS_G12C_INHIBITOR:
        'Eine zielgerichtete Tablette, die eine bestimmte Veränderung im Eiweiß KRAS blockiert, G12C genannt, die bei manchen Krebsarten vorkommt.',
      MET_INHIBITOR:
        'Eine zielgerichtete Tablette, die das Eiweiß MET blockiert, das manche Krebsarten mit einer MET-Veränderung antreibt.',
      OTHER_TARGETED:
        'Eine zielgerichtete Therapie: ein Medikament, das ein bestimmtes Eiweiß oder Signal blockiert, das manchen Krebsarten beim Wachsen hilft.',
      PARP_INHIBITOR:
        'Eine zielgerichtete Tablette, die PARP blockiert, ein Eiweiß, mit dem Zellen ihre DNA reparieren. Sie wird vor allem bei Krebs mit einer BRCA-Veränderung eingesetzt.',
      PD1_PDL1_INHIBITOR:
        'Eine Immuntherapie, die den Kontrollpunkt PD-1 oder PD-L1 blockiert, damit das Immunsystem Krebszellen erkennen und angreifen kann.',
      PI3K_AKT_MTOR_INHIBITOR:
        'Eine zielgerichtete Tablette, die den PI3K-, AKT- oder mTOR-Signalweg blockiert, ein Wachstumssignal, das bei manchen Krebsarten zu aktiv ist.',
      PLATINUM:
        'Eine Art Chemotherapie mit Platin. Sie bindet sich an die DNA, sodass sich Krebszellen nicht teilen können.',
      RET_INHIBITOR:
        'Eine zielgerichtete Tablette, die das Eiweiß RET blockiert, das manche Krebsarten mit einer RET-Veränderung antreibt.',
      SERD: 'Eine Hormontherapie, die sich an den Östrogenrezeptor bindet und ihn abbaut, damit Östrogen die Krebszellen nicht mehr antreibt.',
      TAXANE:
        'Eine Art Chemotherapie, die verhindert, dass sich Krebszellen in zwei Zellen teilen.',
    },
    nextTitle: 'Nächster Termin',
    nextNone: 'Kein Termin geplant.',
    openVisits: 'Termine öffnen',
    nextQuestions: 'Fragen bereit: {count}',
    briefAgendaTitle: 'Themen für den Termin',
    briefVisitOn: 'Termin am {date}',
  },
} satisfies Translation;
