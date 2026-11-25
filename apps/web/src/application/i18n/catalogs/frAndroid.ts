// French: the Android app's own screens and system surfaces (see enAndroid.ts).

export const frAndroid = {
  android: {
    capabilityRulesHint:
      'Ce téléphone ne peut pas faire tourner l’IA sur l’appareil pour le moment. Les règles vérifient quand même chaque essai ; certaines questions restent ouvertes.',
    capabilityLabel: 'Où les questions sur les essais sont traitées : {state}',
    off: 'Cette fonction est désactivée pour le moment.',
    update: {
      title: 'Veuillez mettre à jour Inclusion',
      body: 'Cette version d’Inclusion est trop ancienne pour vérifier les essais en toute sécurité. Mettez-la à jour depuis Google Play pour continuer. Vos données restent sur cet appareil.',
      button: 'Ouvrir Google Play',
    },
    screening: {
      preparing: 'Préparation de l’IA sur cet appareil…',
      retrying: 'L’IA sur cet appareil est occupée. Nouvel essai dans un instant…',
      pausedBusy:
        'L’IA sur cet appareil est restée occupée, la vérification est donc en pause. Elle reprend toute seule dans une minute. Vos progrès sont enregistrés.',
      pausedQuota:
        'L’IA sur cet appareil a atteint sa limite pour le moment, la vérification est donc en pause. Elle reprendra plus tard toute seule. Vos progrès sont enregistrés.',
      pausedBattery:
        'La vérification est en pause pour économiser la batterie. Elle reprendra plus tard toute seule. Vos progrès sont enregistrés.',
      pausedBackground:
        'La vérification s’est mise en pause pendant qu’Inclusion était en arrière-plan. Elle reprend quand vous revenez.',
      resume: 'Continuer la vérification',
      resumed: 'Reprise là où la vérification s’était arrêtée.',
    },
    notify: {
      title: 'Inclusion',
      publicText: 'Inclusion a une nouveauté',
      progress: 'Vérification des essais sur cet appareil : {done} sur {total}',
      working: 'Vérification des essais sur cet appareil…',
      paused: 'Vérification en pause. Ouvrez Inclusion pour continuer.',
      stop: 'Arrêter',
      reminder: 'Une étude qui vous intéresse pourrait être possible à partir de demain.',
      channelUpdates: 'Nouveautés',
      channelUpdatesBody:
        'Quand quelque chose change dans les études que vous suivez. Jamais aucun détail de santé.',
      channelReminders: 'Rappels',
      channelRemindersBody:
        'Les rappels que vous avez réglés pour des dates dans « Prochainement ».',
      channelWork: 'Vérification des essais',
      channelWorkBody:
        'Affiche la progression pendant que les essais sont vérifiés sur cet appareil.',
      askTitle: 'Autoriser des notifications discrètes ?',
      askBody:
        'Inclusion peut vous prévenir quand quelque chose change. L’écran de verrouillage affiche seulement « Inclusion a une nouveauté », jamais rien sur votre santé.',
      allow: 'Autoriser',
      later: 'Plus tard',
      denied:
        'Les notifications d’Inclusion sont désactivées. Vous pouvez les activer dans les réglages de votre téléphone.',
    },
    resultsCheck: {
      connected:
        'Portail connecté. Plusieurs fois par jour, et chaque fois que vous vérifiez, ce téléphone lui demande les nouveaux résultats.',
    },
    watch: {
      title: 'Veille des modifications',
      body: 'Quand une nouvelle liste d’essais paraît, ce téléphone revérifie vos essais, sur l’appareil. Le serveur ne sait jamais quelles études vous suivez. Si une étude enregistrée ou possible change, vous recevez une notification discrète.',
      label: 'Surveiller les changements de mes essais',
      changedOn: 'Cette étude a modifié ses critères le {date}.',
      changedRecently: 'Cette étude a modifié ses critères dans la dernière liste d’essais.',
      changesTitle: 'Ce qui a changé',
      ADDED: 'Nouvelle règle',
      REMOVED: 'Règle retirée',
      CHANGED: 'Règle modifiée',
      before: 'Avant',
      after: 'Maintenant',
      sitesChanged: 'Centres de recrutement ajoutés ou rouverts : {count}',
      groupChanged: 'Votre résultat est passé de « {from} » à « {to} ».',
      groupSame: 'Votre résultat n’a pas changé : « {group} ».',
      groupNew: 'Cette étude est nouvelle dans la liste d’essais.',
      homeTitle: 'Études qui ont modifié leurs critères',
      homeBody: 'Ces études enregistrées ou possibles ont changé dans la dernière liste d’essais :',
    },
    reminder: {
      set: 'Me le rappeler',
      on: 'Rappel prévu la veille du {date}',
      cancel: 'Annuler le rappel',
    },
    lock: {
      title: 'Verrouiller Inclusion',
      body: 'Demander votre empreinte, votre visage ou le verrouillage de l’écran à l’ouverture d’Inclusion, et après une minute d’absence.',
      label: 'Verrouiller avec l’empreinte ou le verrouillage de l’écran',
      unavailable: 'Configurez d’abord un verrouillage d’écran sur ce téléphone.',
      lockedTitle: 'Inclusion est verrouillé',
      lockedBody: 'Vos données sont chiffrées sur cet appareil.',
      unlock: 'Déverrouiller',
      promptTitle: 'Déverrouiller Inclusion',
      promptSubtitle: 'Vos données restent sur cet appareil.',
    },
    snap: {
      camera: 'Prendre une photo',
      gallery: 'Choisir une photo',
      reading: 'Lecture de la photo sur cet appareil…',
      foundTitle: 'Trouvé sur cette page',
      foundLine: '{fact} : « {quote} »',
      imageLabel: 'Votre photo, avec les mots d’où vient chaque donnée marqués',
      notMarked: 'Lu sur la page, mais son emplacement exact n’a pas pu être marqué.',
      notSaved: 'La photo reste sur cet appareil et est supprimée quand vous quittez cet écran.',
      errors: {
        IMAGE_UNREADABLE: 'Cette photo n’a pas pu être ouverte. Essayez une autre photo.',
        NO_TEXT:
          'Nous n’avons trouvé aucun texte sur cette photo. Reprenez-la avec une bonne lumière, bien à plat et nette.',
        MODEL_UNAVAILABLE:
          'Report Snap a besoin de l’IA sur cet appareil. Configurez-la sur la page Confidentialité, ou collez plutôt le texte du compte rendu.',
        MODEL_FAILED:
          'L’IA sur cet appareil n’a pas pu lire cette photo. Réessayez, ou collez plutôt le texte du compte rendu.',
        NOTHING_FOUND:
          'Nous avons lu la page mais n’y avons trouvé aucune donnée utile aux essais. Vous pouvez ajouter des données à la main.',
        NOT_GROUNDED:
          'L’IA a proposé des données, mais nous n’avons pas retrouvé ses mots sur la photo, donc rien n’a été ajouté. Essayez une photo plus nette.',
        DEMO_ONLY: 'Dans la démo, seuls des patients fictifs peuvent être utilisés.',
      },
    },
    facts: {
      ageRecent: 'Mesuré au cours du dernier mois.',
      ageMonths: 'Mesuré il y a environ {months} mois.',
      ageExplain:
        'La plupart des études refont ces examens lors de la sélection. Une ancienne valeur n’est pas un problème.',
      tooOld:
        'Cette valeur est trop ancienne pour certaines règles d’essais, qui restent donc ouvertes jusqu’à un examen plus récent. Cela ne vous exclut jamais.',
      latestBiopsy: 'Biopsie la plus récente',
      usedForNow: 'Utilisé pour le moment',
      sideBySide: 'Côte à côte',
    },
    brief: {
      pdf: 'Partager en PDF',
      pdfFailed: 'Le PDF n’a pas pu être créé. Essayez plutôt d’imprimer.',
      pdfPage: 'Page {n} sur {total}',
      conflictsTitle: 'Dossiers en désaccord',
      conflictQuestion:
        '{fact} : mes dossiers ne concordent pas ({values}). Quel résultat est le bon ?',
      sites: 'Centre de recrutement le plus proche : {site}',
      criteria: 'Règles vérifiées : {pass} · {open}',
      criteriaPassOne: '{count} convient',
      criteriaPassOther: '{count} conviennent',
      criteriaOpenOne: '{count} ouverte',
      criteriaOpenOther: '{count} ouvertes',
      possibleFrom: '{id} : possible à partir du {date}',
    },
    family: {
      row: '{label} : {n} études similaires',
      unlabeled: 'Études similaires',
      show: 'Afficher les {n} études',
      hide: 'Les masquer',
    },
    explain: {
      title: 'En termes simples',
      inclusion: 'L’étude n’accepte que les personnes pour qui ceci est vrai.',
      exclusion: 'L’étude n’accepte pas les personnes pour qui ceci est vrai.',
      PASS: 'Vos données confirmées correspondent à cette règle.',
      FAIL: 'Vos données confirmées ne correspondent pas à cette règle. C’est pourquoi cette étude « Ne correspond pas ».',
      OPEN: 'Nous ne pouvons pas encore le dire, donc cette règle reste ouverte. Une règle ouverte ne vous exclut jamais.',
      checks: 'Elle regarde : {facts}.',
    },
    qa: {
      unavailable:
        'Cela nécessite l’IA sur cet appareil, et ce téléphone ne l’a pas encore prête. Vous pouvez toujours lire chaque règle sur cette page.',
    },
    counts: {
      title: 'Comptages anonymes',
      body: 'Aidez à améliorer Inclusion sans rien partager sur vous. Ces comptages n’incluent jamais vos données, vos essais, vos questions ni des heures précises.',
      telemetry: 'Partager des comptages d’utilisation anonymes',
      telemetryHint:
        'Par quelle voie chaque vérification par IA est passée (sur cet appareil, dans la sauvegarde cloud ou règles seules), combien de temps elle a pris et pourquoi elle a basculé. Envoyé au plus une fois par vérification.',
      impact: 'Compter mes recherches dans les totaux publics',
      impactHint:
        'Ajoute 1 aux totaux publics quand vous vérifiez des essais, partagez un résumé ou contactez une étude. Désactivé sauf si vous l’activez.',
      demo: 'La démo n’ajoute jamais rien aux totaux publics.',
    },
    reportCard: {
      title: 'Bulletin des modèles',
      lede: 'À quelle fréquence chaque IA a été d’accord avec les réponses d’experts sur notre jeu de test ({benchmark}, {size} questions). Mesuré sur des cas de test, jamais sur vos données.',
      notMeasured: 'Pas encore mesuré',
      agreement: 'D’accord avec les experts : {value}',
      unsafe: 'Erreurs dangereuses : {value}',
      unknown: 'Réponses « inconnu » : {value}',
      measured: 'Mesuré le {date} sur {n} questions.',
      thisDevice: 'Cet appareil',
      backends: {
        'gemini-nano-web': 'Gemini Nano dans Chrome',
        'gemini-nano-android': 'Gemini Nano sur Android',
        'apple-foundation-models': 'Apple Foundation Models',
        'cloud-judge': 'Sauvegarde cloud',
        'rules-only': 'Règles seules',
      },
    },
    portal: {
      opening: 'Ouverture de la connexion à votre portail…',
      inBrowser:
        'Connectez-vous sur la page du portail, puis revenez ici. Rien n’est lu tant que vous n’avez pas donné votre accord.',
      errors: {
        CANCELLED:
          'La connexion a été fermée avant la fin : rien n’a été lu. Touchez le bouton pour réessayer.',
        DENIED:
          'Le portail n’a pas partagé vos dossiers, car l’accès n’a pas été autorisé. Réessayez et choisissez Autoriser.',
        EXPIRED:
          'La connexion a pris trop de temps, ou Inclusion a été fermée entre-temps. Veuillez réessayer.',
        OFFLINE:
          'Nous n’avons pas pu joindre le portail. Vérifiez votre connexion Internet et réessayez.',
        NO_BROWSER:
          'Ce téléphone n’a pas de navigateur pour ouvrir la connexion au portail. Activez ou installez un navigateur, puis réessayez.',
        FAILED:
          'Nous n’avons pas pu récupérer les dossiers du portail. Réessayez dans quelques minutes.',
        NOTHING_FOUND:
          'Le portail a envoyé vos dossiers, mais nous n’y avons trouvé aucune donnée utile pour les essais. Vous pouvez ajouter des données vous-même.',
        DEMO_ONLY:
          'Dans la démo, seul le portail de test avec des patients fictifs peut être utilisé.',
      },
    },
    purposes: {
      PUSH_TOPIC: 'Surveiller une nouvelle liste d’essais (la même pour tout le monde)',
      ROUTING_TELEMETRY: 'Comptages d’utilisation anonymes (rien sur vous)',
      IMPACT_COUNT: 'Comptage d’impact public (rien sur vous)',
    },
  },
};
