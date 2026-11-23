// French copy for Hearth on iOS (translation of enHearthIos.ts). Never "éligible" (I7).
import type { NativeTranslation } from './native';

export const frHearthIos: NativeTranslation = {
  hearthIos: {
    scan: 'Scanner le code',
    scanTitle: 'Scanner le code d’association',
    scanHint: 'Dirigez l’appareil photo vers le code affiché sur l’autre appareil.',
    scanUnavailable:
      'Cet appareil ne peut pas scanner de code ici. Tapez plutôt les 16 caractères.',
    scanCancel: 'Annuler',
    qrLabel: 'Code d’association sous forme de code QR',
    changeRole: 'Changer ce que cette personne peut voir',
    roleConfirm: 'Passer {name} à « {role} » ? Le cercle reçoit aussitôt de nouvelles clés.',
    roleChanged: '{name} est maintenant : {role}. Le cercle a de nouvelles clés.',
    hostCannot: 'Cet appareil ne peut pas prêter son IA : {reason}',
    hostReason: {
      notEligible: 'il ne peut pas utiliser Apple Intelligence.',
      notEnabled: 'Apple Intelligence est désactivé dans Réglages.',
      downloading: 'son modèle sur l’appareil est encore en téléchargement.',
      unavailable: 'son IA sur l’appareil n’est pas prête.',
      notSupported:
        'sur iPhone, l’IA sur l’appareil ne répond pour l’instant que pour cet appareil. Ce téléphone peut quand même emprunter l’IA d’un appareil familial.',
    },
    reviewChanges: 'Voir les changements proposés ({count})',
    privacyLink: 'Ouvrir le cercle familial',
    rungThisDevice: 'L’IA de cet iPhone. Rien n’en sort.',
    relayNote:
      'Les réponses d’un appareil familial passent par les mêmes contrôles que celles faites sur ce téléphone.',
  },
};
