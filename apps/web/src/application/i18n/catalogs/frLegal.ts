// French copy for the privacy policy and the terms of use (translation of enLegal.ts).
import type { Translation } from '../translate';

export const frLegal = {
  legal: {
    updated: 'Dernière mise à jour : {date}',
    draftTitle: 'Brouillon : certaines informations manquent',
    draftBody:
      'Le nom, l’adresse et l’e-mail de contact des personnes qui gèrent Inclusion ne sont pas encore indiqués. Le propriétaire de ce site doit les ajouter avant que cette page soit définitive.',
    notSet: 'Pas encore indiqué',
    operatorTitle: 'Qui gère Inclusion',
    operatorName: 'Exploitant',
    operatorAddress: 'Adresse',
    operatorEmail: 'E-mail de contact',
    operatorLaw: 'Droit applicable',
    contentsLabel: 'Sur cette page',
    linksLabel: 'Informations légales',
    privacyLink: 'Politique de confidentialité',
    termsLink: 'Conditions d’utilisation',
    agree:
      'En vous connectant ou en essayant la démo, vous acceptez les conditions d’utilisation et la politique de confidentialité.',
    privacy: {
      eyebrow: 'Politique de confidentialité',
      title: 'Vos données de santé restent sur votre appareil',
      lede: 'Ce qu’Inclusion garde sur votre appareil, ce qu’elle peut envoyer, qui nous aide à la faire fonctionner, et comment tout effacer.',
      summary: {
        title: 'En bref',
        li1: 'Vos dossiers, vos données et vos résultats sont lus et vérifiés sur votre appareil. Ils ne nous sont pas envoyés.',
        li2: 'Ce que vous enregistrez est verrouillé (chiffré) sur votre appareil, avec une clé qui n’en sort jamais.',
        li3: 'Quelques fonctions utilisent Internet. Chacune est listée ci-dessous, et le Journal de confidentialité de l’app liste chaque requête que fait l’app.',
        li4: 'Des informations de santé vont à un modèle d’IA dans le cloud seulement si vous l’activez, et seulement sous la forme d’un court résumé, sans nom ni autre identifiant.',
        li5: 'Nous ne vendons jamais vos données. Il n’y a ni publicité ni traceur publicitaire.',
        li6: 'Vous pouvez tout effacer sur votre appareil à tout moment avec Tout effacer (Panic Wipe).',
      },
      device: {
        title: 'Ce qui reste sur votre appareil',
        p1: 'Inclusion fait l’essentiel de son travail sur votre téléphone ou votre ordinateur : elle y lit vos dossiers, trouve les données et les compare à la liste des essais.',
        li1: 'Les dossiers que vous importez ou prenez en photo, les données que vous confirmez, vos notes et vos bilans, vos résultats et vos essais enregistrés.',
        li2: 'Tout cela est gardé dans un coffre chiffré sur votre appareil. Sur le web, la clé du verrou ne peut pas être copiée hors du navigateur.',
        li3: 'L’IA qui fonctionne sur votre appareil (Gemini Nano dans Chrome ou sur Android, ou le modèle intégré d’Apple sur iPhone) y lit vos dossiers. Ce texte ne quitte pas l’appareil.',
        li4: 'Votre langue, votre thème et vos autres réglages sont aussi stockés uniquement sur votre appareil.',
      },
      sent: {
        title: 'Ce qui quitte votre appareil, et quand',
        p1: 'L’app a besoin d’Internet pour quelques tâches. Aucune n’envoie vos dossiers.',
        li1: 'Liste des essais : l’app télécharge la même liste publique d’essais que tout le monde. Rien sur vous n’est envoyé pour l’obtenir.',
        li2: 'Connexion : si vous créez un compte, Firebase Authentication (de Google) garde votre adresse e-mail, votre numéro de téléphone, ou l’identifiant de votre compte Google ou Apple, pour que vous puissiez vous connecter.',
        li3: 'Contrôle de sécurité : pour bloquer les abus, l’app prouve qu’elle est la vraie app (reCAPTCHA Enterprise sur le web, Play Integrity sur Android, App Attest sur iPhone). Ces contrôles utilisent des signaux de l’appareil et du navigateur, jamais vos données de santé.',
        li4: 'Réglages de l’app : l’app télécharge des interrupteurs (activé ou désactivé) et des limites depuis Firebase Remote Config. Cela utilise un identifiant aléatoire pour l’installation de l’app.',
        li5: 'Explications des examens de laboratoire : quand vous demandez ce que veut dire un examen, seul le nom public de l’examen est envoyé au modèle d’IA cloud de Google, jamais votre résultat.',
        li6: 'Signaler un problème : si vous signalez une erreur dans la fiche d’un essai, nous recevons l’identifiant de l’essai, le type de problème et le commentaire que vous écrivez, s’il y en a un. Merci de ne pas mettre d’informations personnelles dans le commentaire.',
        li7: 'Portail patient : si vous connectez un portail patient, vos dossiers vont directement du portail à votre appareil. Ils ne passent pas par nos serveurs.',
        li8: 'Visites du site : comme pour tout site web, notre hébergeur (Google) voit votre adresse Internet et le type de votre navigateur quand les pages se chargent.',
      },
      cloud: {
        title: 'Secours par l’IA dans le cloud : seulement si vous l’activez',
        p1: 'Si votre appareil ne peut pas faire tourner l’IA lui-même, vous pouvez choisir « Appareil d’abord, secours cloud privé » dans Confidentialité. C’est seulement dans ce cas que l’app peut envoyer un court résumé au modèle Gemini de Google, via Firebase AI Logic et la Gemini Developer API.',
        p2: 'Le résumé ne contient ni nom, ni date de naissance, ni adresse, ni code postal, ni numéro de dossier, ni notes, ni citations, ni dates exactes. Il contient les données dont les règles de l’essai ont besoin (comme le type de cancer ou une valeur d’analyse) et les règles à vérifier. Le Journal de confidentialité montre le résumé exact à chaque fois.',
        p3: 'Vous pouvez désactiver cela à tout moment. Nous avons désactivé les journaux de surveillance de Firebase AI pour ces appels. Google traite chaque requête selon les conditions de la Gemini API.',
      },
      brief: {
        title: 'Partager une synthèse avec votre équipe soignante',
        p1: 'Quand vous partagez une synthèse, elle est d’abord verrouillée sur votre appareil. Notre serveur ne stocke que la copie verrouillée. La clé se trouve dans la partie du lien après le signe #, que les navigateurs n’envoient jamais à un serveur.',
        p2: 'Toute personne qui a le lien complet peut ouvrir la synthèse : ne le partagez donc qu’avec votre équipe soignante. Un lien fonctionne jusqu’à 7 jours. Ensuite, il ne marche plus et la copie stockée est supprimée.',
        p3: 'Les réponses de votre équipe soignante sont verrouillées avec la même clé. Vous choisissez les réponses à garder.',
      },
      hearth: {
        title: 'Cercle familial (Hearth)',
        p1: 'Si vous créez un cercle familial, ses appareils partagent entre eux des données, des résultats et des alertes. Tout est verrouillé sur un appareil avant d’être envoyé, avec des clés que seuls les membres du cercle possèdent. Notre serveur garde des boîtes aux lettres verrouillées qu’il ne peut pas lire, et il ne sait pas qui fait partie du cercle.',
        p2: 'Chaque élément d’une boîte aux lettres a une date de fin de 30 jours au plus. Quand deux membres sont en ligne en même temps, les données peuvent aller directement d’un appareil à l’autre. Pour se connecter, les appareils interrogent le serveur STUN public de Google, qui voit leurs adresses Internet.',
        p3: 'Si un appareil de la famille répond à vos questions sur les essais, il utilise sa propre IA sur l’appareil, jamais le cloud.',
      },
      push: {
        title: 'Notifications',
        p1: 'Si vous activez les alertes du cercle, le jeton de notification de votre appareil (de Firebase Cloud Messaging) est enregistré sous un emplacement aléatoire pour le cercle, sans nom ni compte. Le jeton n’est plus utilisé après 30 jours, sauf si l’app le renouvelle.',
        p2: 'Un avis dit seulement « Inclusion a du nouveau ». Il ne dit jamais ce qui s’est passé ni de qui il s’agit. Les apps Android et iPhone peuvent aussi recevoir un message vide quand une nouvelle liste d’essais est prête.',
      },
      pressure: {
        title: 'Carte des critères bloquants : seulement si vous participez',
        p1: 'Si vous choisissez d’aider, une fois par semaine votre appareil choisit un type de règle d’essai qui vous excluait. Il ajoute du bruit aléatoire sur votre appareil avant l’envoi (une méthode appelée réponse randomisée), si bien qu’aucune réponse seule ne dit quoi que ce soit de certain sur vous.',
        p2: 'Le serveur ne garde que des totaux. Vous pouvez arrêter à tout moment.',
      },
      counts: {
        title: 'Comptages d’utilisation : seulement si vous les activez',
        p1: 'Vous pouvez choisir d’envoyer des comptages qui nous aident à améliorer l’app : où l’IA a tourné (sur l’appareil, dans le cloud, ou règles seules), le temps que cela a pris environ, et si elle a dû passer à une solution de secours. Vous pouvez aussi choisir de contribuer à des comptages publics, comme le nombre de vérifications lancées.',
        p2: 'Les comptages sont ajoutés à des totaux quotidiens. Ils ne contiennent aucune donnée de santé, aucun identifiant d’essai et aucune heure exacte. L’usage de la démo ne compte jamais. Pour empêcher les abus, le serveur compte combien de fois chaque compte envoie des comptages ce jour-là, et supprime ce décompte après deux jours.',
      },
      demo: {
        title: 'La démo',
        p1: '« Essayer la démo » vous connecte comme nouvel utilisateur anonyme, sans compte. La démo ne montre que des patients synthétiques (inventés). Merci de ne pas saisir de vraies données de santé dans la démo.',
        p2: 'Quitter la démo supprime cet utilisateur anonyme. Tout utilisateur de démo restant est supprimé après 30 jours.',
      },
      processors: {
        title: 'Qui nous aide à faire fonctionner Inclusion',
        p1: 'Nous utilisons des services Google : Firebase (Authentication, Cloud Firestore, Cloud Functions, Hosting, Remote Config, App Check, Cloud Messaging et AI Logic), Google Cloud, reCAPTCHA Enterprise et la Gemini Developer API. Google traite des données pour nous selon ses propres conditions. Nos serveurs sont aux États-Unis.',
        p2: 'Sur les téléphones, Apple et Google distribuent aussi l’app, ses mises à jour et les notifications push.',
      },
      sale: {
        title: 'Nous ne vendons pas vos données',
        p1: 'Nous ne vendons ni ne louons jamais vos données, et nous ne les utilisons pas pour de la publicité. Nous partageons des données seulement avec les services ci-dessus, ou quand la loi l’exige.',
      },
      keep: {
        title: 'Combien de temps nous gardons les données',
        li1: 'Données sur votre appareil : jusqu’à ce que vous les effaciez, ou jusqu’à l’effacement automatique, si vous l’avez réglé.',
        li2: 'Synthèses partagées : jusqu’à 7 jours.',
        li3: 'Éléments du cercle familial et jetons de notification : jusqu’à 30 jours chacun.',
        li4: 'Utilisateurs de démo : supprimés à la fin de la démo, ou après 30 jours.',
        li5: 'Votre compte : jusqu’à ce que vous nous demandiez de le supprimer.',
        li6: 'Signalements de problème : aussi longtemps que nécessaire pour corriger la fiche de l’essai.',
      },
      erase: {
        title: 'Comment tout supprimer',
        li1: 'Sur votre appareil : ouvrez Confidentialité et touchez Tout effacer (Panic Wipe). La clé est supprimée en premier, donc il ne reste rien de lisible. Vous pouvez aussi régler un effacement automatique après quelques jours sans utilisation.',
        li2: 'La démo : déconnectez-vous, ou lancez une nouvelle démo. Dans les deux cas, l’utilisateur de démo est supprimé.',
        li3: 'Votre compte : écrivez-nous à l’adresse de contact de cette page et demandez-nous de le supprimer. Nous le supprimons sous 30 jours. Vos données de santé n’ont jamais été sur nos serveurs : il n’y a donc rien d’autre à retirer.',
      },
      rights: {
        title: 'Vos droits',
        p1: 'Selon l’endroit où vous vivez (par exemple, le RGPD en Europe ou le CCPA en Californie), vous pouvez avoir le droit de voir, corriger, supprimer ou transférer vos données, et de vous opposer à la façon dont elles sont utilisées.',
        p2: 'La plupart de vos données sont seulement sur votre appareil, où vous les contrôlez. Pour tout le reste, contactez-nous. Vous pouvez aussi porter plainte auprès de votre autorité locale de protection des données.',
      },
      children: {
        title: 'Enfants',
        p1: 'Inclusion s’adresse aux adultes de 18 ans et plus, et aux aidants qui accompagnent un patient. Elle n’est pas faite pour que des enfants l’utilisent seuls.',
      },
      changes: {
        title: 'Modifications de cette politique',
        p1: 'Si nous modifions cette politique, nous mettons à jour la date en haut. Si une modification est importante, nous vous prévenons aussi dans l’app.',
      },
      contact: {
        title: 'Contact',
        p1: 'Des questions sur votre vie privée, ou vous voulez supprimer votre compte ? Écrivez à l’e-mail de contact ci-dessous.',
      },
    },
    terms: {
      eyebrow: 'Conditions d’utilisation',
      title: 'Les règles pour utiliser Inclusion',
      lede: 'Ce qu’est Inclusion, ce qu’elle n’est pas, et ce que nous vous demandons. Merci de les lire avant d’utiliser l’app.',
      accept: {
        title: 'Accepter ces conditions',
        p1: 'Ces conditions sont un accord entre vous et l’exploitant nommé sur cette page. En utilisant Inclusion, y compris la démo, vous les acceptez. Si vous ne les acceptez pas, merci de ne pas l’utiliser.',
      },
      advice: {
        title: 'Pas un avis médical',
        p1: 'Inclusion vous aide à vous préparer pour parler des essais cliniques avec votre équipe soignante. Elle ne donne pas d’avis médical, de diagnostic ni de traitement.',
        p2: 'Parlez toujours à votre médecin avant de prendre une décision de santé. En cas d’urgence, appelez le numéro d’urgence local.',
      },
      device: {
        title: 'Pas un dispositif médical',
        p1: 'Inclusion n’est pas un dispositif médical. Aucune autorité de santé (comme la FDA) ne l’a autorisée ni approuvée. Ne l’utilisez pas pour diagnostiquer, traiter ou surveiller une maladie.',
      },
      results: {
        title: 'Ce que veut dire un résultat',
        p1: '« Correspondance possible » veut dire qu’aucune des règles de l’essai que nous avons pu vérifier ne vous exclut. Ce n’est pas une promesse : seule l’équipe de l’étude peut confirmer si vous pouvez participer à un essai.',
        p2: 'Les informations sur les essais viennent de ClinicalTrials.gov et peuvent être périmées ou fausses. L’IA peut se tromper : vérifiez donc toujours le texte de l’essai lui-même avec l’équipe de l’étude.',
      },
      who: {
        title: 'Qui peut utiliser Inclusion',
        p1: 'Vous devez avoir 18 ans ou plus. Vous pouvez utiliser Inclusion pour vous-même, ou comme aidant pour un patient qui est d’accord, ou pour qui vous avez le droit d’agir.',
      },
      status: {
        title: 'Un projet de recherche et de démonstration',
        p1: 'Inclusion est un projet de recherche et de démonstration. Des fonctions peuvent changer, cesser de marcher ou être retirées à tout moment.',
        p2: 'La démo n’utilise que des patients synthétiques (inventés). Ne saisissez pas les données de santé d’une vraie personne dans la démo.',
      },
      care: {
        title: 'Votre compte et votre appareil',
        p1: 'Protégez vos identifiants de connexion et votre appareil. Vos données de santé sont stockées seulement sur votre appareil : si vous le perdez ou l’effacez, nous ne pouvons pas récupérer les données.',
      },
      fair: {
        title: 'Bon usage',
        li1: 'N’essayez pas de casser ou de surcharger l’app, ni de contourner sa sécurité.',
        li2: 'N’utilisez pas Inclusion pour nuire à quelqu’un ni pour collecter les données d’autres personnes.',
        li3: 'Ne partagez un lien de synthèse qu’avec des personnes de confiance : toute personne qui a le lien peut l’ouvrir jusqu’à son expiration.',
        li4: 'Ne mettez pas d’informations personnelles dans un signalement de problème.',
      },
      code: {
        title: 'Code open source',
        p1: 'Le code source d’Inclusion est ouvert sous Apache License 2.0. Cette licence couvre le code. Ces conditions couvrent votre usage du service que nous faisons fonctionner. Les autres noms et logos appartiennent à leurs propriétaires.',
      },
      warranty: {
        title: 'Aucune garantie',
        p1: 'Inclusion est fournie « en l’état » et « selon disponibilité », sans aucune garantie, dans la mesure permise par la loi. Nous ne promettons pas qu’elle soit exacte, complète, toujours disponible ou sans erreur.',
      },
      liability: {
        title: 'Limites de notre responsabilité',
        p1: 'Dans la mesure permise par la loi, l’exploitant n’est pas responsable des pertes ou des dommages liés à l’usage d’Inclusion, ou au fait de ne pas pouvoir l’utiliser, y compris des choix faits à cause de ses résultats. Certains pays n’autorisent pas ces limites : elles peuvent donc ne pas s’appliquer à vous.',
      },
      changes: {
        title: 'Modifications et fin',
        p1: 'Nous pouvons modifier ces conditions. Nous mettons à jour la date en haut, et nous vous prévenons dans l’app si une modification est importante. Vous pouvez arrêter d’utiliser Inclusion à tout moment. Pour retirer d’abord vos données, utilisez Tout effacer.',
      },
      law: {
        title: 'Droit applicable',
        p1: 'Ces conditions sont régies par le droit indiqué ci-dessous.',
      },
      contact: {
        title: 'Contact',
        p1: 'Des questions sur ces conditions ? Écrivez à l’e-mail de contact ci-dessous.',
      },
    },
  },
} satisfies Translation;
