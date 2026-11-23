// French copy for scanning and showing the Hearth pairing QR code on the phone apps.
import type { Translation } from '../translate';

export const frHearthScan = {
  hearthScan: {
    scan: 'Scanner le code',
    hint: 'Pointez l’appareil photo vers le code sur l’autre appareil. L’image reste sur ce téléphone.',
    cameraDenied:
      'Inclusion ne peut pas utiliser l’appareil photo. Tapez plutôt les 16 caractères.',
    close: 'Fermer l’appareil photo',
    qrLabel: 'Code d’association en QR code',
    read: 'Code lu. Vérifiez le nom de l’appareil, puis rejoignez.',
  },
} satisfies Translation;
