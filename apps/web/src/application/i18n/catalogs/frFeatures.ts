// French copy for the remote controls, Amendment Watch, trial families, Report Snap, reminders,
// the Airplane Challenge, the vault lock, the brief PDF and the Model Report Card (translation of
// enFeatures.ts). Never "éligible" (invariant I7).
import type { Translation } from '../translate';

export const frFeatures = {
  config: {
    turnedOff: 'Cette fonction est désactivée pour le moment.',
    turnedOffBody: 'Tout le reste d’Inclusion fonctionne toujours. Réessayez plus tard.',
    updateTitle: 'Veuillez mettre à jour Inclusion',
    updateBody:
      'Cette version d’Inclusion est trop ancienne pour être utilisée. Rechargez la page pour obtenir la dernière version. Vos données restent sur cet appareil.',
    updateButton: 'Recharger',
    updateVersion: 'Cette version : {current}. Version requise : {minimum} ou plus récente.',
  },
  counts: {
    title: 'Comptages anonymes',
    lede: 'Deux comptages facultatifs nous aident à voir comment Inclusion fonctionne sur de vrais appareils. Chacun n’est qu’un total sur notre serveur, jamais une fiche sur vous.',
    usageLabel: 'Partager des comptages d’utilisation anonymes',
    usageBody:
      'Compte par quelle voie chaque vérification par l’IA est passée (sur cet appareil, par le secours cloud privé ou avec les règles seulement), combien de temps elle a pris et pourquoi un secours a été utilisé. Envoyé au plus une fois par recherche.',
    impactLabel: 'Compter mes recherches dans les totaux publics',
    impactBody:
      'Ajoute un aux totaux publics des recherches lancées, des synthèses partagées et des appuis sur « Contacter cette étude ». Désactivé sauf si vous l’activez.',
    impactDemo: 'Les recherches faites dans la démo ne comptent jamais dans les totaux publics.',
    never:
      'Jamais envoyé : vos données, vos questions, les essais que vous avez regardés, ni l’heure de la journée. Chaque envoi figure dans le journal ci-dessous.',
  },
  amend: {
    title: 'Ce qui a changé dans cette étude',
    updatesTitle: 'Nouveautés dans vos essais',
    updatesBody: 'Avec la dernière liste d’essais, ces études ont changé pour vous :',
    changedOn: 'Critères modifiés le {date}.',
    changed: 'Critères modifiés.',
    sitesOne: '{count} centre de l’étude a changé.',
    sitesOther: '{count} centres de l’étude ont changé.',
    groupChanged: 'Votre groupe : {from} → {to}.',
    groupSame: 'Votre groupe n’a pas changé.',
    sectionChangedOn: 'Cette étude a modifié ses critères le {date}.',
    sectionChanged: 'Cette étude a modifié ses critères dans la dernière liste d’essais.',
    kinds: {
      ADDED: 'Nouvelle règle',
      REMOVED: 'Règle retirée',
      CHANGED: 'Règle modifiée',
    },
    before: 'Avant',
    after: 'Maintenant',
    noWording: 'Le texte du registre pour ce changement n’est pas disponible.',
    source:
      'Selon le registre public. Inclusion a revérifié vos données sur cet appareil ; seule l’équipe de l’étude peut confirmer.',
    chip: 'Critères modifiés le {date}',
    see: 'Voir ce qui a changé',
  },
  family: {
    title: '{label} : {count} études similaires',
    defaultLabel: 'Une famille d’études',
    lede: 'Ces études testent le même type de traitement pour le même cancer. Chacune a ses propres règles et ses propres centres.',
    chip: 'Études similaires',
    show: 'Afficher les {count}',
    hide: 'Les masquer',
  },
  recheck: {
    partial:
      'Votre dernier changement a été vérifié sur {count} essais sur {total} : seulement ceux qui utilisent ce qui a changé. Les autres restent comme avant.',
  },
  publicBrowse: {
    noLocation:
      'Pour la distance, il faut votre code postal, qui reste sur votre appareil. Essayez la démo ou créez un compte pour l’ajouter.',
    tryTitle: 'Vérifiez les essais avec vos propres données',
    tryBody:
      'Parcourir ne demande rien de votre part. Pour voir lesquelles de ces études pourraient vous correspondre, ajoutez vos données dans la démo ou dans votre propre compte. Elles restent sur cet appareil.',
    back: 'Tous les essais',
    cta: 'Parcourir tous les essais, sans compte',
  },
  reportCard: {
    title: 'Bulletin des modèles',
    lede: 'À quelle fréquence chaque juge IA a été d’accord avec les réponses d’experts sur les mêmes questions de test publiées. Les erreurs dangereuses sont celles qui comptent le plus : une réponse qui rapprocherait à tort un essai d’une correspondance.',
    none: 'Aucun résultat n’a encore été publié.',
    benchmark: 'Jeu de test : {benchmark}, {count} questions.',
    backend: 'Juge',
    agreement: 'D’accord avec les experts',
    unsafe: 'Erreurs dangereuses',
    unknown: 'Réponses « inconnu »',
    measured: 'Mesuré',
    n: '({count} questions)',
    notMeasured: 'Pas encore mesuré',
    thisDevice: 'Ce navigateur',
    how: 'Mesuré par l’évaluation ouverte du dépôt Inclusion, jamais estimé. Une réponse « inconnu » est sans danger : la question va à votre équipe soignante.',
    backends: {
      'gemini-nano-web': 'Gemini Nano dans Chrome',
      'gemini-nano-android': 'Gemini Nano sur Android',
      'apple-foundation-models': 'Modèle Apple sur l’appareil',
      'cloud-judge': 'Secours cloud privé',
      'rules-only': 'Règles seulement (sans IA)',
    },
  },
  reminder: {
    remind: 'Me le rappeler à cette date',
    on: 'Rappel activé',
    ics: 'Ajouter mes rappels à mon agenda',
    icsHint:
      'Le fichier d’agenda indique seulement « {title} » à chaque date : aucun nom d’étude et aucun détail médical.',
    notifyAsk: 'Me prévenir aussi dans ce navigateur',
    notifyOn:
      'Les notifications sont activées dans ce navigateur. Elles disent seulement « {title} ».',
    notifyDenied:
      'Ce navigateur bloque les notifications d’Inclusion. Les rappels s’affichent quand même ici quand vous ouvrez l’application.',
    notifyUnsupported:
      'Ce navigateur ne peut pas afficher de notifications. Les rappels s’affichent quand même ici quand vous ouvrez l’application.',
    inApp: 'Sur le web, les rappels s’affichent quand vous ouvrez Inclusion.',
    notifyTitle: 'Inclusion a une nouveauté',
    notifyBody: 'Ouvrez Inclusion pour la voir.',
    arrivedTitle: 'Une étude qui vous intéresse est peut-être possible maintenant',
    arrivedBody:
      'C’est la première date possible, d’après vos dossiers. Seule l’équipe de l’étude peut confirmer.',
    dismiss: 'Supprimer le rappel',
  },
  airplane: {
    online: 'Cet appareil est connecté à Internet en ce moment.',
    offline: 'Cet appareil est hors ligne.',
    start: 'Lancer le défi',
    retry: 'Réessayer',
    again: 'Relancer le défi',
    stillOnline:
      'Vous êtes encore en ligne. Activez le mode avion (ou coupez le Wi-Fi), puis réessayez. Le défi démarre tout seul dès que vous êtes hors ligne.',
    noFacts:
      'Ajoutez et confirmez d’abord quelques données, pour qu’il y ait quelque chose à vérifier.',
    noTrials:
      'La liste des essais n’est pas encore sur cet appareil. Connectez-le une fois à Internet pour la télécharger, puis réessayez.',
    needs: 'Il vous faut d’abord des données confirmées et la liste des essais sur cet appareil.',
    running: 'Hors ligne. Vérification de {trials} essais sur cet appareil…',
    doneTitle: 'Terminé sans Internet : {trials} essais vérifiés sur cet appareil.',
    proofDeviceOne: '{count} vérification par l’IA sur cet appareil',
    proofDeviceOther: '{count} vérifications par l’IA sur cet appareil',
    proofPatientOne: '{count} requête avec vos données',
    proofPatientOther: '{count} requêtes avec vos données',
    proofNetworkOne: '{count} autre requête réseau tentée (aucune n’a pu sortir)',
    proofNetworkOther: '{count} autres requêtes réseau tentées (aucune n’a pu sortir)',
    proofSource:
      'Compté à partir du journal de confidentialité ci-dessous, qui liste chaque requête faite par cette application.',
  },
  lock: {
    title: 'Verrouiller avec votre empreinte, votre visage ou votre code PIN',
    lede: 'Quand le verrou est activé, votre espace ne s’ouvre qu’une fois que cet appareil a vérifié que c’est bien vous. Il se reverrouille après 5 minutes d’absence.',
    on: 'Le verrou est activé.',
    off: 'Le verrou est désactivé.',
    turnOn: 'Activer le verrou',
    turnOff: 'Désactiver le verrou',
    lockNow: 'Verrouiller maintenant',
    passkeyName: 'Verrou Inclusion sur cet appareil',
    failed: 'Cela n’a pas marché. Réessayez.',
    unsupported:
      'Ce navigateur ne peut pas utiliser une empreinte, un visage ou un code PIN pour verrouiller Inclusion. Vos données restent chiffrées avec une clé que ce navigateur ne peut pas exporter. Pour empêcher d’autres personnes d’y accéder, verrouillez votre appareil, ou utilisez un navigateur qui prend en charge les clés d’accès.',
    noAuthenticator:
      'Cet appareil n’a pas d’empreinte, de visage ou de code PIN de verrouillage d’écran que le navigateur peut utiliser. Vos données restent chiffrées avec une clé que ce navigateur ne peut pas exporter. Configurez un verrouillage d’écran sur cet appareil pour utiliser cette fonction.',
    encrypted:
      'Tout ce qu’Inclusion garde ici est chiffré sur cet appareil. Le verrou ajoute une vérification que c’est bien vous avant d’afficher quoi que ce soit. Aucun compte ni serveur n’intervient.',
    lockedTitle: 'Inclusion est verrouillé',
    lockedBody:
      'Utilisez votre empreinte, votre visage ou le code PIN de l’appareil pour ouvrir votre espace.',
    unlock: 'Déverrouiller',
  },
  briefPlus: {
    suggested: 'Valeur la plus récente : suggérée',
    useSuggested: 'Utiliser la valeur la plus récente',
    questionDisputed: '(vos dossiers ne concordent pas : quelle valeur est la bonne aujourd’hui ?)',
    disputesTitle: 'Dossiers en désaccord',
    disputeCurrent: 'valeur utilisée pour l’instant : {value}',
    criteria: '{rules}, {open}',
    criteriaRulesOne: '{met} sur {total} règle respectée',
    criteriaRulesOther: '{met} sur {total} règles respectées',
    criteriaOpenOne: '{count} encore ouverte',
    criteriaOpenOther: '{count} encore ouvertes',
    nearby: 'Centres de recrutement à proximité :',
    nothingToSend:
      'Rien à envoyer pour l’instant : répondez à au moins une question avec une valeur qui convient, ou écrivez une note.',
  },
  pdf: {
    button: 'Partager ou enregistrer en PDF',
    shared: 'Partagé depuis cet appareil.',
    saved: 'Enregistré en PDF sur cet appareil.',
    failed: 'Le PDF n’a pas pu être créé. Réessayez, ou imprimez la page.',
    footer:
      'Inclusion · créé sur cet appareil · seule l’équipe de l’étude peut confirmer une correspondance',
    synthetic: 'Patient fictif (démo) : ce n’est pas une vraie personne.',
  },
  review: {
    needsTitle: 'Les règles de cette étude sont en cours de relecture.',
    needsBody:
      'Sa liste de critères a été établie à partir du registre et attend la relecture d’un infirmier ou d’un coordinateur de recherche bénévole. Posez à l’équipe de l’étude vos questions sur toute règle qui compte pour vous.',
  },
  snap: {
    reading: 'Lecture de la photo sur cet appareil…',
    photoAlt: 'Votre photo du compte rendu, avec la phrase d’où vient chaque donnée marquée',
    caption:
      'Les mots marqués montrent où chaque donnée a été lue. La photo reste sur cet appareil et n’est pas enregistrée.',
    noDetector:
      'Ce navigateur ne peut pas trouver de mots sur une photo, donc les phrases sont listées ci-dessous au lieu d’être marquées. La photo reste sur cet appareil et n’est pas enregistrée.',
    found: 'Marqué sur la photo',
    notPlaced: 'Impossible à situer sur la photo : vérifiez cette donnée vous-même',
    show: 'Montrer sur la photo',
    errors: {
      DEMO_ONLY:
        'La démo utilise uniquement des patients fictifs. Connectez-vous pour lire votre propre compte rendu.',
      DISABLED: 'Cette fonction est désactivée pour le moment.',
      NOT_AN_IMAGE:
        'Ce fichier n’est pas une photo. Choisissez une image JPEG ou PNG d’une seule page.',
      TOO_LARGE:
        'Cette photo est trop grande pour être lue. Reprenez-la, ou choisissez une image plus petite.',
      MODEL_UNAVAILABLE:
        'Lire des photos demande l’IA de cet appareil, et elle n’est pas prête. Vérifiez l’IA sur la page Confidentialité, ou tapez plutôt le compte rendu.',
      UNREADABLE:
        'La photo n’a pas pu être lue. Réessayez avec toute la page bien à plat, sous une bonne lumière, une page par photo.',
      NOTHING_FOUND:
        'Rien de ce que cherche Inclusion n’a été trouvé sur cette page. Vous pouvez ajouter des données vous-même sur la page Vos données.',
    },
  },
} satisfies Translation;
