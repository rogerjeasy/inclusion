// German copy for the remote controls, Amendment Watch, trial families, Report Snap, reminders,
// the Airplane Challenge, the vault lock, the brief PDF and the Model Report Card (translation of
// enFeatures.ts). Never "geeignet" or "teilnahmeberechtigt" (invariant I7).
import type { Translation } from '../translate';

export const deFeatures = {
  config: {
    turnedOff: 'Das ist im Moment ausgeschaltet.',
    turnedOffBody:
      'Alles andere in Inclusion funktioniert weiter. Versuchen Sie es später noch einmal.',
    updateTitle: 'Bitte aktualisieren Sie Inclusion',
    updateBody:
      'Diese Version von Inclusion ist zu alt, um sie zu nutzen. Laden Sie die Seite neu, um die neueste Version zu bekommen. Ihre Angaben bleiben auf diesem Gerät.',
    updateButton: 'Neu laden',
    updateVersion: 'Diese Version: {current}. Nötig: {minimum} oder neuer.',
  },
  counts: {
    title: 'Anonyme Zählungen',
    lede: 'Zwei freiwillige Zählungen helfen uns zu sehen, wie Inclusion auf echten Geräten funktioniert. Jede ist nur ein Zählerstand auf unserem Server, nie ein Eintrag über Sie.',
    usageLabel: 'Anonyme Nutzungszählungen teilen',
    usageBody:
      'Zählt, welchen Weg jede KI-Prüfung genommen hat (auf diesem Gerät, über die private Cloud-Reserve oder nur Regeln), wie lange sie dauerte und warum eine Reserve genutzt wurde. Höchstens einmal pro Prüfung gesendet.',
    impactLabel: 'Meine Prüfungen in öffentlichen Summen mitzählen',
    impactBody:
      'Zählt eins zu den öffentlichen Summen hinzu: durchgeführte Prüfungen, geteilte Kurzberichte und Klicks auf „Diese Studie kontaktieren“. Aus, solange Sie es nicht einschalten.',
    impactDemo: 'Prüfungen in der Demo zählen nie zu den öffentlichen Summen.',
    never:
      'Nie gesendet: Ihre Angaben, Ihre Fragen, welche Studien Sie angesehen haben oder die Tageszeit. Jede Sendung steht im Protokoll unten.',
  },
  amend: {
    title: 'Was sich an dieser Studie geändert hat',
    updatesTitle: 'Neues zu Ihren Studien',
    updatesBody: 'Mit der neuesten Studienliste haben sich diese Studien für Sie geändert:',
    changedOn: 'Kriterien am {date} geändert.',
    changed: 'Kriterien geändert.',
    sitesOne: '{count} Studienzentrum hat sich geändert.',
    sitesOther: '{count} Studienzentren haben sich geändert.',
    groupChanged: 'Ihre Gruppe: {from} → {to}.',
    groupSame: 'Ihre Gruppe hat sich nicht geändert.',
    sectionChangedOn: 'Diese Studie hat ihre Kriterien am {date} geändert.',
    sectionChanged: 'Diese Studie hat ihre Kriterien in der neuesten Studienliste geändert.',
    kinds: {
      ADDED: 'Neue Regel',
      REMOVED: 'Regel entfernt',
      CHANGED: 'Regel geändert',
    },
    before: 'Vorher',
    after: 'Jetzt',
    noWording: 'Der Wortlaut im Register ist für diese Änderung nicht verfügbar.',
    source:
      'Aus dem öffentlichen Register. Inclusion hat Ihre Angaben auf diesem Gerät erneut geprüft; nur das Studienteam kann das bestätigen.',
    chip: 'Geändert am {date}',
    see: 'Ansehen, was sich geändert hat',
  },
  family: {
    title: '{label}: {count} ähnliche Studien',
    defaultLabel: 'Eine Studienfamilie',
    lede: 'Diese Studien testen dieselbe Art von Behandlung für dieselbe Krebsart. Jede hat ihre eigenen Regeln und Zentren.',
    chip: 'Ähnliche Studien',
    show: 'Alle {count} zeigen',
    hide: 'Ausblenden',
  },
  recheck: {
    partial:
      'Ihre letzte Änderung wurde an {count} von {total} Studien geprüft: nur an denen, die das Geänderte nutzen. Die anderen bleiben, wie sie waren.',
  },
  publicBrowse: {
    noLocation:
      'Für die Entfernung braucht es Ihre Postleitzahl, die auf Ihrem Gerät bleibt. Probieren Sie die Demo oder legen Sie ein Konto an, um sie einzugeben.',
    tryTitle: 'Studien mit Ihren eigenen Angaben prüfen',
    tryBody:
      'Zum Stöbern brauchen Sie nichts anzugeben. Um zu sehen, welche dieser Studien passen könnten, geben Sie Ihre Angaben in der Demo oder in Ihrem eigenen Konto ein. Sie bleiben auf diesem Gerät.',
    back: 'Alle Studien',
    cta: 'Alle Studien ansehen, ohne Konto',
  },
  reportCard: {
    title: 'Zeugnis der Modelle',
    lede: 'Wie oft jeder KI-Bewerter bei denselben veröffentlichten Testfragen mit den Antworten von Fachleuten übereinstimmte. Gefährliche Fehler zählen am meisten: eine Antwort, die eine Studie fälschlich näher an eine Übereinstimmung rücken würde.',
    none: 'Es wurden noch keine Ergebnisse veröffentlicht.',
    benchmark: 'Testsatz: {benchmark}, {count} Fragen.',
    backend: 'Bewerter',
    agreement: 'Übereinstimmung mit Fachleuten',
    unsafe: 'Gefährliche Fehler',
    unknown: 'Antwort „unbekannt“',
    measured: 'Gemessen',
    n: '({count} Fragen)',
    notMeasured: 'Noch nicht gemessen',
    thisDevice: 'Dieser Browser',
    how: 'Gemessen mit der offenen Auswertung im Inclusion-Repository, nie geschätzt. Eine Antwort „unbekannt“ ist sicher: Die Frage geht an Ihr Behandlungsteam.',
    backends: {
      'gemini-nano-web': 'Gemini Nano in Chrome',
      'gemini-nano-android': 'Gemini Nano auf Android',
      'apple-foundation-models': 'Apple-Modell auf dem Gerät',
      'cloud-judge': 'Private Cloud-Reserve',
      'rules-only': 'Nur Regeln (ohne KI)',
    },
  },
  reminder: {
    remind: 'An diesem Datum erinnern',
    on: 'Erinnerung gesetzt',
    ics: 'Meine Erinnerungen in meinen Kalender übernehmen',
    icsHint:
      'In der Kalenderdatei steht an jedem Datum nur „{title}“: kein Studienname und kein medizinisches Detail.',
    notifyAsk: 'Mich auch in diesem Browser benachrichtigen',
    notifyOn: 'Benachrichtigungen sind in diesem Browser an. Darin steht nur „{title}“.',
    notifyDenied:
      'Dieser Browser blockiert Benachrichtigungen von Inclusion. Erinnerungen erscheinen trotzdem hier, wenn Sie die App öffnen.',
    notifyUnsupported:
      'Dieser Browser kann keine Benachrichtigungen anzeigen. Erinnerungen erscheinen trotzdem hier, wenn Sie die App öffnen.',
    inApp: 'Im Web erscheinen Erinnerungen, wenn Sie Inclusion öffnen.',
    notifyTitle: 'Inclusion hat eine Neuigkeit',
    notifyBody: 'Öffnen Sie Inclusion, um sie zu sehen.',
    arrivedTitle: 'Eine Studie, die Sie interessiert, ist jetzt vielleicht möglich',
    arrivedBody:
      'Das ist laut Ihren Unterlagen der früheste mögliche Termin. Nur das Studienteam kann das bestätigen.',
    dismiss: 'Erinnerung entfernen',
  },
  airplane: {
    online: 'Dieses Gerät ist gerade online.',
    offline: 'Dieses Gerät ist offline.',
    start: 'Probe starten',
    retry: 'Noch einmal versuchen',
    again: 'Probe wiederholen',
    stillOnline:
      'Sie sind noch online. Schalten Sie den Flugmodus ein (oder das WLAN aus) und versuchen Sie es noch einmal. Die Probe startet von selbst, sobald Sie offline sind.',
    noFacts:
      'Fügen Sie zuerst einige Angaben hinzu und bestätigen Sie sie, damit es etwas zu prüfen gibt.',
    noTrials:
      'Die Studienliste ist noch nicht auf diesem Gerät. Verbinden Sie sich einmal mit dem Internet, um sie herunterzuladen, und versuchen Sie es dann noch einmal.',
    needs: 'Sie brauchen zuerst bestätigte Angaben und die Studienliste auf diesem Gerät.',
    running: 'Offline. {trials} Studien werden auf diesem Gerät geprüft …',
    doneTitle: 'Fertig ohne Internet: {trials} Studien auf diesem Gerät geprüft.',
    proofDeviceOne: '{count} KI-Prüfung auf diesem Gerät',
    proofDeviceOther: '{count} KI-Prüfungen auf diesem Gerät',
    proofPatientOne: '{count} Anfrage mit Ihren Daten',
    proofPatientOther: '{count} Anfragen mit Ihren Daten',
    proofNetworkOne:
      '{count} weitere Netzwerkanfrage versucht (sie konnte das Gerät nicht verlassen)',
    proofNetworkOther:
      '{count} weitere Netzwerkanfragen versucht (keine konnte das Gerät verlassen)',
    proofSource:
      'Gezählt aus dem Datenschutz-Protokoll unten, das jede Anfrage dieser App auflistet.',
  },
  lock: {
    title: 'Mit Fingerabdruck, Gesicht oder PIN sperren',
    lede: 'Wenn die Sperre an ist, öffnet sich Ihr Bereich erst, nachdem dieses Gerät geprüft hat, dass Sie es sind. Nach 5 Minuten Abwesenheit sperrt er sich wieder.',
    on: 'Die Sperre ist an.',
    off: 'Die Sperre ist aus.',
    turnOn: 'Sperre einschalten',
    turnOff: 'Sperre ausschalten',
    lockNow: 'Jetzt sperren',
    passkeyName: 'Inclusion-Sperre auf diesem Gerät',
    failed: 'Das hat nicht geklappt. Versuchen Sie es noch einmal.',
    unsupported:
      'Dieser Browser kann Fingerabdruck, Gesicht oder PIN nicht nutzen, um Inclusion zu sperren. Ihre Angaben sind trotzdem mit einem Schlüssel verschlüsselt, den dieser Browser nicht exportieren kann. Um andere fernzuhalten, sperren Sie Ihr Gerät oder nutzen Sie einen Browser, der Passkeys unterstützt.',
    noAuthenticator:
      'Dieses Gerät hat keinen Fingerabdruck, keine Gesichtserkennung und keine Displaysperre mit PIN, die der Browser nutzen kann. Ihre Angaben sind trotzdem mit einem Schlüssel verschlüsselt, den dieser Browser nicht exportieren kann. Richten Sie auf diesem Gerät eine Displaysperre ein, um das zu nutzen.',
    encrypted:
      'Alles, was Inclusion hier speichert, ist auf diesem Gerät verschlüsselt. Die Sperre prüft zusätzlich, dass Sie es sind, bevor etwas angezeigt wird. Dabei sind weder ein Konto noch ein Server beteiligt.',
    lockedTitle: 'Inclusion ist gesperrt',
    lockedBody:
      'Nutzen Sie Fingerabdruck, Gesicht oder die PIN des Geräts, um Ihren Bereich zu öffnen.',
    unlock: 'Entsperren',
  },
  briefPlus: {
    suggested: 'Neuester Wert: vorgeschlagen',
    useSuggested: 'Neuesten Wert verwenden',
    questionDisputed: '(Ihre Unterlagen widersprechen sich: Welcher Wert stimmt jetzt?)',
    disputesTitle: 'Unterlagen, die sich widersprechen',
    disputeCurrent: 'jetzt verwendet: {value}',
    criteria: '{rules}, {open}',
    criteriaRulesOne: '{met} von {total} Regel erfüllt',
    criteriaRulesOther: '{met} von {total} Regeln erfüllt',
    criteriaOpenOne: '{count} noch offen',
    criteriaOpenOther: '{count} noch offen',
    nearby: 'Rekrutierende Zentren in der Nähe:',
    nothingToSend:
      'Noch nichts zu senden: Beantworten Sie mindestens eine Frage mit einem passenden Wert, oder schreiben Sie eine Notiz.',
  },
  pdf: {
    button: 'Als PDF teilen oder speichern',
    shared: 'Von diesem Gerät geteilt.',
    saved: 'Als PDF auf diesem Gerät gespeichert.',
    failed:
      'Das PDF ließ sich nicht erstellen. Versuchen Sie es noch einmal, oder drucken Sie die Seite.',
    footer:
      'Inclusion · auf diesem Gerät erstellt · nur das Studienteam kann eine Übereinstimmung bestätigen',
    synthetic: 'Erfundene Person (Demo): kein echter Mensch.',
  },
  review: {
    needsTitle: 'Die Regeln dieser Studie werden gerade geprüft.',
    needsBody:
      'Die Checkliste dieser Studie wurde aus dem Register erstellt und wartet darauf, dass eine ehrenamtliche Pflegekraft oder Studienkoordination sie prüft. Fragen Sie das Studienteam nach jeder Regel, die Ihnen wichtig ist.',
  },
  snap: {
    reading: 'Das Foto wird auf diesem Gerät gelesen …',
    photoAlt: 'Ihr Foto des Befunds, auf dem die Textstelle jeder Angabe markiert ist',
    caption:
      'Die markierten Wörter zeigen, wo die Angabe gelesen wurde. Das Foto bleibt auf diesem Gerät und wird nicht gespeichert.',
    noDetector:
      'Dieser Browser kann keine Wörter auf einem Foto finden, deshalb sind die Textstellen unten aufgelistet statt markiert. Das Foto bleibt auf diesem Gerät und wird nicht gespeichert.',
    found: 'Auf dem Foto markiert',
    notPlaced: 'Ließ sich auf dem Foto nicht zuordnen: Prüfen Sie diese Angabe selbst',
    show: 'Auf dem Foto zeigen',
    errors: {
      DEMO_ONLY:
        'Die Demo nutzt nur erfundene Personen. Melden Sie sich an, um Ihren eigenen Befund zu lesen.',
      DISABLED: 'Das ist im Moment ausgeschaltet.',
      NOT_AN_IMAGE: 'Diese Datei ist kein Foto. Wählen Sie ein JPEG- oder PNG-Bild einer Seite.',
      TOO_LARGE:
        'Dieses Foto ist zu groß zum Lesen. Nehmen Sie es noch einmal auf, oder wählen Sie ein kleineres Bild.',
      MODEL_UNAVAILABLE:
        'Zum Lesen von Fotos braucht es die KI auf diesem Gerät, und sie ist nicht bereit. Prüfen Sie die KI auf der Seite Datenschutz, oder tippen Sie den Befund stattdessen ein.',
      UNREADABLE:
        'Das Foto ließ sich nicht lesen. Versuchen Sie es noch einmal: die ganze Seite flach, bei gutem Licht, eine Seite pro Foto.',
      NOTHING_FOUND:
        'Auf dieser Seite wurde nichts gefunden, wonach Inclusion sucht. Sie können Angaben selbst auf der Seite Ihre Angaben hinzufügen.',
    },
  },
} satisfies Translation;
