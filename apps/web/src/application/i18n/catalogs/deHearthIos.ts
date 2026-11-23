// German copy for Hearth on iOS (translation of enHearthIos.ts). Never "berechtigt" (I7).
import type { NativeTranslation } from './native';

export const deHearthIos: NativeTranslation = {
  hearthIos: {
    scan: 'Code scannen',
    scanTitle: 'Kopplungscode scannen',
    scanHint: 'Halten Sie die Kamera auf den Code auf dem anderen Gerät.',
    scanUnavailable:
      'Dieses Gerät kann hier keine Codes scannen. Tippen Sie stattdessen die 16 Zeichen ein.',
    scanCancel: 'Abbrechen',
    qrLabel: 'Kopplungscode als QR-Code',
    changeRole: 'Ändern, was die Person sieht',
    roleConfirm: '{name} auf „{role}“ ändern? Der Kreis bekommt sofort neue Schlüssel.',
    roleChanged: '{name} ist jetzt: {role}. Der Kreis hat neue Schlüssel.',
    hostCannot: 'Dieses Gerät kann seine KI nicht verleihen: {reason}',
    hostReason: {
      notEligible: 'Apple Intelligence läuft auf diesem Gerät nicht.',
      notEnabled: 'Apple Intelligence ist in den Einstellungen ausgeschaltet.',
      downloading: 'sein Modell auf dem Gerät wird noch geladen.',
      unavailable: 'seine KI auf dem Gerät ist nicht bereit.',
      notSupported:
        'auf dem iPhone antwortet die KI auf dem Gerät vorerst nur für dieses Gerät. Dieses Telefon kann trotzdem die KI eines Familiengeräts nutzen.',
    },
    reviewChanges: 'Vorgeschlagene Änderungen ansehen ({count})',
    privacyLink: 'Familienkreis öffnen',
    rungThisDevice: 'Die KI auf diesem iPhone. Nichts verlässt es.',
    relayNote:
      'Antworten eines Familiengeräts durchlaufen dieselben Prüfungen wie Antworten auf diesem Telefon.',
  },
};
