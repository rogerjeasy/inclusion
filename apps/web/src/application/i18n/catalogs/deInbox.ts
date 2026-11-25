// German copy for Results Before the Call (translation of enInbox.ts). Never "geeignet" as a verdict
// (invariant I7).
import type { Translation } from '../translate';

export const deInbox = {
  inbox: {
    nav: 'Neue Ergebnisse',
    eyebrow: 'Ihre Ergebnisse vor dem Anruf',
    title: 'Ihre neuen Ergebnisse',
    lede: 'Neue Laborwerte und Befunde, gelesen auf diesem Gerät. Inclusion erklärt die Fachwörter und bereitet Ihre Fragen vor. Es sagt nie, was ein Ergebnis für Sie bedeutet: Das tut Ihr Behandlungsteam.',
    portalLabel: 'Patientenportal',
    check: 'Nach neuen Ergebnissen suchen',
    checkDemo: 'Das synthetische Portal prüfen',
    outcome: {
      new: 'Neue Ergebnisse sind da. Sie finden sie unten.',
      nothingNew: 'Nichts Neues seit dem letzten Mal.',
      backfillOne: 'Nichts Neues. 1 älterer Wert wurde Ihrem Verlauf hinzugefügt.',
      backfillOther: 'Nichts Neues. {count} ältere Werte wurden Ihrem Verlauf hinzugefügt.',
      noSource: 'Verbinden Sie zuerst Ihr Patientenportal oder importieren Sie eine Datei.',
      reconnect:
        'Ihre Anmeldung beim Portal ist abgelaufen. Verbinden Sie sich erneut, um nach neuen Ergebnissen zu suchen.',
      notFhir:
        'Diese Datei ist keine FHIR-Gesundheitsakte. Exportieren Sie Ihre Unterlagen als FHIR (JSON) und versuchen Sie es erneut.',
      demoOnly:
        'Die Demo verwendet nur synthetische Ergebnisse. Melden Sie sich an, um Ihre eigenen hinzuzufügen.',
      disabled:
        'Das Lesen von Fotos ist gerade ausgeschaltet. Bitte versuchen Sie es später erneut.',
      notImage: 'Wählen Sie ein Foto im Format JPEG oder PNG.',
      tooLarge: 'Dieses Foto ist zu groß. Versuchen Sie ein kleineres.',
      modelUnavailable:
        'Zum Lesen eines Fotos ist das Modell auf dem Gerät nötig. Sie erhalten es auf der Seite Datenschutz.',
      unreadable:
        'Inclusion konnte dieses Foto nicht lesen. Versuchen Sie es bei gutem Licht erneut, eine Seite nach der anderen.',
      failed:
        'Inclusion konnte Ihr Portal nicht erreichen. Prüfen Sie Ihre Verbindung und versuchen Sie es erneut.',
    },
    sources: {
      title: 'Woher neue Ergebnisse kommen',
      body: 'Ihr Portal sendet sie direkt an dieses Gerät. Eine FHIR-Datei oder ein Foto eines Papierbefunds geht auch.',
      connect: 'Mein Portal verbinden',
      connected:
        'Portal verbunden. Inclusion fragt dort nach neuen Ergebnissen, wenn Sie nachsehen.',
      file: 'FHIR-Datei importieren',
      photo: 'Foto eines Papierbefunds',
      photoBody: 'Wird nur auf diesem Gerät gelesen. Das Foto wird nie gespeichert oder gesendet.',
      photoNeedsModel: 'Zum Lesen eines Fotos ist das Modell auf dem Gerät nötig.',
      demo: 'In der Demo sendet ein synthetisches Portal bei jedem Nachsehen neue Ergebnisse.',
    },
    calm: {
      title: 'Wie möchten Sie neue Ergebnisse sehen?',
      body: 'Manche Menschen sehen Ergebnisse gern sofort. Andere hören sie lieber zuerst von ihrem Behandlungsteam. Sie können das jederzeit ändern.',
      afterCall: 'Ergebnisse erst zeigen, nachdem mein Team angerufen hat',
      afterCallHint: 'Neue Ergebnisse warten hier. Inclusion erinnert Sie nach {days} Tagen.',
      explain: 'Ergebnisse mit Erklärungen zeigen',
      explainHint:
        'Neue Ergebnisse erscheinen sofort, mit einfachen Worten und Fragen für Ihr Team.',
      current: 'Ihre Wahl: {choice}',
      change: 'Ändern',
    },
    today: {
      none: 'Nichts Neues seit Ihrem letzten Blick.',
      newOne: '1 neues Ergebnis zum Lesen.',
      newOther: '{count} neue Ergebnisse zum Lesen.',
      open: 'Neue Ergebnisse öffnen',
    },
    held: {
      title: 'Ergebnisse warten auf Sie',
      bodyOne:
        '1 neues Ergebnis wartet. Sie haben gewählt, Ergebnisse erst nach dem Anruf Ihres Teams zu sehen.',
      bodyOther:
        '{count} neue Ergebnisse warten. Sie haben gewählt, Ergebnisse erst nach dem Anruf Ihres Teams zu sehen.',
      called: 'Mein Team hat angerufen: anzeigen',
      later: 'Später erinnern',
      reminder: 'Es sind ein paar Tage vergangen. Hat Ihr Team Sie angerufen?',
    },
    notify: {
      title: 'Inclusion',
      body: 'In Inclusion wartet etwas auf Sie.',
    },
    empty: {
      title: 'Noch keine neuen Ergebnisse',
      body: 'Wenn Ihr Portal ein neues Ergebnis hat, sehen Sie hier nach. Inclusion zeigt nur, was seit dem letzten Mal neu ist.',
    },
    delivery: {
      from: 'Von {source}, {date}',
      statusNew: 'Neu',
      statusSeen: 'Geöffnet',
      statusAdded: 'Zu Ihren Angaben hinzugefügt',
      backfillOne: 'Außerdem wurde 1 älterer Wert Ihrem Verlauf hinzugefügt.',
      backfillOther: 'Außerdem wurden {count} ältere Werte Ihrem Verlauf hinzugefügt.',
      droppedOne: '1 Zeile auf dem Foto konnte nicht geprüft werden und wurde weggelassen.',
      droppedOther:
        '{count} Zeilen auf dem Foto konnten nicht geprüft werden und wurden weggelassen.',
    },
    labs: {
      title: 'Laborwerte',
      flag: {
        LOW: 'Unter dem Referenzbereich des Labors',
        HIGH: 'Über dem Referenzbereich des Labors',
        IN_RANGE: 'Im Referenzbereich des Labors',
        NO_RANGE: 'Kein Referenzbereich vom Labor gesendet',
      },
      range: 'Referenzbereich: {low} bis {high}',
      rangeLow: 'Referenzbereich: {low} oder mehr',
      rangeHigh: 'Referenzbereich: bis {high}',
      change: {
        FIRST: 'Das ist der erste Wert in Ihrem Verlauf.',
        UP: 'Gestiegen von {from} am {date}.',
        DOWN: 'Gesunken von {from} am {date}.',
        SAME: 'Gleich wie am {date}.',
        back: 'Wieder im Referenzbereich des Labors.',
        out: 'Jetzt außerhalb des Referenzbereichs des Labors.',
      },
      trendLabel: '{test}: Ihre Werte im Zeitverlauf',
      date: 'Datum',
      value: 'Wert',
    },
    reports: {
      title: 'Befunde',
      badge: 'Nur auf diesem Gerät gelesen',
      changedTitle: 'Was sich seit dem letzten Mal geändert hat',
      changedHint: 'Wörtlich aus Ihrem Befund übernommen.',
      impression: 'Beurteilung',
      comparison: 'Verglichen mit',
      fullReport: 'Ganzen Befund anzeigen',
      noReading:
        'Inclusion hat in diesem Befund keine zusammenfassenden Sätze gefunden. Der ganze Befund steht unten.',
      droppedOne: '1 Satz wurde weggelassen, weil er nicht wörtlich im Befund stand.',
      droppedOther: '{count} Sätze wurden weggelassen, weil sie nicht wörtlich im Befund standen.',
    },
    questions: {
      title: 'Fragen für Ihr Behandlungsteam',
      hint: 'Bereit für Ihren nächsten Anruf oder Termin.',
      titleFor: 'Fragen für {name}',
    },
    doorNews: {
      one: '1 Studie hat sich mit Ihren neuen Ergebnissen geändert',
      other: '{count} Studien haben sich mit Ihren neuen Ergebnissen geändert',
    },
    notMeaning: 'Inclusion sagt nicht, was das für Sie bedeutet. Das tut Ihr Behandlungsteam.',
    add: 'Diese Werte zu meinen Angaben hinzufügen',
    addHint: 'Ihre Studien-Übereinstimmungen werden sofort aktualisiert, auf diesem Gerät.',
    addedNone: 'Werte hinzugefügt. Dadurch hat sich keine Studienregel geändert.',
    addedNoTrials:
      'Werte hinzugefügt. Prüfen Sie die Studien, um zu sehen, wie sie Ihre Übereinstimmungen beeinflussen.',
    doors: {
      leadBack: 'Ihr Wert für {test} ist wieder bei {value}.',
      leadNow: 'Ihr Wert für {test} liegt jetzt bei {value}.',
      passOne: 'Bei 1 Studie sind die Regeln im Bereich {group} jetzt erfüllt.',
      passOther: 'Bei {count} Studien sind die Regeln im Bereich {group} jetzt erfüllt.',
      failOne: 'Bei 1 Studie sind die Regeln im Bereich {group} nicht mehr erfüllt.',
      failOther: 'Bei {count} Studien sind die Regeln im Bereich {group} nicht mehr erfüllt.',
      openedTitle: 'Studien, die näher gerückt sind',
      closedTitle: 'Studien, die weiter weg gerückt sind',
      viewTrials: 'Ihre Studien ansehen',
      groups: {
        BLOOD_COUNT: 'Blutbild',
        KIDNEY: 'Nierenwerte',
        LIVER: 'Leberwerte',
        HEART: 'Herzfunktion',
        TUMOR_MARKER: 'Tumormarker',
        IMAGING: 'Bildgebung',
        PATHOLOGY: 'Pathologie',
      },
    },
    explain: {
      ask: 'Über den {test}-Test',
      title: 'Über diesen Test',
      cloud: 'Öffentliche Frage, in der Cloud beantwortet',
      device: 'Auf diesem Gerät beantwortet',
      glossary: 'Aus dem eingebauten Glossar',
      hint: 'Gefragt wird nur der Name des Tests. Keines Ihrer Ergebnisse wird gesendet.',
      loading: 'Wird nachgeschlagen…',
      disclaimer: 'Allgemeine Information, nicht über Ihr Ergebnis.',
    },
    q: {
      whatChanged:
        'In meinem Befund steht: „{quote}“ Können Sie mir erklären, was das für mich bedeutet?',
      compareLast: 'Wie ist dieser Befund im Vergleich zu meinem letzten?',
      term: 'Was bedeutet „{term}“ in meinem Befund?',
      nextSteps:
        'Ändert dieser Befund meinen Behandlungsplan oder den Termin meiner nächsten Untersuchung?',
      trials: 'Könnte dieser Befund ändern, an welchen klinischen Studien ich teilnehmen könnte?',
      labOutside:
        'Mein Wert für {test} liegt außerhalb des Referenzbereichs. Was bedeutet das für meine nächste Behandlung?',
      labChange: 'Mein Wert für {test} ging von {from} auf {to}. Wie sehen Sie diese Änderung?',
      labTrials:
        'Ändern meine neuen Ergebnisse, an welchen klinischen Studien ich teilnehmen könnte?',
    },
    agenda: {
      held: 'Fragen Sie Ihr Behandlungsteam nach Ihren neuen Ergebnissen ({count}), die Sie zuerst von ihm hören wollten.',
      unread:
        'Fragen Sie nach Ihrem Befund vom {date}: Inclusion hat seine Zusammenfassung nicht gefunden.',
      doorsClosed:
        'Fragen Sie, wie Ihre neuen Ergebnisse die Studien beeinflussen: {count} sind weiter weg gerückt.',
      doorsOpened:
        'Fragen Sie nach den Studien, die durch Ihre neuen Ergebnisse näher gerückt sind: {count}.',
    },
  },
  resultsTests: {
    anc: {
      name: 'Absolute Neutrophilenzahl (ANC)',
      body: 'Neutrophile sind weiße Blutkörperchen, die Infektionen bekämpfen. Die ANC zählt, wie viele davon in Ihrem Blut sind. Manche Krebsbehandlungen senken sie eine Zeit lang, deshalb prüft das Behandlungsteam sie vor jeder Behandlung.',
    },
    platelets: {
      name: 'Thrombozytenzahl (Blutplättchen)',
      body: 'Blutplättchen sind kleine Blutzellen, die bei der Blutgerinnung helfen und Blutungen stoppen. Manche Krebsbehandlungen senken ihre Zahl eine Zeit lang, deshalb wird sie oft geprüft.',
    },
    hemoglobin: {
      name: 'Hämoglobin',
      body: 'Hämoglobin ist der Eiweißstoff in den roten Blutkörperchen, der Sauerstoff durch den Körper trägt. Ein niedriger Wert heißt Anämie (Blutarmut) und kann müde machen.',
    },
    wbc: {
      name: 'Leukozytenzahl (weiße Blutkörperchen)',
      body: 'Weiße Blutkörperchen helfen dem Körper, Infektionen zu bekämpfen. Dieser Test zählt sie alle zusammen. Die ANC zählt nur eine Art, die Neutrophilen.',
    },
    creatinine_clearance: {
      name: 'Kreatinin-Clearance',
      body: 'Dieser Test zeigt, wie gut Ihre Nieren ein Abfallprodukt namens Kreatinin aus dem Blut entfernen. Das Behandlungsteam nutzt ihn, um sichere Dosen mancher Medikamente zu wählen.',
    },
    egfr_kidney: {
      name: 'Geschätzte glomeruläre Filtrationsrate (eGFR)',
      body: 'Die eGFR schätzt, wie gut Ihre Nieren das Blut filtern. Sie wird aus einem Bluttest auf Kreatinin berechnet, zusammen mit Ihrem Alter und Geschlecht.',
    },
    creatinine: {
      name: 'Kreatinin im Blut',
      body: 'Kreatinin ist ein Abfallprodukt der Muskeln, das die Nieren entfernen. Sein Wert im Blut hilft zu zeigen, wie gut die Nieren arbeiten.',
    },
    bilirubin: {
      name: 'Gesamtbilirubin',
      body: 'Bilirubin ist ein gelber Stoff, der entsteht, wenn alte rote Blutkörperchen abgebaut werden. Die Leber scheidet es aus, deshalb hilft dieser Test zu zeigen, wie gut die Leber arbeitet.',
    },
    ast: {
      name: 'AST/GOT (Aspartat-Aminotransferase)',
      body: 'AST ist ein Enzym, das vor allem in der Leber vorkommt. Wenn Leberzellen gereizt sind, gelangt mehr davon ins Blut. Es gehört zu den üblichen Leberwerten.',
    },
    alt: {
      name: 'ALT/GPT (Alanin-Aminotransferase)',
      body: 'ALT ist ein Enzym, das vor allem in der Leber vorkommt. Wenn Leberzellen gereizt sind, gelangt mehr davon ins Blut. Es gehört zu den üblichen Leberwerten.',
    },
    lvef: {
      name: 'Linksventrikuläre Ejektionsfraktion (LVEF)',
      body: 'Die LVEF ist der Anteil des Blutes, den die Hauptpumpkammer des Herzens bei jedem Schlag auswirft. Sie wird mit einem Herzultraschall oder einer Bildgebung gemessen, oft vor und während mancher Behandlungen.',
    },
    cea: {
      name: 'CEA (karzinoembryonales Antigen)',
      body: 'CEA ist ein Eiweiß, das manche Krebsarten bilden. Das Behandlungsteam kann es im Blut über die Zeit messen, um manche Krebsarten zu verfolgen. Ein einzelner Wert sagt allein wenig aus, und auch andere Dinge können ihn verändern.',
    },
    ca153: {
      name: 'CA 15-3',
      body: 'CA 15-3 ist ein Eiweiß, das manche Brustkrebsarten bilden. Das Behandlungsteam kann es über die Zeit messen, zusammen mit Bildgebung und Untersuchungen. Auch andere Dinge können es verändern.',
    },
    ca2729: {
      name: 'CA 27.29',
      body: 'CA 27.29 ist ein Eiweiß, das manche Brustkrebsarten bilden. Wie CA 15-3 kann das Behandlungsteam es über die Zeit verfolgen, mit Bildgebung und Untersuchungen.',
    },
    ct: {
      name: 'Computertomografie (CT)',
      body: 'Eine CT nutzt Röntgenstrahlen und einen Computer, um genaue Bilder vom Inneren des Körpers zu machen. Eine Radiologin oder ein Radiologe liest die Bilder und schreibt den Befund.',
    },
    mri: {
      name: 'Magnetresonanztomografie (MRT)',
      body: 'Eine MRT nutzt einen starken Magneten und Radiowellen, keine Röntgenstrahlen, um genaue Bilder zu machen, oft vom Gehirn, von der Wirbelsäule oder der Leber.',
    },
    pet: {
      name: 'Positronen-Emissions-Tomografie (PET)',
      body: 'Eine PET nutzt eine kleine Menge eines radioaktiven Zuckers, um zu zeigen, wo Zellen sehr aktiv sind. Sie wird oft zusammen mit einer CT gemacht.',
    },
    pathology: {
      name: 'Pathologiebefund',
      body: 'Eine Pathologin oder ein Pathologe untersucht Gewebe aus einer Biopsie oder Operation unter dem Mikroskop. Der Befund beschreibt die Zellen und die Ergebnisse spezieller Tests.',
    },
  },
  resultsGlossary: {
    terms: {
      nodule: {
        name: 'Knoten (Nodulus)',
        body: 'Ein kleiner, runder Fleck oder Knoten, der auf einer Bildgebung zu sehen ist. Knoten haben viele Ursachen, und viele sind kein Krebs. Das Behandlungsteam entscheidet, was zu tun ist.',
      },
      lesion: {
        name: 'Läsion',
        body: 'Jeder Bereich von Gewebe, der auf einer Bildgebung oder unter dem Mikroskop anders als normal aussieht. Das Wort allein sagt nicht, was es ist.',
      },
      mass: {
        name: 'Raumforderung',
        body: 'Ein Knoten oder eine Wucherung auf einer Bildgebung, meist größer als ein kleiner Knoten (Nodulus).',
      },
      lymphNode: {
        name: 'Lymphknoten',
        body: 'Kleine, bohnenförmige Organe, die zum Immunsystem gehören. Befunde sagen oft, ob sie vergrößert aussehen.',
      },
      effusion: {
        name: 'Erguss',
        body: 'Zusätzliche Flüssigkeit in einem Raum im Körper, zum Beispiel um die Lunge herum (Pleuraerguss).',
      },
      sclerotic: {
        name: 'Sklerotisch',
        body: 'Beschreibt einen Knochenbereich, der auf einer Bildgebung dichter oder heller als üblich aussieht.',
      },
      lytic: {
        name: 'Lytisch (osteolytisch)',
        body: 'Beschreibt einen Knochenbereich, der auf einer Bildgebung dünner oder dunkler als üblich aussieht.',
      },
      enhancing: {
        name: 'Kontrastmittelanreicherung',
        body: 'Ein Bereich, der heller aussieht, nachdem bei der Untersuchung ein Kontrastmittel gegeben wurde.',
      },
      opacity: {
        name: 'Verschattung',
        body: 'Ein trüber oder weißer Bereich auf einem Lungenbild. Er hat viele mögliche Ursachen.',
      },
      characterize: {
        name: 'Zu klein zur Beurteilung',
        body: 'Der Fleck ist zu klein, als dass die Radiologin oder der Radiologe anhand dieser Untersuchung sagen kann, was er ist.',
      },
      impression: {
        name: 'Beurteilung',
        body: 'Die Zusammenfassung der Radiologin oder des Radiologen am Ende eines Befunds: die wichtigsten Punkte.',
      },
      comparison: {
        name: 'Vergleich',
        body: 'Die frühere Untersuchung, die die Radiologin oder der Radiologe angesehen hat, um zu sehen, was sich geändert hat.',
      },
      intracranial: {
        name: 'Intrakraniell',
        body: 'Im Inneren des Schädels, im oder um das Gehirn.',
      },
      lobe: {
        name: 'Lappen',
        body: 'Ein Abschnitt eines Organs. Die rechte Lunge hat drei Lappen, die linke Lunge hat zwei.',
      },
    },
  },
} satisfies Translation;
