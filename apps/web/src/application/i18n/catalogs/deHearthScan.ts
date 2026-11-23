// German copy for scanning and showing the Hearth pairing QR code on the phone apps.
import type { Translation } from '../translate';

export const deHearthScan = {
  hearthScan: {
    scan: 'Code scannen',
    hint: 'Richten Sie die Kamera auf den Code am anderen Gerät. Das Kamerabild bleibt auf diesem Telefon.',
    cameraDenied:
      'Inclusion kann die Kamera nicht nutzen. Geben Sie stattdessen die 16 Zeichen ein.',
    close: 'Kamera schließen',
    qrLabel: 'Kopplungscode als QR-Code',
    read: 'Code gelesen. Prüfen Sie den Gerätenamen und treten Sie dann bei.',
  },
} satisfies Translation;
