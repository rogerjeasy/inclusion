// German: a complete translation of en.ts (with deFacts.ts and dePatient.ts). Keep every
// {placeholder}; a key left out falls back to English.
import type { Translation } from '../translate';
import { deFacts } from './deFacts';
import { dePatient } from './dePatient';
import { deTools } from './deTools';
import { deGlossary } from './deGlossary';
import { deSite } from './deSite';
import { deFeatures } from './deFeatures';
import { deCrossroads } from './deCrossroads';
import { deVisitLoop } from './deVisitLoop';
import { deInbox } from './deInbox';
import { dePulse } from './dePulse';
import { deHearth } from './deHearth';
import { deHearthDirect } from './deHearthDirect';
import { deHearthScan } from './deHearthScan';
import { deHearthPush } from './deHearthPush';
import { deLegal } from './deLegal';

export const de: Translation = {
  ...deFacts,
  ...dePatient,
  ...deTools,
  ...deGlossary,
  ...deSite,
  ...deFeatures,
  ...deCrossroads,
  ...deVisitLoop,
  ...deInbox,
  ...dePulse,
  ...deHearth,
  ...deHearthDirect,
  ...deHearthScan,
  ...deHearthPush,
  ...deLegal,
  app: {
    name: 'Inclusion',
    loading: 'Wird geladen…',
    skip: 'Zum Hauptinhalt springen',
    tagline: 'Private Suche nach klinischen Studien, auf Ihrem Gerät.',
  },
  preferences: {
    label: 'Einstellungen',
    language: 'Sprache',
    deviceLanguage: 'Gerätesprache ({language})',
    appearance: 'Darstellung',
    themeSystem: 'Wie das Gerät',
    themeLight: 'Hell',
    themeDark: 'Dunkel',
    languageMenu: 'Sprache: {language}',
    themeMenu: 'Darstellung: {theme}',
  },
  update: {
    ready: 'Eine neue Version von Inclusion ist bereit.',
    now: 'Jetzt aktualisieren',
    later: 'Später',
    failed: 'Das Update wurde nicht installiert. Laden Sie die Seite neu.',
  },
  nav: {
    label: 'Hauptmenü',
    howItWorks: 'So funktioniert es',
    trials: 'Studien',
    features: 'Funktionen',
    privacy: 'Datenschutz',
    faq: 'FAQ',
    startDemo: 'Demo starten',
    openMenu: 'Menü öffnen',
    closeMenu: 'Menü schließen',
    menuTitle: 'Menü',
  },
  footer: {
    product: 'Produkt',
    account: 'Konto',
    license: 'Open Source unter der Apache-2.0-Lizenz',
    disclaimer:
      'Inclusion gibt keinen medizinischen Rat. Nur ein Studienteam kann bestätigen, ob Sie an einer Studie teilnehmen können.',
    rights: '© {year} Inclusion',
  },
  landing: {
    eyebrow: 'Suche nach klinischen Studien',
    pill: 'Privat von Grund auf',
    pillNote: 'Die Prüfung läuft auf Ihrem Gerät',
    titleCloud: 'Die Cloud liest die Studien.',
    titleDevice: 'Ihr Telefon liest Sie.',
    lede: 'Finden Sie rekrutierende Krebsstudien, die zu Ihnen passen könnten, ohne Ihre Krankenakte aus der Hand zu geben.',
    heroNote: 'Ohne Anmeldung. Ihre Unterlagen werden nie hochgeladen.',
    trustNoSignUp: 'Ohne Anmeldung',
    trustNothingUploaded: 'Nichts wird hochgeladen',
    trustLanguages: '5 Sprachen',
    deviceTitle: 'Ihre Unterlagen bleiben auf diesem Gerät',
    deviceBody:
      'Inclusion vergleicht Ihre Unterlagen auf Ihrem Telefon oder Computer mit rekrutierenden Studien. Nichts wird hochgeladen.',
    noAccountTitle: 'Kein Konto nötig',
    noAccountBody:
      'Probieren Sie es sofort aus. Ein Konto brauchen Sie nur, wenn Sie eines möchten.',
    demoTitle: 'Eine sichere Demo',
    demoBody: 'Die Demo nutzt eine erfundene Person. Jede Demo gehört nur Ihnen und beginnt neu.',
    preview: {
      label: 'Vorschau einer Prüfung auf einem Telefon, mit einer erfundenen Person',
      title: 'Prüfung auf diesem Gerät',
      checking: 'Abgleich mit',
      met: 'Erfüllt',
      unknown: 'Unbekannt',
      resultNote: 'Nur das Studienteam kann das bestätigen',
      floatChecklist: 'Studien-Checkliste erhalten',
      floatChecklistNote: 'Keine persönlichen Daten gesendet',
      floatPrivate: 'Gesendete Gesundheitsdaten',
      floatPrivateValue: '0 Byte',
      floatOffline: 'Funktioniert im Flugmodus',
    },
    stats: {
      label: 'Inclusion in Zahlen',
      healthData: 'Byte Ihrer Gesundheitsdaten auf unseren Servern',
      trials: 'rekrutierende Krebsstudien, auf Ihrem Gerät geprüft',
      languages: 'Sprachen, gewählt von Ihrem Gerät',
      platforms: 'Plattformen: Web, Android und iOS',
    },
    stepsEyebrow: 'So funktioniert es',
    stepsTitle: 'Zwei Hälften, eine private Übereinstimmung',
    stepsLede: 'Die Arbeit ist zweigeteilt. Ihre Unterlagen bleiben auf Ihrer Seite.',
    step1Title: 'Studien werden zu Checklisten',
    step1Body:
      'Rekrutierende Krebsstudien werden zu klaren Checklisten. Dabei werden keine Patientendaten verwendet.',
    step2Title: 'Ihr Gerät prüft, privat',
    step2Body:
      'Ihr Telefon oder Computer vergleicht Ihre eigenen Unterlagen mit diesen Checklisten. Sie verlassen es nie.',
    step3Title: 'Sie entscheiden, was Sie teilen',
    step3Body:
      'Bringen Sie einen kurzen Bericht zu Ihrem Behandlungsteam. Nur das Studienteam kann eine Übereinstimmung bestätigen.',
    trials: {
      eyebrow: 'Echte Studien',
      title: 'So sieht ein Ergebnis aus',
      lede: 'Echte rekrutierende Studien von ClinicalTrials.gov, von Inclusion selbst für eine erfundene Person geprüft. Nie ein Ja: nur, was passt, und was noch unbekannt ist.',
      filterLabel: 'Nach Krebsart filtern',
      all: 'Alle',
      lung: 'Lunge',
      breast: 'Brust',
      statusPossible: 'Mögliche Übereinstimmung',
      statusLater: 'Möglich ab {date}',
      loading: 'Studien werden geladen…',
      error:
        'Die Studien können gerade nicht angezeigt werden. Bitte versuchen Sie es später erneut.',
      checkedFor:
        'Für {name}, eine erfundene Person, mit {count} rekrutierenden Studien geprüft, am {date}.',
      registry: '{id} auf ClinicalTrials.gov (öffnet in einem neuen Tab)',
    },
    features: {
      eyebrow: 'Funktionen',
      title: 'Für den Menschen gebaut, nicht für den Papierkram',
      lede: 'Einige davon entstehen noch für die erste Version.',
      evidenceTitle: 'Nachweis-Spur',
      evidenceBody:
        'Jede Prüfung zeigt auf den Satz in Ihren eigenen Unterlagen, aus dem sie stammt.',
      factTitle: 'Eine Angabe entfernt',
      factBody: 'Sehen Sie, welche fehlende Angabe die meisten Studien klären würde.',
      factCountOne: 'klärt {count} Studie',
      factCountOther: 'klärt {count} Studien',
      calendarOpens: 'Öffnet sich für Sie',
      briefDoctor: 'Ihre Onkologin, Ihr Onkologe',
      briefDevice: 'Ihr Telefon',
      watchNote: 'Eine Tür hat sich geöffnet',
      calendarTitle: 'Kalender der nächsten Termine',
      calendarBody: 'Manche Studien verlangen eine Wartezeit. Inclusion nennt Ihnen das Datum.',
      briefTitle: 'Kurzbericht hin und zurück',
      briefBody: 'Ihr Onkologie-Team beantwortet das Unbekannte. Ihr Telefon prüft erneut.',
      watchTitle: 'Änderungs-Hinweis',
      watchBody:
        'Wenn eine Studie ihre Regeln ändert, erfahren Sie, dass sich eine Tür geöffnet hat.',
    },
    privacy: {
      eyebrow: 'Datenschutz von Grund auf',
      title: 'Ihre Gesundheitsdaten erreichen nie unsere Server.',
      body: 'Ihre Unterlagen werden auf diesem Gerät gelesen. Alles, was in Ihrem Konto gespeichert wird, wird zuerst hier verschlüsselt, sodass wir es nicht lesen können.',
      ledgerTitle: 'Datenschutz-Protokoll',
      ledgerDevice: 'Dieses Gerät',
      ledgerSent: 'Gesendet',
      ledgerReceived: 'Empfangen',
      bundle: 'Studien-Checklisten heruntergeladen',
      screening: 'Prüfung lief auf diesem Gerät',
      brief: 'Kurzbericht auf diesem Gerät gespeichert',
      airplane: 'Probieren Sie es im Flugmodus: Die Prüfung funktioniert weiter.',
    },
    audience: {
      eyebrow: 'Für wen',
      title: 'Ein Bildschirm, vier Menschen',
      patientTitle: 'Patientinnen und Patienten',
      patientBody:
        'Sehen Sie in einfachen Worten, welche Studien passen könnten, ohne Ihre Unterlagen herzugeben.',
      caregiverTitle: 'Angehörige',
      caregiverBody:
        'Helfen Sie einem geliebten Menschen, Möglichkeiten zu finden und Fragen festzuhalten.',
      clinicianTitle: 'Onkologinnen und Onkologen',
      clinicianBody:
        'Erhalten Sie einen kurzen Bericht mit den offenen Fragen und antworten Sie in Minuten.',
      studyTitle: 'Studienteams',
      studyBody: 'Treffen Sie Menschen, die vorbereitet kommen, mit bereits geprüften Angaben.',
    },
    faq: {
      eyebrow: 'Fragen',
      title: 'Gute Fragen, einfache Antworten',
      q1: 'Werden meine Krankenunterlagen hochgeladen?',
      a1: 'Nein. Ihre Unterlagen werden auf Ihrem Telefon oder Computer gelesen. Nur öffentliche Studieninformationen kommen aus der Cloud.',
      q2: 'Kann Inclusion mir sagen, dass ich an einer Studie teilnehmen kann?',
      a2: 'Nein. Es zeigt mögliche Übereinstimmungen und was noch unbekannt ist. Nur das Studienteam kann bestätigen, ob Sie teilnehmen können.',
      q3: 'Brauche ich ein Konto?',
      a3: 'Nein. Sie können die Demo sofort ausprobieren. Ein Konto dient nur dazu, Ihre Arbeit auf mehreren Geräten zu speichern, und wird zuerst auf Ihrem Gerät verschlüsselt.',
      q4: 'Was zeigt die Demo?',
      a4: 'Eine erfundene Person, keinen echten Menschen. Jede Demo gehört nur Ihnen und beginnt jedes Mal neu.',
      q5: 'Welche Sprachen und Geräte werden unterstützt?',
      a5: 'Englisch, Französisch, Spanisch, Deutsch und Italienisch, im Web, auf Android und iOS.',
      q6: 'Funktioniert es ohne Internet?',
      a6: 'Sobald die Studien-Checklisten heruntergeladen sind, läuft die Prüfung auf Ihrem Gerät, sogar im Flugmodus.',
    },
    pointsLabel: 'Warum Inclusion',
    ctaEyebrow: 'Wann immer Sie bereit sind',
    ctaTitle: 'Treten Sie durch die Tür',
    ctaBody:
      'Sehen Sie es mit einer erfundenen Person. Die Demo öffnet sich in Sekunden und braucht kein Konto.',
    ctaButton: 'Demo öffnen',
  },
  demo: {
    start: 'Demo ausprobieren',
    starting: 'Demo wird gestartet…',
    restart: 'Demo neu starten',
    end: 'Demo beenden',
    badge: 'Demo',
    banner:
      'Sie sehen eine erfundene Person. Diese Demo gehört nur Ihnen und wird in keinem Konto gespeichert.',
    railLabel: 'Schritte der Demo',
    step1: 'Fiktive Person wählen',
    step2: 'Angaben bestätigen',
    step3: 'Studien prüfen',
    next1: 'Person wählen',
    next2: 'Angaben ansehen',
    next2Here: 'Alle bestätigen und Studien prüfen',
    next3: 'Studien prüfen',
    done: 'Sehen, was dieses Gerät verlassen hat',
    stepDone: 'erledigt',
  },
  auth: {
    signInTitle: 'Anmelden',
    createTitle: 'Konto erstellen',
    signInSubmit: 'Anmelden',
    createSubmit: 'Konto erstellen',
    newHere: 'Neu bei Inclusion?',
    createLink: 'Konto erstellen',
    haveAccount: 'Sie haben schon ein Konto?',
    signInLink: 'Anmelden',
    signOut: 'Abmelden',
    google: 'Weiter mit Google',
    apple: 'Weiter mit Apple',
    phone: 'Weiter mit Telefonnummer',
    orEmail: 'oder per E-Mail',
    email: 'E-Mail',
    password: 'Passwort',
    emailLink: 'Anmeldelink per E-Mail senden',
    forgotPassword: 'Passwort vergessen?',
    resetSent:
      'Falls es ein Konto mit dieser E-Mail gibt, haben wir einen Link zum Zurücksetzen des Passworts gesendet.',
    linkSent:
      'Wir haben einen Anmeldelink an {email} gesendet. Öffnen Sie ihn auf diesem Gerät, um fortzufahren.',
  },
  phone: {
    title: 'Mit Ihrem Telefon anmelden',
    number: 'Telefonnummer',
    placeholder: '+41 79 123 45 67',
    hint: 'Wir senden Ihnen einen Code per SMS. Es können SMS-Gebühren anfallen. Wir nutzen Ihre Nummer nur für die Anmeldung.',
    send: 'Code senden',
    codeSent: 'Wir haben einen 6-stelligen Code an {phone} gesendet.',
    code: 'Code',
    confirm: 'Anmelden',
    changeNumber: 'Andere Nummer verwenden',
    otherMethods: 'Andere Anmeldearten',
  },
  emailLink: {
    title: 'Anmeldung abschließen',
    invalid: 'Das ist kein gültiger Anmeldelink. Fordern Sie einen neuen an.',
    signingIn: 'Sie werden angemeldet…',
    otherDevice:
      'Sie haben den Link auf einem anderen Gerät geöffnet. Geben Sie die E-Mail-Adresse ein, an die der Link ging. Fahren Sie nur fort, wenn Sie den Link selbst angefordert haben.',
    activeAccount:
      'Sie sind bereits angemeldet. Wenn Sie fortfahren, werden Sie abgemeldet und mit diesem Link angemeldet.',
    activeDemo:
      'Sie sind in einer Demo. Wenn Sie fortfahren, endet die Demo und Sie werden mit diesem Link angemeldet.',
    continue: 'Weiter',
    stay: 'Angemeldet bleiben',
    submit: 'Anmelden',
    back: 'Zurück zur Anmeldung',
  },
  dashboard: {
    eyebrow: 'Übersicht',
    welcome: 'Willkommen',
    welcomeName: 'Willkommen, {name}',
    lede: 'Hier erscheinen Ihre möglichen Studien-Übereinstimmungen.',
    emptyTitle: 'Noch keine Übereinstimmungen',
    emptyBody:
      'Sobald die Prüfung läuft, erscheint hier jede mögliche Übereinstimmung mit ihren Gründen. Nur das Studienteam kann eine Übereinstimmung bestätigen.',
    privacyTitle: 'Privat auf diesem Gerät',
    privacyRecords: 'Ihre Unterlagen bleiben auf diesem Gerät.',
    privacyChecks: 'Studien werden hier geprüft, nicht in der Cloud.',
    privacyShare: 'Nichts wird geteilt, außer Sie entscheiden es.',
    stepsTitle: 'Wie es weitergeht',
  },
  trials: {
    title: 'Studienliste',
    loading: 'Die neueste Studienliste wird geholt…',
    readyOne: '{count} Studie kann auf diesem Gerät geprüft werden.',
    readyOther: '{count} Studien können auf diesem Gerät geprüft werden.',
    version:
      'Liste {version}, aktualisiert am {date}. Alle erhalten dieselbe Liste, der Download verrät also nichts über Sie.',
    stale:
      'Diese Studienliste ist älter als 3 Wochen. Verbinden Sie sich mit dem Internet, um die neueste zu erhalten.',
    offline:
      'Wir konnten die Studienliste nicht laden. Prüfen Sie Ihre Verbindung. Inclusion versucht es beim nächsten Öffnen erneut.',
    notPublished:
      'Die Studienliste ist noch nicht veröffentlicht. Inclusion prüft es beim nächsten Öffnen erneut.',
    invalid:
      'Die Studienliste hat ihre Sicherheitsprüfung nicht bestanden und wurde nicht verwendet. Inclusion versucht es später erneut.',
    schema:
      'Eine neuere Studienliste braucht eine neuere Version von Inclusion. Aktualisieren Sie die App.',
  },
  validation: {
    email: 'Geben Sie eine gültige E-Mail-Adresse ein, z. B. name@beispiel.de.',
    passwordRequired: 'Geben Sie Ihr Passwort ein.',
    passwordLength: 'Verwenden Sie ein Passwort mit mindestens {min} Zeichen.',
    phone: 'Geben Sie Ihre Nummer mit Landesvorwahl ein, z. B. +41 79 123 45 67.',
    code: 'Geben Sie den 6-stelligen Code aus der SMS ein.',
  },
  errors: {
    'invalid-credentials':
      'E-Mail und Passwort passen nicht zusammen. Prüfen Sie beides und versuchen Sie es noch einmal.',
    'invalid-email': 'Geben Sie eine gültige E-Mail-Adresse ein, z. B. name@beispiel.de.',
    'weak-password': 'Verwenden Sie ein Passwort mit mindestens 8 Zeichen.',
    'email-in-use': 'Mit dieser E-Mail gibt es schon ein Konto. Melden Sie sich stattdessen an.',
    'account-exists-with-other-provider':
      'Diese E-Mail ist bereits mit einer anderen Anmeldeart verknüpft. Melden Sie sich damit an.',
    'popup-closed':
      'Das Anmeldefenster wurde geschlossen, bevor Sie fertig waren. Versuchen Sie es noch einmal.',
    'provider-unavailable': 'Diese Anmeldeart ist noch nicht verfügbar. Wählen Sie eine andere.',
    'invalid-phone':
      'An diese Nummer können wir keinen Code senden. Prüfen Sie sie samt Landesvorwahl oder wählen Sie eine andere Anmeldeart.',
    'invalid-code':
      'Dieser Code stimmt nicht. Prüfen Sie die SMS und versuchen Sie es noch einmal.',
    'code-expired': 'Dieser Code ist abgelaufen. Fordern Sie einen neuen an.',
    'invalid-link':
      'Dieser Anmeldelink ist abgelaufen oder wurde schon benutzt. Fordern Sie einen neuen an.',
    'captcha-failed':
      'Wir konnten nicht bestätigen, dass Sie kein Roboter sind. Laden Sie die Seite neu und versuchen Sie es noch einmal.',
    'too-many-requests':
      'Zu viele Versuche. Warten Sie ein paar Minuten und versuchen Sie es dann erneut.',
    network:
      'Sie scheinen offline zu sein. Prüfen Sie Ihre Verbindung und versuchen Sie es noch einmal.',
    unknown: 'Bei der Anmeldung ist etwas schiefgegangen. Versuchen Sie es noch einmal.',
  },
};
