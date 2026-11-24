// French: a complete translation of en.ts (with frFacts.ts and frPatient.ts). Keep every
// {placeholder}; a key left out falls back to English.
import type { Translation } from '../translate';
import { frFacts } from './frFacts';
import { frPatient } from './frPatient';
import { frTools } from './frTools';
import { frGlossary } from './frGlossary';
import { frSite } from './frSite';
import { frFeatures } from './frFeatures';
import { frCrossroads } from './frCrossroads';
import { frVisitLoop } from './frVisitLoop';
import { frInbox } from './frInbox';
import { frPulse } from './frPulse';
import { frHearth } from './frHearth';
import { frHearthDirect } from './frHearthDirect';
import { frHearthScan } from './frHearthScan';
import { frHearthPush } from './frHearthPush';
import { frLegal } from './frLegal';

export const fr: Translation = {
  ...frFacts,
  ...frPatient,
  ...frTools,
  ...frGlossary,
  ...frSite,
  ...frFeatures,
  ...frCrossroads,
  ...frVisitLoop,
  ...frInbox,
  ...frPulse,
  ...frHearth,
  ...frHearthDirect,
  ...frHearthScan,
  ...frHearthPush,
  ...frLegal,
  app: {
    name: 'Inclusion',
    loading: 'Chargement…',
    skip: 'Aller au contenu principal',
    tagline: 'Recherche d’essais cliniques privée, sur votre appareil.',
  },
  preferences: {
    label: 'Préférences',
    language: 'Langue',
    deviceLanguage: 'Langue de l’appareil ({language})',
    appearance: 'Apparence',
    themeSystem: 'Comme l’appareil',
    themeLight: 'Clair',
    themeDark: 'Sombre',
    languageMenu: 'Langue : {language}',
    themeMenu: 'Apparence : {theme}',
  },
  update: {
    ready: 'Une nouvelle version d’Inclusion est prête.',
    now: 'Mettre à jour',
    later: 'Plus tard',
    failed: 'La mise à jour ne s’est pas installée. Rechargez la page.',
  },
  nav: {
    label: 'Principal',
    howItWorks: 'Fonctionnement',
    trials: 'Essais',
    features: 'Fonctions',
    privacy: 'Confidentialité',
    faq: 'FAQ',
    startDemo: 'Lancer la démo',
    openMenu: 'Ouvrir le menu',
    closeMenu: 'Fermer le menu',
    menuTitle: 'Menu',
  },
  footer: {
    product: 'Produit',
    account: 'Compte',
    license: 'Logiciel libre sous licence Apache-2.0',
    disclaimer:
      'Inclusion ne donne pas d’avis médical. Seule une équipe d’étude peut confirmer si vous pouvez participer à un essai.',
    rights: '© {year} Inclusion',
  },
  landing: {
    eyebrow: 'Recherche d’essais cliniques',
    pill: 'Privé par conception',
    pillNote: 'La recherche tourne sur votre appareil',
    titleCloud: 'Le cloud lit les essais.',
    titleDevice: 'Votre téléphone vous lit.',
    lede: 'Trouvez des essais sur le cancer qui recrutent et pourraient vous convenir, sans confier votre dossier médical à qui que ce soit.',
    heroNote: 'Sans inscription. Vos dossiers ne sont jamais envoyés.',
    trustNoSignUp: 'Sans inscription',
    trustNothingUploaded: 'Rien n’est envoyé',
    trustLanguages: '5 langues',
    deviceTitle: 'Vos dossiers restent sur cet appareil',
    deviceBody:
      'Inclusion compare vos dossiers aux essais qui recrutent, sur votre téléphone ou votre ordinateur. Rien n’est envoyé.',
    noAccountTitle: 'Pas besoin de compte',
    noAccountBody: 'Essayez tout de suite. Créez un compte seulement si vous le souhaitez.',
    demoTitle: 'Une démo sans risque',
    demoBody: 'La démo utilise un patient fictif. Chaque démo est privée et repart de zéro.',
    preview: {
      label: 'Un aperçu de la recherche sur un téléphone, avec un patient fictif',
      title: 'Recherche sur cet appareil',
      checking: 'Comparaison avec',
      met: 'Rempli',
      unknown: 'Inconnu',
      resultNote: 'Seule l’équipe de l’étude peut confirmer',
      floatChecklist: 'Liste de critères reçue',
      floatChecklistNote: 'Aucune donnée personnelle envoyée',
      floatPrivate: 'Données de santé envoyées',
      floatPrivateValue: '0 octet',
      floatOffline: 'Fonctionne en mode avion',
    },
    stats: {
      label: 'Inclusion en chiffres',
      healthData: 'octet de vos données de santé sur nos serveurs',
      trials: 'essais sur le cancer qui recrutent, vérifiés sur votre appareil',
      languages: 'langues, choisies selon votre appareil',
      platforms: 'plateformes : web, Android et iOS',
    },
    stepsEyebrow: 'Fonctionnement',
    stepsTitle: 'Deux moitiés, une correspondance privée',
    stepsLede: 'Le travail est coupé en deux. Vos dossiers restent de votre côté.',
    step1Title: 'Les essais deviennent des listes de critères',
    step1Body:
      'Les essais sur le cancer qui recrutent sont transformés en listes claires. Aucune donnée de patient n’est utilisée.',
    step2Title: 'Votre appareil vérifie, en privé',
    step2Body:
      'Votre téléphone ou votre ordinateur compare vos propres dossiers à ces listes. Ils ne le quittent jamais.',
    step3Title: 'Vous décidez de ce que vous partagez',
    step3Body:
      'Apportez une courte synthèse à votre équipe soignante. Seule l’équipe de l’étude peut confirmer une correspondance.',
    trials: {
      eyebrow: 'Essais réels',
      title: 'À quoi ressemble un résultat',
      lede: 'De vrais essais qui recrutent, issus de ClinicalTrials.gov, vérifiés par le moteur d’Inclusion pour un patient fictif. Jamais un oui : seulement ce qui correspond et ce qui reste inconnu.',
      filterLabel: 'Filtrer par type de cancer',
      all: 'Tous',
      lung: 'Poumon',
      breast: 'Sein',
      statusPossible: 'Correspondance possible',
      statusLater: 'Possible à partir du {date}',
      loading: 'Chargement des essais…',
      error: 'Les essais ne peuvent pas être affichés pour l’instant. Réessayez plus tard.',
      checkedFor:
        'Vérifié pour {name}, un patient fictif, parmi {count} essais qui recrutent, le {date}.',
      registry: '{id} sur ClinicalTrials.gov (s’ouvre dans un nouvel onglet)',
    },
    features: {
      eyebrow: 'Fonctions',
      title: 'Pensé pour la personne, pas pour la paperasse',
      lede: 'Certaines de ces fonctions sont encore en préparation pour la première version.',
      evidenceTitle: 'Piste des preuves',
      evidenceBody: 'Chaque vérification renvoie à la phrase de votre dossier d’où elle vient.',
      factTitle: 'À une donnée près',
      factBody: 'Voyez quelle donnée manquante trancherait le plus d’essais.',
      factCountOne: 'tranche {count} essai',
      factCountOther: 'tranche {count} essais',
      calendarOpens: 'S’ouvre pour vous',
      briefDoctor: 'Votre oncologue',
      briefDevice: 'Votre téléphone',
      watchNote: 'Une porte vient de s’ouvrir',
      calendarTitle: 'Calendrier à venir',
      calendarBody: 'Certains essais demandent d’attendre. Inclusion vous donne la date.',
      briefTitle: 'Synthèse aller-retour',
      briefBody: 'Votre oncologue répond aux inconnues. Votre téléphone vérifie à nouveau.',
      watchTitle: 'Suivi des modifications',
      watchBody: 'Quand un essai change ses règles, vous apprenez qu’une porte vient de s’ouvrir.',
    },
    privacy: {
      eyebrow: 'Confidentialité par conception',
      title: 'Vos données de santé n’atteignent jamais nos serveurs.',
      body: 'Vos dossiers sont lus sur cet appareil. Tout ce qui est enregistré dans votre compte est d’abord chiffré ici, donc nous ne pouvons pas le lire.',
      ledgerTitle: 'Journal de confidentialité',
      ledgerDevice: 'Cet appareil',
      ledgerSent: 'Envoyé',
      ledgerReceived: 'Reçu',
      bundle: 'Listes de critères des essais téléchargées',
      screening: 'Recherche effectuée sur cet appareil',
      brief: 'Synthèse conservée sur cet appareil',
      airplane: 'Essayez en mode avion : la recherche fonctionne encore.',
    },
    audience: {
      eyebrow: 'Pour qui',
      title: 'Un écran, quatre personnes',
      patientTitle: 'Patients',
      patientBody:
        'Voyez quels essais pourraient vous convenir, en mots simples, sans donner vos dossiers.',
      caregiverTitle: 'Proches aidants',
      caregiverBody:
        'Aidez une personne que vous aimez à chercher des options et à noter quoi demander.',
      clinicianTitle: 'Oncologues',
      clinicianBody:
        'Recevez une courte synthèse avec les questions ouvertes, et répondez en quelques minutes.',
      studyTitle: 'Équipes d’étude',
      studyBody: 'Rencontrez des personnes bien préparées, avec les bonnes données déjà vérifiées.',
    },
    faq: {
      eyebrow: 'Questions',
      title: 'De bonnes questions, des réponses simples',
      q1: 'Mes dossiers médicaux sont-ils envoyés ?',
      a1: 'Non. Vos dossiers sont lus sur votre téléphone ou votre ordinateur. Seules les informations publiques sur les essais viennent du cloud.',
      q2: 'Inclusion peut-il me dire que je peux participer à un essai ?',
      a2: 'Non. Il montre les correspondances possibles et ce qui reste inconnu. Seule l’équipe de l’étude peut confirmer si vous pouvez participer.',
      q3: 'Ai-je besoin d’un compte ?',
      a3: 'Non. Vous pouvez essayer la démo tout de suite. Un compte sert seulement à garder votre travail sur plusieurs appareils, et il est d’abord chiffré sur votre appareil.',
      q4: 'Que montre la démo ?',
      a4: 'Un patient fictif, pas une vraie personne. Chaque démo est privée et repart de zéro à chaque fois.',
      q5: 'Quelles langues et quels appareils sont pris en charge ?',
      a5: 'Anglais, français, espagnol, allemand et italien, sur le web, Android et iOS.',
      q6: 'Est-ce que ça marche sans internet ?',
      a6: 'Une fois les listes de critères téléchargées, la recherche tourne sur votre appareil, même en mode avion.',
    },
    pointsLabel: 'Pourquoi Inclusion',
    ctaEyebrow: 'Quand vous voulez',
    ctaTitle: 'Passez la porte',
    ctaBody:
      'Découvrez-le avec un patient fictif. La démo s’ouvre en quelques secondes, sans compte.',
    ctaButton: 'Ouvrir la démo',
  },
  demo: {
    start: 'Essayer la démo',
    starting: 'Lancement de la démo…',
    restart: 'Recommencer la démo',
    end: 'Quitter la démo',
    badge: 'Démo',
    banner:
      'Vous voyez un patient fictif. Cette démo est privée et n’est pas enregistrée dans un compte.',
    railLabel: 'Étapes de la démo',
    step1: 'Choisir un patient fictif',
    step2: 'Confirmer les données',
    step3: 'Vérifier les essais',
    next1: 'Choisir un patient',
    next2: 'Revoir les données',
    next2Here: 'Tout confirmer et vérifier les essais',
    next3: 'Vérifier les essais',
    done: 'Voir ce qui a quitté cet appareil',
    stepDone: 'fait',
  },
  auth: {
    signInTitle: 'Se connecter',
    createTitle: 'Créer un compte',
    signInSubmit: 'Se connecter',
    createSubmit: 'Créer le compte',
    newHere: 'Nouveau sur Inclusion ?',
    createLink: 'Créer un compte',
    haveAccount: 'Vous avez déjà un compte ?',
    signInLink: 'Se connecter',
    signOut: 'Se déconnecter',
    google: 'Continuer avec Google',
    apple: 'Continuer avec Apple',
    phone: 'Continuer avec un numéro de téléphone',
    orEmail: 'ou par e-mail',
    email: 'E-mail',
    password: 'Mot de passe',
    emailLink: 'M’envoyer un lien de connexion',
    forgotPassword: 'Mot de passe oublié ?',
    resetSent:
      'Si un compte existe pour cet e-mail, nous avons envoyé un lien pour réinitialiser le mot de passe.',
    linkSent:
      'Nous avons envoyé un lien de connexion à {email}. Ouvrez-le sur cet appareil pour terminer.',
  },
  phone: {
    title: 'Se connecter avec votre téléphone',
    number: 'Numéro de téléphone',
    placeholder: '+41 79 123 45 67',
    hint: 'Nous vous enverrons un code par SMS. Des frais de message peuvent s’appliquer. Votre numéro sert uniquement à vous connecter.',
    send: 'Envoyer le code',
    codeSent: 'Nous avons envoyé un code à 6 chiffres au {phone}.',
    code: 'Code',
    confirm: 'Se connecter',
    changeNumber: 'Utiliser un autre numéro',
    otherMethods: 'Autres façons de se connecter',
  },
  emailLink: {
    title: 'Terminer la connexion',
    invalid: 'Ce lien de connexion n’est pas valide. Demandez-en un nouveau.',
    signingIn: 'Connexion en cours…',
    otherDevice:
      'Vous avez ouvert le lien sur un autre appareil. Saisissez l’adresse e-mail à laquelle ce lien a été envoyé. Continuez seulement si vous avez demandé ce lien vous-même.',
    activeAccount:
      'Vous êtes déjà connecté. Continuer vous déconnecte et vous connecte avec ce lien à la place.',
    activeDemo: 'Vous êtes dans une démo. Continuer termine la démo et vous connecte avec ce lien.',
    continue: 'Continuer',
    stay: 'Rester connecté',
    submit: 'Se connecter',
    back: 'Retour à la connexion',
  },
  dashboard: {
    eyebrow: 'Tableau de bord',
    welcome: 'Bienvenue',
    welcomeName: 'Bienvenue, {name}',
    lede: 'Vos correspondances possibles avec des essais apparaîtront ici.',
    emptyTitle: 'Pas encore de correspondance',
    emptyBody:
      'Quand la recherche tourne, chaque correspondance possible apparaît ici avec ses raisons. Seule l’équipe de l’étude peut confirmer une correspondance.',
    privacyTitle: 'Privé sur cet appareil',
    privacyRecords: 'Vos dossiers restent sur cet appareil.',
    privacyChecks: 'Les essais sont vérifiés ici, pas dans le cloud.',
    privacyShare: 'Rien n’est partagé sans votre choix.',
    stepsTitle: 'La suite',
  },
  trials: {
    title: 'Liste des essais',
    loading: 'Récupération de la dernière liste d’essais…',
    readyOne: '{count} étude est prête à être vérifiée sur cet appareil.',
    readyOther: '{count} études sont prêtes à être vérifiées sur cet appareil.',
    version:
      'Liste {version}, mise à jour le {date}. Tout le monde reçoit la même liste : la télécharger ne dit rien sur vous.',
    stale:
      'Cette liste d’essais date de plus de 3 semaines. Connectez-vous à internet pour obtenir la plus récente.',
    offline:
      'Nous n’avons pas pu obtenir la liste des essais. Vérifiez votre connexion. Inclusion réessaiera à la prochaine ouverture.',
    notPublished:
      'La liste des essais n’est pas encore publiée. Inclusion vérifiera à nouveau à la prochaine ouverture.',
    invalid:
      'La liste des essais n’a pas passé son contrôle de sécurité et n’a donc pas été utilisée. Inclusion réessaiera plus tard.',
    schema:
      'Une liste d’essais plus récente demande une version plus récente d’Inclusion. Mettez l’application à jour pour l’obtenir.',
  },
  validation: {
    email: 'Saisissez une adresse e-mail valide, comme nom@exemple.com.',
    passwordRequired: 'Saisissez votre mot de passe.',
    passwordLength: 'Utilisez un mot de passe d’au moins {min} caractères.',
    phone: 'Saisissez votre numéro avec l’indicatif du pays, comme +41 79 123 45 67.',
    code: 'Saisissez le code à 6 chiffres reçu par SMS.',
  },
  errors: {
    'invalid-credentials':
      'Cet e-mail et ce mot de passe ne correspondent pas. Vérifiez-les et réessayez.',
    'invalid-email': 'Saisissez une adresse e-mail valide, comme nom@exemple.com.',
    'weak-password': 'Utilisez un mot de passe d’au moins 8 caractères.',
    'email-in-use': 'Un compte existe déjà avec cet e-mail. Connectez-vous plutôt.',
    'account-exists-with-other-provider':
      'Cet e-mail est déjà lié à un autre mode de connexion. Utilisez celui-ci pour vous connecter.',
    'popup-closed': 'La fenêtre de connexion a été fermée avant la fin. Réessayez.',
    'provider-unavailable':
      'Ce mode de connexion n’est pas encore disponible. Utilisez-en un autre.',
    'invalid-phone':
      'Nous ne pouvons pas envoyer de code à ce numéro. Vérifiez-le, y compris l’indicatif du pays, ou utilisez un autre mode de connexion.',
    'invalid-code': 'Ce code n’est pas bon. Vérifiez le SMS et réessayez.',
    'code-expired': 'Ce code a expiré. Demandez-en un nouveau.',
    'invalid-link': 'Ce lien de connexion a expiré ou a déjà été utilisé. Demandez-en un nouveau.',
    'captcha-failed':
      'Nous n’avons pas pu confirmer que vous n’êtes pas un robot. Rechargez la page et réessayez.',
    'too-many-requests': 'Trop de tentatives. Attendez quelques minutes, puis réessayez.',
    network: 'Vous semblez hors ligne. Vérifiez votre connexion et réessayez.',
    unknown: 'Un problème est survenu pendant la connexion. Réessayez.',
  },
};
