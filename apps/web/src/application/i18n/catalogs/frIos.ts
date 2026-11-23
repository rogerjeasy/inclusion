// French copy used only by the iOS app (translation of enIos.ts). Never "éligible" (invariant I7).
import type { NativeTranslation } from './native';

export const frIos: NativeTranslation = {
  ios: {
    capability: {
      rulesHint:
        'Cet appareil ne peut pas faire tourner l’IA embarquée pour l’instant. Les règles vérifient quand même chaque essai ; certaines questions restent ouvertes.',
      open: 'Voir où tourne l’IA',
    },
    model: {
      title: 'IA sur cet appareil',
      lede: 'Inclusion répond aux questions des essais avec Apple Intelligence, sur cet appareil. Voici ce qu’il faut.',
      available: 'Prête. Les questions des essais et les comptes rendus sont lus sur cet appareil.',
      downloading:
        'Apple Intelligence télécharge son modèle. Laissez cet appareil en Wi-Fi et en charge. Cela peut prendre un moment.',
      notEnabled:
        'Apple Intelligence est désactivée. Activez-la dans Réglages, sous Apple Intelligence et Siri, puis revenez.',
      notEligible:
        'Cet appareil ne peut pas utiliser Apple Intelligence. Les règles vérifient quand même chaque essai, et certaines questions restent ouvertes pour votre équipe soignante.',
      unavailable: 'L’IA de cet appareil n’est pas prête pour l’instant. Réessayez plus tard.',
      requirements: 'Ce dont l’IA embarquée a besoin',
      reqDevice:
        'Un appareil compatible avec Apple Intelligence : iPhone 15 Pro ou plus récent, ou un iPad ou un Mac avec une puce M1 ou plus récente',
      reqEnabled: 'Apple Intelligence activée dans Réglages',
      reqModel: 'Le modèle d’Apple Intelligence téléchargé (il se télécharge tout seul en Wi-Fi)',
      met: 'Fait',
      notMet: 'Pas encore',
      unknown: 'Pas encore connu',
      openSettings: 'Ouvrir Réglages',
      checking: 'Nouvelle vérification toutes les quelques secondes…',
      warmUp: 'Préparer l’IA maintenant',
      warming: 'Préparation de l’IA…',
      warm: 'L’IA est prête à répondre.',
      cloudNote:
        'Si cet appareil ne peut pas faire tourner l’IA, vous pouvez activer la sauvegarde privée dans le cloud dans « Où tourne l’IA ».',
    },
    airplane: {
      title: 'Défi mode avion',
      lede: 'Vérifiez par vous-même : Inclusion vérifie les essais sans aucune connexion, car tout se passe sur cet appareil.',
      start: 'Commencer le défi mode avion',
      step1: 'Activez le mode avion. Ouvrez le centre de contrôle et touchez l’avion.',
      online: 'Cet appareil est encore en ligne.',
      offline: 'Cet appareil est hors ligne.',
      step2: 'Vérifiez maintenant les essais, sans internet.',
      run: 'Vérifier les essais hors ligne',
      needOffline: 'Activez d’abord le mode avion.',
      needFacts: 'Confirmez d’abord vos informations, pour qu’il y ait quelque chose à vérifier.',
      running: 'Vérification des essais sur cet appareil…',
      proofTitle: 'La preuve, tirée du registre de confidentialité',
      proof:
        'Pendant le défi : {onDevice} vérifications par l’IA sur cet appareil · {requests} requêtes réseau · {patient} contenant vos données.',
      done: 'Terminé. Inclusion a vérifié {trials} essais sans internet.',
      doneBody: 'Vous pouvez désactiver le mode avion.',
    },
    lock: {
      title: 'Verrouiller Inclusion',
      body: 'Demander Face ID, Touch ID ou votre code pour ouvrir Inclusion. Vos informations sont toujours chiffrées sur cet appareil.',
      toggle: 'Verrouiller avec {method}',
      faceID: 'Face ID',
      touchID: 'Touch ID',
      opticID: 'Optic ID',
      passcode: 'votre code',
      after: 'Verrouiller après avoir quitté Inclusion depuis',
      immediately: 'Tout de suite',
      minute: '1 minute',
      minutes: '{minutes} minutes',
      unavailable: 'Définissez un code sur cet appareil pour utiliser le verrouillage.',
      locked: 'Inclusion est verrouillée',
      lockedBody: 'Déverrouillez pour voir vos informations et vos résultats.',
      unlock: 'Déverrouiller',
      reason: 'Déverrouillez Inclusion pour voir vos informations de santé.',
    },
    notify: {
      quiet: 'Inclusion a une nouveauté',
      reminder: 'Une étude qui vous intéresse pourrait être possible dès demain.',
      remind: 'Me le rappeler la veille',
      reminderSet: 'Rappel prévu le {date}. Il n’affichera aucun détail médical.',
      reminderCancel: 'Annuler le rappel',
      reminderDenied:
        'Les notifications sont désactivées pour Inclusion. Vous pouvez les activer dans Réglages.',
      reminderFailed: 'Le rappel n’a pas pu être prévu. Réessayez.',
      watchTitle: 'Veille des modifications',
      watchBody:
        'Quand une étude modifie ses règles, Inclusion la vérifie à nouveau sur cet appareil. Vous recevez un avis seulement si une étude enregistrée ou qui pourrait vous convenir change de groupe. L’avis dit seulement « Inclusion a une nouveauté ».',
      watchToggle: 'Me prévenir quand une étude que je suis change',
      lockScreen: 'Les avis n’affichent jamais de détail médical sur l’écran verrouillé.',
      allow: 'Autoriser les notifications',
      denied: 'Les notifications sont désactivées pour Inclusion dans Réglages.',
    },
    amend: {
      changedOn: 'Cette étude a modifié ses critères le {date}.',
      changed: 'Cette étude a modifié ses critères.',
      added: 'Nouvelle règle',
      removed: 'Règle retirée',
      changedRule: 'Règle modifiée',
      before: 'Avant : « {text} »',
      after: 'Maintenant : « {text} »',
      groupChanged: 'Votre groupe a changé : {from} → {to}.',
      groupSame: 'Votre groupe n’a pas changé : {group}.',
      groupNew: 'Nouveau pour vous : {group}.',
      sites: '{count} centres recrutent de nouveau ou ont été ajoutés.',
      homeTitle: 'Des études que vous suivez ont changé',
      homeBody: 'Avec la dernière liste d’essais, ces études ont changé de groupe pour vous :',
      gone: 'Plus dans la liste',
      shift: '{from} → {to}',
    },
    families: {
      row: '{label} : {count} études semblables',
      unnamed: '{count} études semblables',
      show: 'Afficher les études semblables',
      hide: 'Masquer les études semblables',
    },
    trial: {
      sitesClosed: '{count} autres centres ne recrutent pas encore ou sont fermés.',
    },
    config: {
      off: 'Cette fonction est désactivée pour l’instant.',
      updateTitle: 'Veuillez mettre à jour Inclusion',
      updateBody:
        'Cette version ne peut plus être utilisée. Mettez Inclusion à jour depuis l’App Store pour continuer à vérifier les essais en toute sécurité.',
      updateButton: 'Ouvrir l’App Store',
    },
    telemetry: {
      title: 'Compteurs anonymes',
      usage: 'Partager des compteurs d’utilisation anonymes',
      usageBody:
        'Compte par où est passée chaque vérification par l’IA (cet appareil, sauvegarde dans le cloud ou règles seules), combien de temps elle a pris, et pourquoi. Jamais vos informations, vos questions, vos essais ni votre lieu.',
      impact: 'Compter mes vérifications dans les totaux publics',
      impactBody:
        'Ajoute un aux compteurs publics : vérifications lancées, résumés partagés et contacts avec des études. Aucune maladie, aucun essai et aucun lieu.',
      demo: 'La démo n’ajoute jamais rien aux totaux publics.',
    },
    reportCard: {
      nav: 'Bulletin des modèles',
      title: 'L’IA est-elle d’accord avec les experts ?',
      lede: 'Mesuré sur {size} questions annotées par des experts ({benchmark}). Seuls les résultats publiés sont affichés.',
      notMeasured: 'Pas encore mesuré',
      agreement: 'D’accord avec les experts : {value}',
      unsafe: 'Erreur qui pourrait induire en erreur : {value}',
      unknownRate: 'Question laissée ouverte : {value}',
      measured: 'Mesuré sur {n} questions, {date}.',
      thisDevice: 'Cet appareil',
      missing: 'Le bulletin n’est pas dans cette version.',
      backends: {
        'apple-foundation-models': 'Apple Intelligence (iPhone, iPad, Mac)',
        'gemini-nano-android': 'Gemini Nano (Android)',
        'gemini-nano-web': 'Gemini Nano (Chrome)',
        'cloud-judge': 'Sauvegarde privée dans le cloud (Gemini)',
        'rules-only': 'Règles seules, sans IA',
      },
    },
    pdf: {
      share: 'Partager le résumé en PDF',
      failed: 'Le PDF n’a pas pu être créé. Réessayez.',
      page: 'Page {n} sur {total}',
      rules: 'Règles : {pass} conviennent · {open} inconnues · {fail} ne conviennent pas',
      site: 'Centre recruteur le plus proche : {site}',
      sites: 'Centres qui recrutent : {count}',
      disagree: 'Dossiers en désaccord',
      calendarLine: '{title} ({id}) : possible à partir du {date}',
      stale: 'Fiche mise à jour le {date} : appelez avant de vous déplacer.',
    },
    export: {
      title: 'Importer un export d’Apple Santé',
      body: 'Dans l’app Santé, touchez votre photo, puis « Exporter toutes les données de santé ». Choisissez ici le fichier export.zip, ou le dossier clinical-records qu’il contient. Seuls les dossiers médicaux sont lus, sur cet appareil.',
      zip: 'Choisir export.zip',
      folder: 'Choisir un dossier',
      NOT_EXPORT:
        'Ce n’est pas un export d’Apple Santé. Choisissez le fichier export.zip ou son dossier clinical-records.',
      TOO_LARGE: 'Cet export est trop volumineux pour être lu sur cet appareil.',
    },
    contradiction: {
      question: 'Mes dossiers ne sont pas d’accord sur {fact} : quel résultat est le bon ?',
      suggested: 'Biopsie la plus récente : suggérée',
      newest: 'La plus récente',
      line: '{source}, {date}',
    },
    night: {
      theme: 'Nuit (faible lumière)',
      body: 'Sombre, aux couleurs douces et sans animation, pour lire tard le soir.',
    },
    resume: {
      paused:
        'La vérification s’est mise en pause. Elle reprend là où elle s’est arrêtée quand vous revenez.',
    },
    qa: {
      unavailable:
        'Il faut l’IA de cet appareil, et elle n’est pas encore prête. Vous pouvez quand même lire chaque règle sur cette page.',
    },
    purposes: {
      ROUTING_TELEMETRY: 'Compteurs d’utilisation anonymes (aucune donnée personnelle)',
      IMPACT_COUNT: 'Totaux publics : un de plus (aucune donnée personnelle)',
      PUSH_REGISTRATION: 'Alertes de liste d’essais (identiques pour tous)',
    },
    infoPlist: {
      NSCameraUsageDescription:
        'Inclusion utilise l’appareil photo pour lire un compte rendu médical sur cet appareil. La photo n’est jamais enregistrée ni envoyée.',
        'Inclusion utilise l’appareil photo pour scanner le code d’association d’un cercle familial. Rien de ce qu’il voit n’est envoyé.',
      NSFaceIDUsageDescription:
        'Inclusion utilise Face ID pour verrouiller vos informations de santé sur cet appareil.',
      NSHealthShareUsageDescription:
        'Inclusion lit vos dossiers médicaux sur cet appareil pour voir quels essais cliniques pourraient vous convenir. Rien n’est envoyé.',
      NSHealthClinicalHealthRecordsShareUsageDescription:
        'Inclusion lit vos dossiers médicaux sur cet appareil pour voir quels essais cliniques pourraient vous convenir. Rien n’est envoyé.',
    },
  },
};
