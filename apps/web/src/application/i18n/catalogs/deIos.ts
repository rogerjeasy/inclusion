// German copy used only by the iOS app (translation of enIos.ts). Never "teilnahmeberechtigt"
// (invariant I7).
import type { NativeTranslation } from './native';

export const deIos: NativeTranslation = {
  ios: {
    capability: {
      rulesHint:
        'Dieses Gerät kann die KI auf dem Gerät gerade nicht ausführen. Die Regeln prüfen trotzdem jede Studie; einige Fragen bleiben offen.',
      open: 'Sehen, wo die KI läuft',
    },
    model: {
      title: 'KI auf diesem Gerät',
      lede: 'Inclusion beantwortet Studienfragen mit Apple Intelligence, auf diesem Gerät. Das braucht es dafür.',
      available: 'Bereit. Studienfragen und Befunde werden auf diesem Gerät gelesen.',
      downloading:
        'Apple Intelligence lädt sein Modell. Lassen Sie dieses Gerät im WLAN und am Ladegerät. Das kann eine Weile dauern.',
      notEnabled:
        'Apple Intelligence ist ausgeschaltet. Schalten Sie es in den Einstellungen unter „Apple Intelligence & Siri“ ein und kommen Sie dann zurück.',
      notEligible:
        'Dieses Gerät kann Apple Intelligence nicht ausführen. Die Regeln prüfen trotzdem jede Studie, und einige Fragen bleiben für Ihr Behandlungsteam offen.',
      unavailable:
        'Die KI auf diesem Gerät ist gerade nicht bereit. Versuchen Sie es später noch einmal.',
      requirements: 'Was die KI auf dem Gerät braucht',
      reqDevice:
        'Ein Gerät, das Apple Intelligence unterstützt: iPhone 15 Pro oder neuer, oder ein iPad oder Mac mit M1-Chip oder neuer',
      reqEnabled: 'Apple Intelligence in den Einstellungen eingeschaltet',
      reqModel: 'Das Modell von Apple Intelligence geladen (es lädt sich im WLAN von selbst)',
      met: 'Erledigt',
      notMet: 'Noch nicht',
      unknown: 'Noch nicht bekannt',
      openSettings: 'Einstellungen öffnen',
      checking: 'Wird alle paar Sekunden neu geprüft …',
      warmUp: 'KI jetzt vorbereiten',
      warming: 'KI wird vorbereitet …',
      warm: 'Die KI ist bereit zu antworten.',
      cloudNote:
        'Wenn dieses Gerät die KI nicht ausführen kann, können Sie unter „Wo die KI läuft“ die private Cloud-Sicherung einschalten.',
    },
    airplane: {
      title: 'Flugmodus-Challenge',
      lede: 'Prüfen Sie es selbst: Inclusion prüft Studien ganz ohne Internet, weil alles auf diesem Gerät passiert.',
      start: 'Flugmodus-Challenge starten',
      step1:
        'Schalten Sie den Flugmodus ein. Öffnen Sie das Kontrollzentrum und tippen Sie auf das Flugzeug.',
      online: 'Dieses Gerät ist noch online.',
      offline: 'Dieses Gerät ist offline.',
      step2: 'Prüfen Sie jetzt Studien, ohne Internet.',
      run: 'Studien offline prüfen',
      needOffline: 'Schalten Sie zuerst den Flugmodus ein.',
      needFacts: 'Bestätigen Sie zuerst Ihre Angaben, damit es etwas zu prüfen gibt.',
      running: 'Studien werden auf diesem Gerät geprüft …',
      proofTitle: 'Der Beweis, aus dem Datenschutzprotokoll',
      proof:
        'Während der Challenge: {onDevice} KI-Prüfungen auf diesem Gerät · {requests} Netzwerkanfragen · {patient} mit Ihren Daten.',
      done: 'Geschafft. Inclusion hat {trials} Studien ohne Internet geprüft.',
      doneBody: 'Sie können den Flugmodus wieder ausschalten.',
    },
    lock: {
      title: 'Inclusion sperren',
      body: 'Face ID, Touch ID oder Ihren Code verlangen, um Inclusion zu öffnen. Ihre Angaben sind auf diesem Gerät immer verschlüsselt.',
      toggle: 'Mit {method} sperren',
      faceID: 'Face ID',
      touchID: 'Touch ID',
      opticID: 'Optic ID',
      passcode: 'Ihrem Code',
      after: 'Sperren, wenn Inclusion so lange verlassen wurde:',
      immediately: 'Sofort',
      minute: '1 Minute',
      minutes: '{minutes} Minuten',
      unavailable: 'Legen Sie auf diesem Gerät einen Code fest, um die Sperre zu nutzen.',
      locked: 'Inclusion ist gesperrt',
      lockedBody: 'Entsperren Sie, um Ihre Angaben und Ergebnisse zu sehen.',
      unlock: 'Entsperren',
      reason: 'Entsperren Sie Inclusion, um Ihre Gesundheitsangaben zu sehen.',
    },
    notify: {
      quiet: 'Inclusion hat eine Neuigkeit',
      reminder: 'Eine Studie, die Sie interessiert, ist vielleicht ab morgen möglich.',
      remind: 'Am Tag vorher erinnern',
      reminderSet: 'Erinnerung am {date}. Sie zeigt keine medizinischen Details.',
      reminderCancel: 'Erinnerung löschen',
      reminderDenied:
        'Mitteilungen sind für Inclusion ausgeschaltet. Sie können sie in den Einstellungen einschalten.',
      reminderFailed: 'Die Erinnerung konnte nicht gesetzt werden. Versuchen Sie es noch einmal.',
      watchTitle: 'Änderungs-Wächter',
      watchBody:
        'Wenn eine Studie ihre Regeln ändert, prüft Inclusion sie auf diesem Gerät neu. Sie bekommen nur dann einen Hinweis, wenn eine gespeicherte oder passende Studie die Gruppe wechselt. Der Hinweis sagt nur „Inclusion hat eine Neuigkeit“.',
      watchToggle: 'Mich informieren, wenn sich eine Studie ändert, der ich folge',
      lockScreen: 'Hinweise zeigen auf dem Sperrbildschirm nie medizinische Details.',
      allow: 'Mitteilungen erlauben',
      denied: 'Mitteilungen sind für Inclusion in den Einstellungen ausgeschaltet.',
    },
    amend: {
      changedOn: 'Diese Studie hat ihre Kriterien am {date} geändert.',
      changed: 'Diese Studie hat ihre Kriterien geändert.',
      added: 'Neue Regel',
      removed: 'Regel entfernt',
      changedRule: 'Regel geändert',
      before: 'Vorher: „{text}“',
      after: 'Jetzt: „{text}“',
      groupChanged: 'Ihre Gruppe hat sich geändert: {from} → {to}.',
      groupSame: 'Ihre Gruppe ist gleich geblieben: {group}.',
      groupNew: 'Neu für Sie: {group}.',
      sites: '{count} rekrutierende Zentren kamen dazu oder haben wieder geöffnet.',
      homeTitle: 'Studien, denen Sie folgen, haben sich geändert',
      homeBody: 'Mit der neuesten Studienliste haben diese Studien für Sie die Gruppe gewechselt:',
      gone: 'Nicht mehr in der Liste',
      shift: '{from} → {to}',
    },
    families: {
      row: '{label}: {count} ähnliche Studien',
      unnamed: '{count} ähnliche Studien',
      show: 'Ähnliche Studien zeigen',
      hide: 'Ähnliche Studien ausblenden',
    },
    trial: {
      sitesClosed: '{count} weitere Zentren rekrutieren noch nicht oder sind geschlossen.',
    },
    config: {
      off: 'Das ist im Moment ausgeschaltet.',
      updateTitle: 'Bitte aktualisieren Sie Inclusion',
      updateBody:
        'Diese Version kann nicht mehr verwendet werden. Aktualisieren Sie Inclusion im App Store, um Studien weiter sicher zu prüfen.',
      updateButton: 'App Store öffnen',
    },
    telemetry: {
      title: 'Anonyme Zählungen',
      usage: 'Anonyme Nutzungszahlen teilen',
      usageBody:
        'Zählt, welchen Weg jede KI-Prüfung genommen hat (dieses Gerät, Cloud-Sicherung oder nur Regeln), wie lange sie gedauert hat und warum. Nie Ihre Angaben, Fragen, Studien oder Ihren Ort.',
      impact: 'Meine Prüfungen in den öffentlichen Summen zählen',
      impactBody:
        'Zählt eins zu öffentlichen Zählern dazu: durchgeführte Prüfungen, geteilte Zusammenfassungen und Studienkontakte. Keine Erkrankung, keine Studie und kein Ort.',
      demo: 'Die Demo zählt nie zu den öffentlichen Summen.',
    },
    reportCard: {
      nav: 'Zeugnis der Modelle',
      title: 'Wie oft die KI mit Fachleuten übereinstimmt',
      lede: 'Gemessen an {size} von Fachleuten bewerteten Fragen ({benchmark}). Es werden nur veröffentlichte Ergebnisse gezeigt.',
      notMeasured: 'Noch nicht gemessen',
      agreement: 'Übereinstimmung mit Fachleuten: {value}',
      unsafe: 'Fehler, die in die Irre führen könnten: {value}',
      unknownRate: 'Frage offen gelassen: {value}',
      measured: 'Gemessen an {n} Fragen, {date}.',
      thisDevice: 'Dieses Gerät',
      missing: 'Das Zeugnis ist in dieser Version nicht enthalten.',
      backends: {
        'apple-foundation-models': 'Apple Intelligence (iPhone, iPad, Mac)',
        'gemini-nano-android': 'Gemini Nano (Android)',
        'gemini-nano-web': 'Gemini Nano (Chrome)',
        'cloud-judge': 'Private Cloud-Sicherung (Gemini)',
        'rules-only': 'Nur Regeln, ohne KI',
      },
    },
    pdf: {
      share: 'Zusammenfassung als PDF teilen',
      failed: 'Das PDF konnte nicht erstellt werden. Versuchen Sie es noch einmal.',
      page: 'Seite {n} von {total}',
      rules: 'Regeln: {pass} passen · {open} unbekannt · {fail} passen nicht',
      site: 'Nächstes rekrutierendes Zentrum: {site}',
      sites: 'Rekrutierende Zentren: {count}',
      disagree: 'Unterlagen, die sich widersprechen',
      calendarLine: '{title} ({id}): möglich ab {date}',
      stale: 'Eintrag zuletzt aktualisiert am {date}: Rufen Sie vor der Reise an.',
    },
    export: {
      title: 'Einen Apple-Health-Export importieren',
      body: 'Tippen Sie in der Health-App auf Ihr Bild und dann auf „Alle Gesundheitsdaten exportieren“. Wählen Sie hier die Datei export.zip oder den Ordner clinical-records darin. Nur die klinischen Unterlagen werden gelesen, auf diesem Gerät.',
      zip: 'export.zip wählen',
      folder: 'Ordner wählen',
      NOT_EXPORT:
        'Das ist kein Apple-Health-Export. Wählen Sie die Datei export.zip oder ihren Ordner clinical-records.',
      TOO_LARGE: 'Dieser Export ist zu groß, um ihn auf diesem Gerät zu lesen.',
    },
    contradiction: {
      question: 'Meine Unterlagen widersprechen sich bei {fact}: Welches Ergebnis stimmt?',
      suggested: 'Neueste Biopsie: vorgeschlagen',
      newest: 'Am neuesten',
      line: '{source}, {date}',
    },
    night: {
      theme: 'Nacht (wenig Licht)',
      body: 'Dunkel, mit sanften Farben und ohne Bewegung, zum Lesen spät am Abend.',
    },
    resume: {
      paused:
        'Die Prüfung wurde pausiert. Sie macht weiter, wo sie aufgehört hat, wenn Sie zurückkommen.',
    },
    qa: {
      unavailable:
        'Dafür braucht es die KI auf diesem Gerät, und sie ist noch nicht bereit. Sie können trotzdem jede Regel auf dieser Seite lesen.',
    },
    purposes: {
      ROUTING_TELEMETRY: 'Anonyme Nutzungszahlen (keine persönlichen Daten)',
      IMPACT_COUNT: 'Öffentliche Summen: eins mehr (keine persönlichen Daten)',
      PUSH_REGISTRATION: 'Hinweise zur Studienliste (für alle gleich)',
    },
    infoPlist: {
      NSCameraUsageDescription:
        'Inclusion verwendet die Kamera, um einen medizinischen Befund auf diesem Gerät zu lesen. Das Foto wird nie gespeichert oder gesendet.',
        'Inclusion verwendet die Kamera, um den Kopplungscode eines Familienkreises zu scannen. Nichts davon wird hochgeladen.',
      NSFaceIDUsageDescription:
        'Inclusion verwendet Face ID, um Ihre Gesundheitsangaben auf diesem Gerät zu sperren.',
      NSHealthShareUsageDescription:
        'Inclusion liest Ihre Gesundheitsunterlagen auf diesem Gerät, um zu prüfen, welche klinischen Studien passen könnten. Nichts wird hochgeladen.',
      NSHealthClinicalHealthRecordsShareUsageDescription:
        'Inclusion liest Ihre Gesundheitsunterlagen auf diesem Gerät, um zu prüfen, welche klinischen Studien passen könnten. Nichts wird hochgeladen.',
    },
  },
};
