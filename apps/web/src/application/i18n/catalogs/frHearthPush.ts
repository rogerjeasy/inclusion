// French copy for Hearth push (translation of enHearthPush.ts).
import type { Translation } from '../translate';

export const frHearthPush = {
  hearthPush: {
    title: 'Inclusion',
    body: 'Inclusion a du nouveau.',
    cardTitle: 'Alertes quand l’app est fermée',
    lede: 'Recevez un avis discret sur cet appareil quand un membre du cercle lance une alerte. L’avis ne dit jamais ce qui s’est passé ni de qui il s’agit. Ouvrez Inclusion pour le lire.',
    statusOn: 'Activées sur cet appareil.',
    statusOff: 'Désactivées sur cet appareil.',
    turnOn: 'Activer les alertes',
    turnOff: 'Désactiver les alertes',
    turnedOn: 'Les alertes sont activées sur cet appareil.',
    turnedOff: 'Les alertes sont désactivées sur cet appareil.',
    blocked:
      'Les notifications sont bloquées pour Inclusion sur cet appareil. Autorisez-les dans les réglages du navigateur ou du système, puis réessayez.',
    unavailable:
      'Cet appareil ou ce navigateur ne peut pas recevoir d’alertes quand Inclusion est fermée. Les nouvelles alertes s’affichent quand vous ouvrez l’app.',
    demo: 'L’ordinateur familial simulé vit dans ce navigateur : il n’a pas besoin d’alertes. Pour les essayer, associez une deuxième démo dans un autre onglet ou sur un autre appareil.',
    failed: 'Impossible d’activer les alertes. Vérifiez votre connexion et réessayez.',
    privacy:
      'Comment cela reste privé : le serveur ne garde qu’un emplacement d’appareil aléatoire et un jeton de distribution pour ce cercle, jamais votre nom ni votre compte. Chaque avis ne contient rien.',
    channel: 'Alertes du cercle familial',
    channelBody:
      'Un avis discret quand un membre de votre cercle familial lance une alerte. Il ne dit jamais ce qui s’est passé.',
  },
} satisfies Translation;
