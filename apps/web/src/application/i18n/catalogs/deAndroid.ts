// German: the Android app's own screens and system surfaces (see enAndroid.ts).

export const deAndroid = {
  android: {
    capabilityRulesHint:
      'Dieses Telefon kann die KI auf dem Gerät gerade nicht ausführen. Die Regeln prüfen trotzdem jede Studie; manche Fragen bleiben offen.',
    capabilityLabel: 'Wo Fragen zu Studien beantwortet werden: {state}',
    off: 'Das ist im Moment ausgeschaltet.',
    update: {
      title: 'Bitte aktualisieren Sie Inclusion',
      body: 'Diese Version von Inclusion ist zu alt, um Studien sicher zu prüfen. Aktualisieren Sie sie bei Google Play, um weiterzumachen. Ihre Angaben bleiben auf diesem Gerät.',
      button: 'Google Play öffnen',
    },
    screening: {
      preparing: 'Die KI auf diesem Gerät wird vorbereitet …',
      retrying: 'Die KI auf diesem Gerät ist beschäftigt. Gleich neuer Versuch …',
      pausedBusy:
        'Die KI auf diesem Gerät blieb beschäftigt, deshalb ist die Prüfung pausiert. Sie geht in einer Minute von selbst weiter. Ihr Fortschritt ist gespeichert.',
      pausedQuota:
        'Die KI auf diesem Gerät hat ihr Limit vorerst erreicht, deshalb ist die Prüfung pausiert. Sie geht später von selbst weiter. Ihr Fortschritt ist gespeichert.',
      pausedBattery:
        'Die Prüfung ist pausiert, um Akku zu sparen. Sie geht später von selbst weiter. Ihr Fortschritt ist gespeichert.',
      pausedBackground:
        'Die Prüfung wurde pausiert, während Inclusion im Hintergrund war. Sie geht weiter, wenn Sie zurückkommen.',
      resume: 'Weiter prüfen',
      resumed: 'Es geht dort weiter, wo die Prüfung aufgehört hat.',
    },
    notify: {
      title: 'Inclusion',
      publicText: 'Inclusion hat eine Neuigkeit',
      progress: 'Studien werden auf diesem Gerät geprüft: {done} von {total}',
      working: 'Studien werden auf diesem Gerät geprüft …',
      paused: 'Prüfung pausiert. Öffnen Sie Inclusion, um weiterzumachen.',
      stop: 'Stoppen',
      reminder: 'Eine Studie, die Sie interessiert, ist ab morgen vielleicht möglich.',
      channelUpdates: 'Neuigkeiten',
      channelUpdatesBody:
        'Wenn sich bei Studien, denen Sie folgen, etwas ändert. Nie mit Gesundheitsdetails.',
      channelReminders: 'Erinnerungen',
      channelRemindersBody: 'Erinnerungen, die Sie für Termine unter „Demnächst“ gesetzt haben.',
      channelWork: 'Studien prüfen',
      channelWorkBody: 'Zeigt den Fortschritt, während Studien auf diesem Gerät geprüft werden.',
      askTitle: 'Unauffällige Benachrichtigungen erlauben?',
      askBody:
        'Inclusion kann Sie informieren, wenn sich etwas ändert. Auf dem Sperrbildschirm steht immer nur „Inclusion hat eine Neuigkeit“, nie etwas über Ihre Gesundheit.',
      allow: 'Erlauben',
      later: 'Nicht jetzt',
      denied:
        'Benachrichtigungen für Inclusion sind aus. Sie können sie in den Einstellungen Ihres Telefons einschalten.',
    },
    resultsCheck: {
      connected:
        'Portal verbunden. Einige Male am Tag und immer, wenn Sie nachsehen, fragt dieses Telefon dort nach neuen Ergebnissen.',
    },
    watch: {
      title: 'Änderungswache',
      body: 'Wenn eine neue Studienliste erscheint, prüft dieses Telefon Ihre Studien erneut, auf dem Gerät. Der Server weiß nie, welchen Studien Sie folgen. Ändert sich eine gespeicherte oder mögliche Studie, bekommen Sie eine unauffällige Benachrichtigung.',
      label: 'Meine Studien auf Änderungen prüfen',
      changedOn: 'Diese Studie hat ihre Kriterien am {date} geändert.',
      changedRecently: 'Diese Studie hat ihre Kriterien in der neuesten Studienliste geändert.',
      changesTitle: 'Was sich geändert hat',
      ADDED: 'Neue Regel',
      REMOVED: 'Regel entfernt',
      CHANGED: 'Regel geändert',
      before: 'Vorher',
      after: 'Jetzt',
      sitesChanged: 'Rekrutierende Zentren neu oder wieder geöffnet: {count}',
      groupChanged: 'Ihr Ergebnis hat sich von „{from}“ zu „{to}“ geändert.',
      groupSame: 'Ihr Ergebnis hat sich nicht geändert: „{group}“.',
      groupNew: 'Diese Studie ist neu in der Studienliste.',
      homeTitle: 'Studien, die ihre Kriterien geändert haben',
      homeBody:
        'Diese gespeicherten oder möglichen Studien haben sich in der neuesten Studienliste geändert:',
    },
    reminder: {
      set: 'Erinnere mich',
      on: 'Erinnerung am Tag vor dem {date}',
      cancel: 'Erinnerung löschen',
    },
    lock: {
      title: 'Inclusion sperren',
      body: 'Beim Öffnen von Inclusion und nach einer Minute Abwesenheit nach Fingerabdruck, Gesicht oder Displaysperre fragen.',
      label: 'Mit Fingerabdruck oder Displaysperre sperren',
      unavailable: 'Richten Sie zuerst eine Displaysperre auf diesem Telefon ein.',
      lockedTitle: 'Inclusion ist gesperrt',
      lockedBody: 'Ihre Angaben sind auf diesem Gerät verschlüsselt.',
      unlock: 'Entsperren',
      promptTitle: 'Inclusion entsperren',
      promptSubtitle: 'Ihre Angaben bleiben auf diesem Gerät.',
    },
    snap: {
      camera: 'Foto aufnehmen',
      gallery: 'Foto auswählen',
      reading: 'Das Foto wird auf diesem Gerät gelesen …',
      foundTitle: 'Auf dieser Seite gefunden',
      foundLine: '{fact}: „{quote}“',
      imageLabel: 'Ihr Foto, mit den Wörtern markiert, aus denen jede Angabe stammt',
      notMarked: 'Von der Seite gelesen, aber die genaue Stelle konnte nicht markiert werden.',
      notSaved:
        'Das Foto bleibt auf diesem Gerät und wird gelöscht, wenn Sie diese Ansicht verlassen.',
      errors: {
        IMAGE_UNREADABLE: 'Dieses Foto ließ sich nicht öffnen. Versuchen Sie ein anderes.',
        NO_TEXT:
          'Auf diesem Foto haben wir keinen Text gefunden. Nehmen Sie es bei gutem Licht, flach und scharf noch einmal auf.',
        MODEL_UNAVAILABLE:
          'Report Snap braucht die KI auf diesem Gerät. Richten Sie sie auf der Seite Datenschutz ein, oder fügen Sie den Text des Befunds ein.',
        MODEL_FAILED:
          'Die KI auf diesem Gerät konnte dieses Foto nicht lesen. Versuchen Sie es noch einmal, oder fügen Sie den Text des Befunds ein.',
        NOTHING_FOUND:
          'Wir haben die Seite gelesen, aber keine Angaben für Studien gefunden. Sie können Angaben von Hand hinzufügen.',
        NOT_GROUNDED:
          'Die KI hat Angaben vorgeschlagen, aber wir haben ihre Wörter auf dem Foto nicht gefunden, deshalb wurde nichts hinzugefügt. Versuchen Sie ein schärferes Foto.',
        DEMO_ONLY: 'In der Demo können nur erfundene Patienten verwendet werden.',
      },
    },
    facts: {
      ageRecent: 'Im letzten Monat gemessen.',
      ageMonths: 'Vor etwa {months} Monaten gemessen.',
      ageExplain:
        'Die meisten Studien wiederholen diese Tests beim Screening. Ein alter Wert ist kein Problem.',
      tooOld:
        'Das ist für manche Studienregeln zu alt, deshalb bleiben sie bis zu einem neueren Test offen. Das schließt Sie nie aus.',
      latestBiopsy: 'Neueste Biopsie',
      usedForNow: 'Vorerst verwendet',
      sideBySide: 'Nebeneinander',
    },
    brief: {
      pdf: 'Als PDF teilen',
      pdfFailed: 'Das PDF ließ sich nicht erstellen. Versuchen Sie stattdessen zu drucken.',
      pdfPage: 'Seite {n} von {total}',
      conflictsTitle: 'Unterlagen, die sich widersprechen',
      conflictQuestion:
        '{fact}: Meine Unterlagen widersprechen sich ({values}). Welches Ergebnis stimmt?',
      sites: 'Nächstes rekrutierendes Zentrum: {site}',
      criteria: 'Geprüfte Regeln: {pass} · {open}',
      criteriaPassOne: '{count} passt',
      criteriaPassOther: '{count} passen',
      criteriaOpenOne: '{count} offen',
      criteriaOpenOther: '{count} offen',
      possibleFrom: '{id}: möglich ab {date}',
    },
    family: {
      row: '{label}: {n} ähnliche Studien',
      unlabeled: 'Ähnliche Studien',
      show: 'Die {n} Studien zeigen',
      hide: 'Ausblenden',
    },
    explain: {
      title: 'In einfachen Worten',
      inclusion: 'Die Studie nimmt nur Menschen auf, für die das zutrifft.',
      exclusion: 'Die Studie nimmt keine Menschen auf, für die das zutrifft.',
      PASS: 'Ihre bestätigten Angaben passen zu dieser Regel.',
      FAIL: 'Ihre bestätigten Angaben passen nicht zu dieser Regel. Deshalb steht bei dieser Studie „Passt nicht“.',
      OPEN: 'Das können wir noch nicht sagen, deshalb bleibt diese Regel offen. Eine offene Regel schließt Sie nie aus.',
      checks: 'Sie betrachtet: {facts}.',
    },
    qa: {
      unavailable:
        'Dafür braucht es die KI auf diesem Gerät, und dieses Telefon hat sie noch nicht bereit. Sie können trotzdem jede Regel auf dieser Seite lesen.',
    },
    counts: {
      title: 'Anonyme Zählungen',
      body: 'Helfen Sie, Inclusion zu verbessern, ohne etwas über sich zu teilen. Diese Zählungen enthalten nie Ihre Angaben, Ihre Studien, Ihre Fragen oder genaue Uhrzeiten.',
      telemetry: 'Anonyme Nutzungszählungen teilen',
      telemetryHint:
        'Welchen Weg jede KI-Prüfung genommen hat (auf diesem Gerät, in der Cloud-Reserve oder nur Regeln), wie lange sie dauerte und warum sie ausgewichen ist. Höchstens einmal pro Prüfung gesendet.',
      impact: 'Meine Prüfungen in öffentlichen Summen mitzählen',
      impactHint:
        'Zählt 1 zu öffentlichen Summen hinzu, wenn Sie Studien prüfen, eine Zusammenfassung teilen oder eine Studie kontaktieren. Aus, solange Sie es nicht einschalten.',
      demo: 'Die Demo zählt nie zu den öffentlichen Summen.',
    },
    reportCard: {
      title: 'Zeugnis der Modelle',
      lede: 'Wie oft jede KI mit den Antworten von Fachleuten in unserem Testsatz übereinstimmte ({benchmark}, {size} Fragen). An Testfällen gemessen, nie an Ihren Daten.',
      notMeasured: 'Noch nicht gemessen',
      agreement: 'Übereinstimmung mit Fachleuten: {value}',
      unsafe: 'Gefährliche Fehler: {value}',
      unknown: 'Antwort „unbekannt“: {value}',
      measured: 'Gemessen am {date} mit {n} Fragen.',
      thisDevice: 'Dieses Gerät',
      backends: {
        'gemini-nano-web': 'Gemini Nano in Chrome',
        'gemini-nano-android': 'Gemini Nano auf Android',
        'apple-foundation-models': 'Apple Foundation Models',
        'cloud-judge': 'Cloud-Reserve',
        'rules-only': 'Nur Regeln',
      },
    },
    portal: {
      opening: 'Die Anmeldung bei Ihrem Portal wird geöffnet…',
      inBrowser:
        'Melden Sie sich auf der Seite des Portals an und kommen Sie dann hierher zurück. Es wird nichts gelesen, bevor Sie es erlauben.',
      errors: {
        CANCELLED:
          'Die Anmeldung wurde geschlossen, bevor sie fertig war. Es wurde nichts gelesen. Tippen Sie auf die Schaltfläche, um es noch einmal zu versuchen.',
        DENIED:
          'Das Portal hat Ihre Unterlagen nicht geteilt, weil der Zugriff nicht erlaubt wurde. Versuchen Sie es noch einmal und wählen Sie Erlauben.',
        EXPIRED:
          'Die Anmeldung hat zu lange gedauert, oder Inclusion wurde in der Zwischenzeit geschlossen. Bitte versuchen Sie es noch einmal.',
        OFFLINE:
          'Wir konnten das Portal nicht erreichen. Prüfen Sie Ihre Internetverbindung und versuchen Sie es noch einmal.',
        NO_BROWSER:
          'Auf diesem Telefon gibt es keinen Browser, um die Anmeldung beim Portal zu öffnen. Aktivieren oder installieren Sie einen Browser und versuchen Sie es dann noch einmal.',
        FAILED:
          'Wir konnten keine Unterlagen vom Portal holen. Versuchen Sie es in ein paar Minuten noch einmal.',
        NOTHING_FOUND:
          'Das Portal hat Ihre Unterlagen geschickt, aber wir haben darin keine Angaben für Studien gefunden. Sie können Angaben selbst eintragen.',
        DEMO_ONLY: 'In der Demo kann nur das Testportal mit erfundenen Personen genutzt werden.',
      },
    },
    purposes: {
      PUSH_TOPIC: 'Auf eine neue Studienliste achten (für alle gleich)',
      ROUTING_TELEMETRY: 'Anonyme Nutzungszählungen (nichts über Sie)',
      IMPACT_COUNT: 'Öffentliche Wirkungszählung (nichts über Sie)',
    },
  },
};
