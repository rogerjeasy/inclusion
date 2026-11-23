// French copy for the iOS photo inputs (translation of enIosPhoto.ts).
import type { NativeTranslation } from './native';

export const frIosPhoto: NativeTranslation = {
  iosPhoto: {
    camera: 'Prendre une photo',
    library: 'Choisir une photo',
    sample: 'Essayer une photo synthétique',
    sampleHint:
      'Dans la démo, vous photographiez une page synthétique dessinée sur cet appareil à partir du dossier du patient fictif.',
    reading: 'Lecture de la photo sur cet appareil…',
    private:
      'La photo est lue sur cet appareil et n’est jamais enregistrée ni envoyée. Seul ce que vous gardez est enregistré.',
    pageAlt: 'La photo qui a été lue',
    wordsTitle: 'Mots lus sur la photo',
    snapTitle: 'Photo d’un compte rendu',
    snapBody:
      'Prenez ou choisissez la photo d’un compte rendu d’anatomopathologie ou d’analyses. Ses mots sont lus sur cet appareil, et chaque information doit les citer.',
    resultsTitle: 'Photo d’un compte rendu papier',
    resultsBody:
      'Prenez ou choisissez la photo d’un compte rendu d’analyses ou d’imagerie imprimé. Seuls les chiffres et les phrases imprimés dessus sont gardés.',
    visitTitle: 'Photo du résumé',
    visitBody:
      'Prenez ou choisissez la photo de votre résumé de consultation. Ses mots sont lus sur cet appareil, puis vous choisissez ce que vous gardez.',
    errors: {
      DEMO_ONLY: 'Dans la démo, seule la photo synthétique peut être lue.',
      DISABLED:
        'La lecture des photos est désactivée pour l’instant. Vous pouvez coller le texte à la place.',
      NO_READER:
        'Cet appareil ne peut pas lire le texte des photos. Vous pouvez coller le texte à la place.',
      IMAGE_UNREADABLE: 'Impossible d’ouvrir cette photo. Essayez une autre photo.',
      NO_TEXT:
        'Aucun texte trouvé sur cette photo. Reprenez-la avec une bonne lumière, à plat et nette.',
      NOTHING_FOUND:
        'Nous avons lu la page sans rien trouver à ajouter. Vous pouvez ajouter des informations à la main.',
      NO_SAMPLE: 'Ce patient fictif n’a pas de page synthétique à photographier.',
    },
  },
};
