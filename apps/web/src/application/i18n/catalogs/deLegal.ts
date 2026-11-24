// German copy for the privacy policy and the terms of use (translation of enLegal.ts).
import type { Translation } from '../translate';

export const deLegal = {
  legal: {
    updated: 'Zuletzt aktualisiert: {date}',
    draftTitle: 'Entwurf: Einige Angaben fehlen',
    draftBody:
      'Name, Adresse und Kontakt-E-Mail der Personen, die Inclusion betreiben, sind noch nicht eingetragen. Die Inhaberin oder der Inhaber dieser Website muss sie ergänzen, bevor diese Seite endgültig ist.',
    notSet: 'Noch nicht eingetragen',
    operatorTitle: 'Wer Inclusion betreibt',
    operatorName: 'Betreiber',
    operatorAddress: 'Adresse',
    operatorEmail: 'Kontakt-E-Mail',
    operatorLaw: 'Anwendbares Recht',
    contentsLabel: 'Auf dieser Seite',
    linksLabel: 'Rechtliches',
    privacyLink: 'Datenschutzerklärung',
    termsLink: 'Nutzungsbedingungen',
    agree:
      'Wenn Sie sich anmelden oder die Demo ausprobieren, stimmen Sie den Nutzungsbedingungen und der Datenschutzerklärung zu.',
    privacy: {
      eyebrow: 'Datenschutzerklärung',
      title: 'Ihre Gesundheitsdaten bleiben auf Ihrem Gerät',
      lede: 'Was Inclusion auf Ihrem Gerät speichert, was die App überhaupt sendet, wer uns beim Betrieb hilft und wie Sie alles löschen.',
      summary: {
        title: 'Das Wichtigste in Kürze',
        li1: 'Ihre Unterlagen, Angaben und Ergebnisse werden auf Ihrem Gerät gelesen und geprüft. Diese Daten werden nicht an uns gesendet.',
        li2: 'Was Sie speichern, wird auf Ihrem Gerät gesperrt (verschlüsselt), mit einem Schlüssel, der das Gerät nie verlässt.',
        li3: 'Einige Funktionen nutzen das Internet. Jede ist unten aufgeführt, und das Datenschutz-Protokoll in der App zeigt jede Anfrage, die die App stellt.',
        li4: 'Gesundheitsangaben gehen nur dann an ein KI-Modell in der Cloud, wenn Sie das einschalten, und nur als kurze Zusammenfassung ohne Namen oder andere Merkmale, die Sie erkennbar machen.',
        li5: 'Wir verkaufen Ihre Daten nie. Es gibt keine Werbung und keine Werbe-Tracker.',
        li6: 'Sie können jederzeit alles auf Ihrem Gerät löschen, mit Alles löschen (Panic Wipe).',
      },
      device: {
        title: 'Was auf Ihrem Gerät bleibt',
        p1: 'Inclusion erledigt die Hauptarbeit auf Ihrem Handy oder Computer: Dort liest die App Ihre Unterlagen, findet die Angaben und prüft sie gegen die Studienliste.',
        li1: 'Unterlagen, die Sie importieren oder fotografieren, die Angaben, die Sie bestätigen, Ihre Notizen und Einträge, Ihre Ergebnisse und Ihre gemerkten Studien.',
        li2: 'All das liegt in einem verschlüsselten Tresor auf Ihrem Gerät. Im Web lässt sich der Schlüssel nicht aus dem Browser herauskopieren.',
        li3: 'KI, die auf Ihrem Gerät läuft (Gemini Nano in Chrome oder auf Android, oder das Modell von Apple direkt auf dem iPhone), liest Ihre Unterlagen dort. Dieser Text verlässt das Gerät nicht.',
        li4: 'Ihre Sprache, Ihr Design und Ihre anderen Einstellungen werden ebenfalls nur auf Ihrem Gerät gespeichert.',
      },
      sent: {
        title: 'Was Ihr Gerät verlässt, und wann',
        p1: 'Die App braucht das Internet für einige Dinge. Keines davon sendet Ihre Unterlagen.',
        li1: 'Studienliste: Die App lädt dieselbe öffentliche Studienliste herunter, die alle bekommen. Dafür wird nichts über Sie gesendet.',
        li2: 'Anmeldung: Wenn Sie ein Konto anlegen, speichert Firebase Authentication (von Google) Ihre E-Mail-Adresse, Ihre Telefonnummer oder die ID Ihres Google- oder Apple-Kontos, damit Sie sich anmelden können.',
        li3: 'Sicherheitsprüfung: Um Missbrauch zu verhindern, weist die App nach, dass sie die echte App ist (reCAPTCHA Enterprise im Web, Play Integrity auf Android, App Attest auf dem iPhone). Diese Prüfungen nutzen Signale von Gerät und Browser, nie Ihre Gesundheitsdaten.',
        li4: 'App-Einstellungen: Die App lädt Ein- und Aus-Schalter und Grenzwerte von Firebase Remote Config herunter. Dafür wird eine zufällige ID für die App-Installation verwendet.',
        li5: 'Erklärungen zu Laborwerten: Wenn Sie fragen, was ein Test bedeutet, geht nur der öffentliche Name des Tests an das Cloud-KI-Modell von Google, nie Ihr Ergebnis.',
        li6: 'Problem melden: Wenn Sie einen Fehler in einem Studieneintrag melden, erhalten wir die Studien-ID, die Art des Problems und Ihren Kommentar, falls Sie einen schreiben. Bitte schreiben Sie keine persönlichen Angaben in den Kommentar.',
        li7: 'Patientenportal: Wenn Sie ein Patientenportal verbinden, kommen Ihre Unterlagen direkt vom Portal auf Ihr Gerät. Die Unterlagen laufen nicht über unsere Server.',
        li8: 'Website-Besuche: Wie bei jeder Website sieht unser Hosting-Anbieter (Google) Ihre Internetadresse und Ihren Browsertyp, wenn Seiten geladen werden.',
      },
      cloud: {
        title: 'Cloud-KI als Reserve: nur wenn Sie es einschalten',
        p1: 'Wenn Ihr Gerät selbst keine KI ausführen kann, können Sie unter Datenschutz „Zuerst das Gerät, private Cloud-Reserve“ wählen. Nur dann darf die App eine kurze Zusammenfassung an das Gemini-Modell von Google senden, über Firebase AI Logic und die Gemini Developer API.',
        p2: 'Die Zusammenfassung enthält keinen Namen, kein Geburtsdatum, keine Adresse, keine Postleitzahl, keine Aktennummer, keine Notizen, keine Zitate und keine genauen Daten. Enthalten sind die Angaben, die die Studienregeln brauchen (etwa die Krebsart oder einen Laborwert), und die zu prüfenden Regeln. Das Datenschutz-Protokoll zeigt jedes Mal die genaue Zusammenfassung.',
        p3: 'Sie können das jederzeit ausschalten. Wir haben die Firebase-AI-Überwachungsprotokolle für diese Aufrufe abgeschaltet. Google bearbeitet jede Anfrage nach den Bedingungen der Gemini API.',
      },
      brief: {
        title: 'Einen Kurzbericht mit Ihrem Behandlungsteam teilen',
        p1: 'Wenn Sie einen Kurzbericht teilen, wird er zuerst auf Ihrem Gerät gesperrt. Unser Server speichert nur die gesperrte Kopie. Der Schlüssel steht im Teil des Links nach dem Zeichen #, den Browser nie an einen Server senden.',
        p2: 'Wer den vollständigen Link hat, kann den Kurzbericht öffnen. Teilen Sie ihn daher nur mit Ihrem Behandlungsteam. Ein Link funktioniert bis zu 7 Tage. Danach funktioniert er nicht mehr, und die gespeicherte Kopie wird gelöscht.',
        p3: 'Die Antworten Ihres Behandlungsteams werden mit demselben Schlüssel gesperrt. Sie entscheiden, welche Antworten Sie behalten.',
      },
      hearth: {
        title: 'Familienkreis (Hearth)',
        p1: 'Wenn Sie einen Familienkreis gründen, teilen seine Geräte Angaben, Ergebnisse und Warnungen miteinander. Alles wird auf einem Gerät gesperrt, bevor es gesendet wird, mit Schlüsseln, die nur Mitglieder des Kreises haben. Unser Server hält gesperrte Postfächer, die er nicht lesen kann, und er weiß nicht, wer im Kreis ist.',
        p2: 'Jeder Eintrag in einem Postfach hat ein Enddatum von höchstens 30 Tagen. Wenn zwei Mitglieder gleichzeitig online sind, können Daten direkt zwischen ihren Geräten fließen. Zum Verbinden fragen die Geräte den öffentlichen STUN-Server von Google, der ihre Internetadressen sieht.',
        p3: 'Wenn ein Familiengerät Ihre Studienfragen beantwortet, nutzt es seine eigene KI auf dem Gerät, nie die Cloud.',
      },
      push: {
        title: 'Benachrichtigungen',
        p1: 'Wenn Sie Warnungen für den Kreis einschalten, wird das Push-Token Ihres Geräts (von Firebase Cloud Messaging) unter einem zufälligen Platz für den Kreis gespeichert, ohne Namen und ohne Konto. Das Token wird nach 30 Tagen nicht mehr verwendet, außer die App erneuert es.',
        p2: 'Ein Hinweis sagt nur „Inclusion hat Neuigkeiten“. Er sagt nie, was passiert ist oder um wen es geht. Die Android- und iPhone-Apps können außerdem eine leere Nachricht bekommen, wenn eine neue Studienliste bereitsteht.',
      },
      pressure: {
        title: 'Karte der ausschließenden Kriterien: nur wenn Sie mitmachen',
        p1: 'Wenn Sie helfen möchten, wählt Ihr Gerät einmal pro Woche eine Art von Studienregel, die Sie ausgeschlossen hat. Es fügt vor dem Senden auf Ihrem Gerät zufälliges Rauschen hinzu (eine Methode namens Randomized Response), sodass keine einzelne Antwort etwas Sicheres über Sie aussagt.',
        p2: 'Der Server speichert nur Summen. Sie können jederzeit aufhören.',
      },
      counts: {
        title: 'Nutzungszahlen: nur wenn Sie sie einschalten',
        p1: 'Sie können Zahlen senden, die uns helfen, die App zu verbessern: wo die KI lief (auf dem Gerät, in der Cloud oder nur mit Regeln), wie lange es ungefähr gedauert hat und ob auf eine Ausweichlösung zurückgegriffen werden musste. Sie können auch zu öffentlichen Zahlen beitragen, etwa zur Zahl der durchgeführten Prüfungen.',
        p2: 'Die Zahlen werden zu Tagessummen addiert. Darin sind keine Gesundheitsdaten, keine Studien-IDs und keine genauen Uhrzeiten. Nutzung in der Demo zählt nie. Gegen Missbrauch zählt der Server, wie oft jedes Konto an diesem Tag Zahlen sendet, und löscht diesen Zähler nach zwei Tagen.',
      },
      demo: {
        title: 'Die Demo',
        p1: '„Demo ausprobieren“ meldet Sie als neue anonyme Person an, ohne Konto. Die Demo zeigt nur synthetische (erfundene) Patientinnen und Patienten. Bitte geben Sie in der Demo keine echten Gesundheitsdaten ein.',
        p2: 'Wenn Sie die Demo beenden, wird diese anonyme Person gelöscht. Übrig gebliebene Demo-Personen werden nach 30 Tagen gelöscht.',
      },
      processors: {
        title: 'Wer uns beim Betrieb von Inclusion hilft',
        p1: 'Wir nutzen Dienste von Google: Firebase (Authentication, Cloud Firestore, Cloud Functions, Hosting, Remote Config, App Check, Cloud Messaging und AI Logic), Google Cloud, reCAPTCHA Enterprise und die Gemini Developer API. Google verarbeitet Daten für uns nach seinen eigenen Bedingungen. Unsere Server stehen in den USA.',
        p2: 'Auf Handys liefern Apple und Google außerdem die App, ihre Updates und Push-Hinweise aus.',
      },
      sale: {
        title: 'Wir verkaufen Ihre Daten nicht',
        p1: 'Wir verkaufen oder vermieten Ihre Daten nie, und wir nutzen sie nicht für Werbung. Wir geben Daten nur an die oben genannten Dienste weiter, oder wenn das Gesetz es verlangt.',
      },
      keep: {
        title: 'Wie lange wir Daten aufbewahren',
        li1: 'Daten auf Ihrem Gerät: bis Sie sie löschen, oder bis das automatische Löschen greift, falls Sie es eingestellt haben.',
        li2: 'Geteilte Kurzberichte: bis zu 7 Tage.',
        li3: 'Einträge im Familienkreis und Push-Tokens: jeweils bis zu 30 Tage.',
        li4: 'Demo-Personen: gelöscht, wenn die Demo endet, oder nach 30 Tagen.',
        li5: 'Ihr Konto: bis Sie uns bitten, es zu löschen.',
        li6: 'Problemmeldungen: so lange, wie wir sie brauchen, um den Studieneintrag zu korrigieren.',
      },
      erase: {
        title: 'So löschen Sie alles',
        li1: 'Auf Ihrem Gerät: Öffnen Sie Datenschutz und tippen Sie auf Alles löschen (Panic Wipe). Zuerst wird der Schlüssel gelöscht, sodass nichts Lesbares übrig bleibt. Sie können auch einstellen, dass nach einigen Tagen ohne Nutzung automatisch gelöscht wird.',
        li2: 'Die Demo: Melden Sie sich ab oder starten Sie eine neue Demo. Beides löscht die Demo-Person.',
        li3: 'Ihr Konto: Schreiben Sie uns an die Kontaktadresse auf dieser Seite und bitten Sie um Löschung. Wir löschen es innerhalb von 30 Tagen. Ihre Gesundheitsdaten waren nie auf unseren Servern, daher gibt es sonst nichts zu entfernen.',
      },
      rights: {
        title: 'Ihre Rechte',
        p1: 'Je nachdem, wo Sie wohnen (zum Beispiel nach der DSGVO in Europa oder dem CCPA in Kalifornien), haben Sie vielleicht das Recht, Ihre Daten einzusehen, zu berichtigen, zu löschen oder mitzunehmen, und der Art ihrer Nutzung zu widersprechen.',
        p2: 'Die meisten Ihrer Daten liegen nur auf Ihrem Gerät, wo Sie sie selbst kontrollieren. Für alles andere kontaktieren Sie uns. Sie können sich auch bei Ihrer örtlichen Datenschutzbehörde beschweren.',
      },
      children: {
        title: 'Kinder',
        p1: 'Inclusion ist für Erwachsene ab 18 Jahren und für Betreuungspersonen, die einer Patientin oder einem Patienten helfen. Die App ist nicht dafür gedacht, dass Kinder sie allein nutzen.',
      },
      changes: {
        title: 'Änderungen dieser Erklärung',
        p1: 'Wenn wir diese Erklärung ändern, aktualisieren wir das Datum oben. Ist eine Änderung wichtig, informieren wir Sie außerdem in der App.',
      },
      contact: {
        title: 'Kontakt',
        p1: 'Fragen zu Ihrem Datenschutz, oder möchten Sie Ihr Konto löschen lassen? Schreiben Sie an die Kontakt-E-Mail unten.',
      },
    },
    terms: {
      eyebrow: 'Nutzungsbedingungen',
      title: 'Die Regeln für die Nutzung von Inclusion',
      lede: 'Was Inclusion ist, was es nicht ist und worum wir Sie bitten. Bitte lesen Sie die Regeln, bevor Sie die App nutzen.',
      accept: {
        title: 'Zustimmung zu diesen Bedingungen',
        p1: 'Diese Bedingungen sind eine Vereinbarung zwischen Ihnen und dem Betreiber, der auf dieser Seite genannt ist. Wenn Sie Inclusion nutzen, auch die Demo, stimmen Sie ihnen zu. Wenn Sie nicht zustimmen, nutzen Sie die App bitte nicht.',
      },
      advice: {
        title: 'Kein medizinischer Rat',
        p1: 'Inclusion hilft Ihnen, sich auf ein Gespräch mit Ihrem Behandlungsteam über klinische Studien vorzubereiten. Die App gibt keinen medizinischen Rat, stellt keine Diagnose und bietet keine Behandlung.',
        p2: 'Sprechen Sie immer mit Ihrer Ärztin oder Ihrem Arzt, bevor Sie eine Gesundheitsentscheidung treffen. Rufen Sie im Notfall Ihre örtliche Notrufnummer an.',
      },
      device: {
        title: 'Kein Medizinprodukt',
        p1: 'Inclusion ist kein Medizinprodukt. Keine Gesundheitsbehörde (etwa die FDA) hat es freigegeben oder zugelassen. Nutzen Sie es nicht, um eine Krankheit zu erkennen, zu behandeln oder zu überwachen.',
      },
      results: {
        title: 'Was ein Ergebnis bedeutet',
        p1: '„Mögliche Übereinstimmung“ heißt, dass keine der Studienregeln, die wir prüfen konnten, Sie ausgeschlossen hat. Das ist kein Versprechen: Nur das Studienteam kann bestätigen, ob Sie an einer Studie teilnehmen können.',
        p2: 'Studienangaben stammen von ClinicalTrials.gov und können veraltet oder falsch sein. KI kann Fehler machen. Prüfen Sie den Originaltext der Studie daher immer mit dem Studienteam.',
      },
      who: {
        title: 'Wer Inclusion nutzen darf',
        p1: 'Sie müssen mindestens 18 Jahre alt sein. Sie dürfen Inclusion für sich selbst nutzen, oder als Betreuungsperson für eine Patientin oder einen Patienten, die oder der zustimmt oder für die oder den Sie handeln dürfen.',
      },
      status: {
        title: 'Ein Forschungs- und Demoprojekt',
        p1: 'Inclusion ist ein Forschungs- und Demoprojekt. Funktionen können sich jederzeit ändern, nicht mehr funktionieren oder entfernt werden.',
        p2: 'Die Demo nutzt nur synthetische (erfundene) Patientinnen und Patienten. Geben Sie in der Demo keine Gesundheitsdaten einer echten Person ein.',
      },
      care: {
        title: 'Ihr Konto und Ihr Gerät',
        p1: 'Schützen Sie Ihre Anmeldedaten und Ihr Gerät. Ihre Gesundheitsdaten werden nur auf Ihrem Gerät gespeichert. Wenn Sie es verlieren oder löschen, können wir die Daten nicht wiederherstellen.',
      },
      fair: {
        title: 'Faire Nutzung',
        li1: 'Versuchen Sie nicht, die App zu beschädigen, zu überlasten oder ihre Sicherheit zu umgehen.',
        li2: 'Nutzen Sie Inclusion nicht, um jemandem zu schaden oder Daten anderer Menschen zu sammeln.',
        li3: 'Teilen Sie den Link zu einem Kurzbericht nur mit Menschen, denen Sie vertrauen: Wer den Link hat, kann ihn öffnen, bis er abläuft.',
        li4: 'Schreiben Sie keine persönlichen Angaben in eine Problemmeldung.',
      },
      code: {
        title: 'Open-Source-Code',
        p1: 'Der Quellcode von Inclusion ist offen unter der Apache License 2.0. Diese Lizenz gilt für den Code. Diese Bedingungen gelten für Ihre Nutzung des Dienstes, den wir betreiben. Andere Namen und Logos gehören ihren Inhabern.',
      },
      warranty: {
        title: 'Keine Gewährleistung',
        p1: 'Inclusion wird „wie besehen“ und „wie verfügbar“ bereitgestellt, ohne jede Gewährleistung, soweit das Gesetz es erlaubt. Wir versprechen nicht, dass es richtig, vollständig, immer verfügbar oder fehlerfrei ist.',
      },
      liability: {
        title: 'Grenzen unserer Haftung',
        p1: 'Soweit das Gesetz es erlaubt, haftet der Betreiber nicht für Verluste oder Schäden durch die Nutzung von Inclusion oder dadurch, dass es nicht genutzt werden kann, auch nicht für Entscheidungen, die wegen seiner Ergebnisse getroffen wurden. Manche Länder erlauben diese Grenzen nicht, daher gelten sie für Sie vielleicht nicht.',
      },
      changes: {
        title: 'Änderungen und Ende',
        p1: 'Wir können diese Bedingungen ändern. Wir aktualisieren dann das Datum oben und informieren Sie in der App, wenn eine Änderung wichtig ist. Sie können jederzeit aufhören, Inclusion zu nutzen. Um vorher Ihre Daten zu entfernen, nutzen Sie Alles löschen.',
      },
      law: {
        title: 'Anwendbares Recht',
        p1: 'Für diese Bedingungen gilt das unten genannte Recht.',
      },
      contact: {
        title: 'Kontakt',
        p1: 'Fragen zu diesen Bedingungen? Schreiben Sie an die Kontakt-E-Mail unten.',
      },
    },
  },
} satisfies Translation;
