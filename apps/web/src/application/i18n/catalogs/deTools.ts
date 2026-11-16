// German copy for the planning tools (translation of enTools.ts). Never "geeignet" as a verdict
// (invariant I7).
import type { Translation } from '../translate';

export const deTools = {
  interview: {
    eyebrow: 'Geführte Fragen',
    title: 'Erzählen Sie uns von Ihrer Krebserkrankung',
    lede: 'Keine Unterlagen? Beantworten Sie stattdessen kurze Fragen. Wählen Sie eine Antwort aus oder schreiben Sie sie mit Ihren eigenen Worten. Überspringen Sie, was Sie nicht wissen: Es wird zu einer Frage an Ihr Behandlungsteam.',
    cardTitle: 'Keine Unterlagen? Beantworten Sie Fragen',
    cardBody: 'Etwa 15 kurze Fragen, eine nach der anderen. Alles bleibt auf diesem Gerät.',
    start: 'Mit den Fragen beginnen',
    progress: 'Frage {n} von {total}',
    known: 'Sie haben bereits bestätigt: {value}',
    keep: 'Beibehalten und weiter',
    save: 'Speichern und weiter',
    skip: 'Ich weiß es nicht',
    back: 'Vorherige Frage',
    ownWords: 'Oder antworten Sie mit Ihren eigenen Worten',
    ownWordsHint:
      'Zum Beispiel: „Mein Befund sagt HER2 1+.“ Die KI auf diesem Gerät liest es. Ihre Worte verlassen dieses Gerät nie.',
    read: 'Meine Antwort lesen',
    understood: 'Wir haben verstanden: {value}',
    basedOn: 'Aus Ihren Worten: „{quote}“',
    confirm: 'Ja, das stimmt',
    notRight: 'Nein, ich wähle selbst',
    notUnderstood:
      'In Ihren Worten haben wir keine klare Antwort gefunden. Wählen Sie oben eine Antwort aus oder „Ich weiß es nicht“.',
    noModel:
      'Zum Eintippen einer Antwort wird die KI auf diesem Gerät gebraucht. Sie können trotzdem oben eine Antwort auswählen.',
    demoHint: 'Demo: Antworten Sie für die erfundene Person, nicht für sich selbst.',
    doneTitle: 'Das waren alle Fragen. Vielen Dank.',
    doneBody:
      'Ihre Antworten werden auf diesem Gerät als bestätigte Angaben gespeichert. Sie können jede davon unter Ihre Angaben ändern. Übersprungene Fragen werden zu Fragen an Ihr Behandlungsteam.',
    answered: 'Jetzt beantwortet: {count}',
    toFacts: 'Ihre Angaben ansehen',
    toResults: 'Studien prüfen',
    restart: 'Die Fragen noch einmal durchgehen',
    q: {
      primary_cancer: 'Welche Krebsart haben Sie?',
      age_years: 'Wie alt sind Sie?',
      sex_at_birth: 'Welches Geschlecht wurde Ihnen bei der Geburt zugewiesen?',
      pregnancy_status: 'Sind Sie schwanger?',
      stage: 'In welchem Stadium ist der Krebs?',
      histology: 'Welche Art von Krebszellen nennt Ihr Befund?',
      brain_mets_status: 'Hat sich der Krebs im Gehirn ausgebreitet?',
      measurable_disease: 'Lässt sich der Krebs auf Bildern messen?',
      er_status: 'Ist der Krebs Östrogenrezeptor-positiv (ER)?',
      pr_status: 'Ist der Krebs Progesteronrezeptor-positiv (PR)?',
      her2_status: 'Wie lautet das HER2-Ergebnis?',
      germline_brca: 'Haben Sie eine vererbte BRCA-Veränderung?',
      egfr_status: 'Hat der Krebs eine EGFR-Mutation?',
      alk_status: 'Hat der Krebs eine ALK-Veränderung?',
      pdl1_tps_percent: 'Wie hoch ist Ihr PD-L1-Wert (TPS) in Prozent?',
      prior_lines_metastatic:
        'Wie viele Behandlungspläne hatten Sie, seit sich der Krebs ausgebreitet hat?',
      prior_therapy_classes: 'Welche Arten von Krebsbehandlung hatten Sie?',
      last_systemic_therapy_date: 'Wann haben Sie zuletzt ein Krebsmedikament bekommen?',
      ecog: 'Welcher Satz passt am besten zu Ihrem Alltag?',
      conditions: 'Haben Sie eine dieser anderen Erkrankungen?',
      allergies: 'Sind Sie gegen eines dieser Dinge allergisch?',
    },
    help: {
      primary_cancer:
        'Inclusion deckt im Moment Brustkrebs und nicht-kleinzelligen Lungenkrebs ab.',
      age_years: 'Studien geben eine Altersspanne an.',
      sex_at_birth: 'Manche Studien nehmen nur ein Geschlecht auf.',
      pregnancy_status: 'Die meisten Krebsstudien können keine schwangeren Personen aufnehmen.',
      stage:
        'Die Notizen Ihrer Ärztin oder Ihres Arztes oder Ihr Pathologiebefund nennen meist das Stadium, zum Beispiel „Stadium IV“.',
      histology:
        'Suchen Sie in Ihrem Pathologiebefund nach Wörtern wie „duktal“, „lobulär“ oder „Adenokarzinom“.',
      brain_mets_status:
        'Studien fragen oft, ob die Ausbreitung im Gehirn behandelt wurde und stabil ist.',
      measurable_disease:
        'Ihre Onkologin oder Ihr Onkologe kann Ihnen sagen, ob sich ein Tumor auf Bildern messen lässt.',
      er_status: 'Ihr Pathologiebefund gibt ER als Prozentwert oder als positiv oder negativ an.',
      pr_status: 'Ihr Pathologiebefund gibt PR als Prozentwert oder als positiv oder negativ an.',
      her2_status:
        'Ihr Pathologiebefund gibt HER2 als IHC 0, 1+, 2+ oder 3+ an, manchmal mit einem ISH-Ergebnis.',
      germline_brca: 'Das kommt von einem Bluttest oder Speicheltest auf vererbte Gene.',
      egfr_status:
        'Das kommt von einem Test des Tumors oder einem Bluttest (Biomarker- oder Gentest).',
      alk_status: 'Das kommt von einem Test des Tumors (Biomarker- oder Gentest).',
      pdl1_tps_percent:
        'Ihr Pathologiebefund kann PD-L1 als Prozentwert angeben, den sogenannten TPS.',
      prior_lines_metastatic:
        'Zählen Sie jeden verschiedenen Behandlungsplan, seit sich der Krebs ausgebreitet hat. Wenn Sie nicht sicher sind, wählen Sie „Ich weiß es nicht“.',
      prior_therapy_classes:
        'Wählen Sie alle Arten aus, die Sie hatten, und sagen Sie dann, ob die Liste vollständig ist.',
      last_systemic_therapy_date:
        'Der Tag Ihrer letzten Chemotherapie, Tablette oder Infusion gegen den Krebs.',
      ecog: 'Ärztinnen und Ärzte nennen das den ECOG-Wert. Er hilft Studien einzuschätzen, wie aktiv Sie sind.',
      conditions:
        'Wählen Sie alles aus, was zutrifft, und sagen Sie dann, ob die Liste vollständig ist.',
      allergies:
        'Wählen Sie alles aus, was zutrifft, und sagen Sie dann, ob die Liste vollständig ist.',
    },
    ecog0: 'Ich kann alles tun, was ich vor dem Krebs getan habe.',
    ecog1:
      'Ich kann leichte Arbeit machen, etwa Haushalt oder Büroarbeit, aber keine schwere körperliche Arbeit.',
    ecog2:
      'Ich kann mich selbst versorgen und bin mehr als den halben Tag auf den Beinen, aber ich kann nicht arbeiten.',
    ecog3:
      'Ich kann mich nur teilweise selbst versorgen und liege oder sitze mehr als den halben Tag.',
    ecog4: 'Ich kann mich nicht selbst versorgen und liege oder sitze den ganzen Tag.',
  },
  qa: {
    title: 'Eine Frage zu dieser Studie stellen',
    lede: 'Stellen Sie eine Frage zu dieser Studie. Die KI auf diesem Gerät antwortet nur aus dem öffentlichen Eintrag der Studie und zeigt die Sätze, die sie verwendet hat. Ihre Frage verlässt dieses Gerät nie.',
    label: 'Ihre Frage',
    hint: 'Zum Beispiel: Wie oft sind die Besuche?',
    examples: 'Probieren Sie eine davon:',
    exampleVisits: 'Wie oft sind die Besuche?',
    examplePlacebo: 'Gibt es ein Placebo?',
    exampleBiopsy: 'Brauche ich eine neue Biopsie?',
    ask: 'Fragen',
    unavailable:
      'Dafür braucht es die KI auf diesem Gerät, und dieser Browser hat sie noch nicht. Sie können trotzdem jede Regel auf dieser Seite lesen.',
    checkModel: 'Dieses Gerät auf der Seite Datenschutz prüfen',
    notFound:
      'Der Eintrag der Studie beantwortet das nicht. Das Studienteam kann es: Die Kontaktdaten stehen auf dieser Seite.',
    answerLabel: 'Antwort der KI auf diesem Gerät',
    sources: 'Gestützt auf diese Sätze aus dem Eintrag:',
    caution:
      'Eine KI kann sich irren. Lesen Sie die verwendeten Sätze und klären Sie es mit dem Studienteam.',
    kinds: {
      SUMMARY: 'Zusammenfassung',
      INCLUSION: 'Wer teilnehmen kann',
      EXCLUSION: 'Wer nicht teilnehmen kann',
      QUESTION: 'Regel',
      BURDEN: 'Was die Studie verlangt',
      SITES: 'Zentren',
    },
  },
  browse: {
    nav: 'Alle Studien',
    eyebrow: 'Alle Studien',
    title: 'Alle Studien durchsuchen',
    lede: 'Sehen Sie sich alle Studien auf diesem Gerät an, bevor Sie Unterlagen hinzufügen. Ihre Suchen und Filter bleiben auf diesem Gerät.',
    search: 'Suchen',
    searchHint: 'Ein Medikament, ein Wort im Titel, eine Stadt oder eine NCT-Nummer',
    cancer: 'Krebsart',
    anyCancer: 'Jede Krebsart',
    phase: 'Phase',
    anyPhase: 'Jede Phase',
    distance: 'Entfernung',
    anywhere: 'Überall',
    withinKm: 'Im Umkreis von {km} km',
    noLocation:
      'Geben Sie Ihre Postleitzahl (ZIP) ein, um nach Entfernung zu filtern und zu sortieren.',
    setLocation: 'Postleitzahl eingeben',
    burden: 'Was die Studie verlangt',
    noPlacebo: 'Kein Placebo (laut Register)',
    noBiopsy: 'Keine neue Biopsie nötig (laut Register)',
    sort: 'Reihenfolge',
    sortUpdated: 'Zuletzt aktualisiert',
    sortDistance: 'Nächste zuerst',
    sortPhase: 'Späteste Phase zuerst',
    count: 'Gefundene Studien: {count}',
    of: 'Von {total} Studien auf diesem Gerät.',
    none: 'Keine Studie passt zu diesen Filtern. Entfernen Sie einen davon.',
    reset: 'Filter löschen',
    more: '{count} weitere anzeigen',
    sites: 'Rekrutierende Zentren: {count}',
    stale: 'Seit über einem Jahr nicht aktualisiert',
    noTrials:
      'Die Studienliste ist noch nicht auf diesem Gerät. Prüfen Sie Ihre Verbindung und kommen Sie zurück.',
    fromHome: 'Alle Studien durchsuchen',
  },
  compare: {
    nav: 'Gemerkt',
    eyebrow: 'Gemerkte Studien',
    title: 'Gemerkt und nebeneinander',
    lede: 'Behalten Sie die Studien, über die Sie sprechen möchten, und stellen Sie zwei oder drei nebeneinander. Alles bleibt auf diesem Gerät.',
    open: 'Studien vergleichen',
    savedTitle: 'Gemerkte Studien',
    savedEmpty:
      'Noch keine Studien gemerkt. Öffnen Sie eine Studie und tippen Sie auf „Studie merken“, um sie hier zu behalten.',
    remove: '{id} aus den gemerkten Studien entfernen',
    pickTitle: 'Studien zum Vergleichen wählen',
    pickHelp:
      'Wählen Sie bis zu {max} Studien. Gemerkte Studien stehen zuerst, dann Ihre Ergebnisse in ihrer Reihenfolge.',
    pickFull: 'Sie haben {max} gewählt. Entfernen Sie eine, um eine andere hinzuzufügen.',
    pickEmpty:
      'Prüfen Sie zuerst Studien oder merken Sie sich einige. Dann können Sie sie hier vergleichen.',
    tableTitle: 'Nebeneinander',
    needTwo: 'Wählen Sie mindestens 2 Studien, um sie nebeneinander zu sehen.',
    caption: 'Vergleich von {count} Studien',
    feature: 'Was verglichen wird',
    rowStatus: 'Ihr Ergebnis',
    rowPhase: 'Phase',
    rowDistance: 'Nächstes rekrutierendes Zentrum',
    rowSites: 'Rekrutierende Zentren',
    rowRules: 'Geprüfte Regeln',
    rules: '{pass} passen · {open} offen · {fail} passen nicht',
    rowOpen: 'Angaben, die offene Regeln klären würden',
    openNone: 'Keine',
    rowUpdated: 'Eintrag zuletzt aktualisiert',
    stale: 'Vor über einem Jahr. Rufen Sie vor der Anreise an.',
    notScreened: 'Noch nicht geprüft',
    notStated: 'Nicht angegeben',
    details: 'Studie öffnen',
    showMore: '{count} weitere anzeigen',
    showLess: 'Weniger anzeigen',
  },
} satisfies Translation;
