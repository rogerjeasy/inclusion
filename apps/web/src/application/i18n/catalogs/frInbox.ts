// French copy for Results Before the Call (translation of enInbox.ts). Never "éligible" (invariant I7).
import type { Translation } from '../translate';

export const frInbox = {
  inbox: {
    nav: 'Nouveaux résultats',
    eyebrow: 'Vos résultats avant l’appel',
    title: 'Vos nouveaux résultats',
    lede: 'Nouvelles valeurs d’analyses et nouveaux comptes rendus, lus sur cet appareil. Inclusion explique les mots et prépare vos questions. Elle ne dit jamais ce qu’un résultat signifie pour vous : c’est le rôle de votre équipe soignante.',
    portalLabel: 'Portail patient',
    check: 'Vérifier les nouveaux résultats',
    checkDemo: 'Vérifier le portail fictif',
    outcome: {
      new: 'De nouveaux résultats sont arrivés. Ils sont ci-dessous.',
      nothingNew: 'Rien de nouveau depuis la dernière fois.',
      backfillOne: 'Rien de nouveau. 1 valeur plus ancienne a été ajoutée à votre historique.',
      backfillOther:
        'Rien de nouveau. {count} valeurs plus anciennes ont été ajoutées à votre historique.',
      noSource: 'Connectez d’abord votre portail patient, ou importez un fichier.',
      reconnect:
        'Votre connexion au portail a expiré. Reconnectez-vous pour vérifier les nouveaux résultats.',
      notFhir:
        'Ce fichier n’est pas un dossier de santé FHIR. Exportez votre dossier au format FHIR (JSON) et réessayez.',
      demoOnly:
        'La démo utilise uniquement des résultats fictifs. Connectez-vous pour ajouter les vôtres.',
      disabled:
        'La lecture des photos est désactivée pour le moment. Veuillez réessayer plus tard.',
      notImage: 'Choisissez une photo au format JPEG ou PNG.',
      tooLarge: 'Cette photo est trop grande. Essayez-en une plus petite.',
      modelUnavailable:
        'Pour lire une photo, il faut le modèle sur l’appareil. Vous pouvez l’obtenir sur la page Confidentialité.',
      unreadable:
        'Inclusion n’a pas pu lire cette photo. Réessayez avec une bonne lumière, une page à la fois.',
      failed: 'Inclusion n’a pas pu joindre votre portail. Vérifiez votre connexion et réessayez.',
    },
    sources: {
      title: 'D’où viennent les nouveaux résultats',
      body: 'Votre portail les envoie directement sur cet appareil. Un fichier FHIR ou une photo d’un compte rendu papier fonctionne aussi.',
      connect: 'Connecter mon portail',
      connected:
        'Portail connecté. Inclusion lui demande les nouveaux résultats quand vous vérifiez.',
      file: 'Importer un fichier FHIR',
      photo: 'Photo d’un compte rendu papier',
      photoBody: 'Lue uniquement sur cet appareil. La photo n’est jamais enregistrée ni envoyée.',
      photoNeedsModel: 'Pour lire une photo, il faut le modèle sur l’appareil.',
      demo: 'Dans la démo, un portail fictif envoie de nouveaux résultats à chaque vérification.',
    },
    calm: {
      title: 'Comment voulez-vous voir les nouveaux résultats ?',
      body: 'Certaines personnes aiment voir leurs résultats tout de suite. D’autres préfèrent les apprendre d’abord par leur équipe soignante. Vous pouvez changer ce choix à tout moment.',
      afterCall: 'Me montrer les résultats seulement après l’appel de mon équipe',
      afterCallHint:
        'Les nouveaux résultats attendent ici. Inclusion vous le rappelle après {days} jours.',
      explain: 'Me montrer les résultats avec des explications',
      explainHint:
        'Les nouveaux résultats s’affichent tout de suite, avec des mots simples et des questions pour votre équipe.',
      current: 'Votre choix : {choice}',
      change: 'Modifier',
    },
    today: {
      none: 'Rien de nouveau depuis votre dernière visite.',
      newOne: '1 nouveau résultat à lire.',
      newOther: '{count} nouveaux résultats à lire.',
      open: 'Ouvrir les nouveaux résultats',
    },
    held: {
      title: 'Des résultats vous attendent',
      bodyOne:
        '1 nouveau résultat vous attend. Vous avez choisi de voir les résultats après l’appel de votre équipe.',
      bodyOther:
        '{count} nouveaux résultats vous attendent. Vous avez choisi de voir les résultats après l’appel de votre équipe.',
      called: 'Mon équipe a appelé : les afficher',
      later: 'Me le rappeler plus tard',
      reminder: 'Quelques jours ont passé. Votre équipe a-t-elle appelé ?',
    },
    notify: {
      title: 'Inclusion',
      body: 'Quelque chose vous attend dans Inclusion.',
    },
    empty: {
      title: 'Pas encore de nouveaux résultats',
      body: 'Quand votre portail a un nouveau résultat, vérifiez ici. Inclusion ne montre que ce qui est nouveau depuis la dernière fois.',
    },
    delivery: {
      from: 'De {source}, {date}',
      statusNew: 'Nouveau',
      statusSeen: 'Ouvert',
      statusAdded: 'Ajouté à vos informations',
      backfillOne: '1 valeur plus ancienne a aussi été ajoutée à votre historique.',
      backfillOther: '{count} valeurs plus anciennes ont aussi été ajoutées à votre historique.',
      droppedOne: '1 ligne de la photo n’a pas pu être vérifiée et a été écartée.',
      droppedOther: '{count} lignes de la photo n’ont pas pu être vérifiées et ont été écartées.',
    },
    labs: {
      title: 'Valeurs d’analyses',
      flag: {
        LOW: 'Sous les valeurs de référence du laboratoire',
        HIGH: 'Au-dessus des valeurs de référence du laboratoire',
        IN_RANGE: 'Dans les valeurs de référence du laboratoire',
        NO_RANGE: 'Pas de valeurs de référence envoyées par le laboratoire',
      },
      range: 'Valeurs de référence : de {low} à {high}',
      rangeLow: 'Valeurs de référence : {low} ou plus',
      rangeHigh: 'Valeurs de référence : jusqu’à {high}',
      change: {
        FIRST: 'C’est la première valeur de votre historique.',
        UP: 'En hausse par rapport à {from} le {date}.',
        DOWN: 'En baisse par rapport à {from} le {date}.',
        SAME: 'Identique à celle du {date}.',
        back: 'De nouveau dans les valeurs de référence du laboratoire.',
        out: 'Désormais hors des valeurs de référence du laboratoire.',
      },
      trendLabel: '{test} : vos valeurs au fil du temps',
      date: 'Date',
      value: 'Valeur',
    },
    reports: {
      title: 'Comptes rendus',
      badge: 'Lu uniquement sur cet appareil',
      changedTitle: 'Ce qui a changé depuis la dernière fois',
      changedHint: 'Recopié mot pour mot de votre compte rendu.',
      impression: 'Conclusion',
      comparison: 'Comparé avec',
      fullReport: 'Afficher le compte rendu complet',
      noReading:
        'Inclusion n’a pas trouvé les phrases de conclusion de ce compte rendu. Le compte rendu complet est ci-dessous.',
      droppedOne:
        '1 phrase a été écartée, car elle ne figurait pas mot pour mot dans le compte rendu.',
      droppedOther:
        '{count} phrases ont été écartées, car elles ne figuraient pas mot pour mot dans le compte rendu.',
    },
    questions: {
      title: 'Questions pour votre équipe soignante',
      hint: 'Prêtes pour votre prochain appel ou rendez-vous.',
      titleFor: 'Questions pour {name}',
    },
    doorNews: {
      one: '1 essai a changé avec vos nouveaux résultats',
      other: '{count} essais ont changé avec vos nouveaux résultats',
    },
    notMeaning:
      'Inclusion ne dit pas ce que cela signifie pour vous. Votre équipe soignante le fera.',
    add: 'Ajouter ces valeurs à mes informations',
    addHint:
      'Vos correspondances avec les essais se mettent à jour tout de suite, sur cet appareil.',
    addedNone: 'Valeurs ajoutées. Aucune règle d’essai n’a changé.',
    addedNoTrials:
      'Valeurs ajoutées. Vérifiez les essais pour voir leur effet sur vos correspondances.',
    doors: {
      leadBack: 'Votre {test} est revenu à {value}.',
      leadNow: 'Votre {test} est maintenant à {value}.',
      passOne: 'Les règles de {group} d’1 essai sont désormais remplies.',
      passOther: 'Les règles de {group} de {count} essais sont désormais remplies.',
      failOne: 'Les règles de {group} d’1 essai ne sont plus remplies.',
      failOther: 'Les règles de {group} de {count} essais ne sont plus remplies.',
      openedTitle: 'Essais qui se sont rapprochés',
      closedTitle: 'Essais qui se sont éloignés',
      viewTrials: 'Voir vos essais',
      groups: {
        BLOOD_COUNT: 'numération sanguine',
        KIDNEY: 'fonction rénale',
        LIVER: 'fonction hépatique',
        HEART: 'fonction cardiaque',
        TUMOR_MARKER: 'marqueurs tumoraux',
        IMAGING: 'imagerie',
        PATHOLOGY: 'anatomopathologie',
      },
    },
    explain: {
      ask: 'Qu’est-ce que le test {test} ?',
      title: 'À propos de ce test',
      cloud: 'Question publique, réponse dans le cloud',
      device: 'Réponse sur cet appareil',
      glossary: 'Tiré du glossaire intégré',
      hint: 'Seul le nom du test est demandé. Aucun de vos résultats n’est envoyé.',
      loading: 'Recherche en cours…',
      disclaimer: 'Information générale, qui ne porte pas sur votre résultat.',
    },
    q: {
      whatChanged:
        'Mon compte rendu dit : « {quote} » Pouvez-vous m’expliquer ce que cela signifie pour moi ?',
      compareLast: 'Comment ce compte rendu se compare-t-il au précédent ?',
      term: 'Que veut dire « {term} » dans mon compte rendu ?',
      nextSteps:
        'Ce compte rendu change-t-il mon plan de traitement ou la date de mon prochain examen d’imagerie ?',
      trials:
        'Ce compte rendu pourrait-il changer les essais cliniques auxquels je pourrais participer ?',
      labOutside:
        'Mon {test} est hors des valeurs de référence du laboratoire. Qu’est-ce que cela signifie pour mon prochain traitement ?',
      labChange: 'Mon {test} est passé de {from} à {to}. Comment interprétez-vous ce changement ?',
      labTrials:
        'Mes nouveaux résultats changent-ils les essais cliniques auxquels je pourrais participer ?',
    },
    agenda: {
      held: 'Interrogez votre équipe soignante sur vos nouveaux résultats ({count}) que vous avez choisi d’apprendre d’abord par elle.',
      unread:
        'Posez des questions sur votre compte rendu du {date} : Inclusion n’a pas trouvé sa conclusion.',
      doorsClosed:
        'Demandez comment vos nouveaux résultats influencent les essais : {count} se sont éloignés.',
      doorsOpened:
        'Posez des questions sur les essais que vos nouveaux résultats ont rapprochés : {count}.',
    },
  },
  resultsTests: {
    anc: {
      name: 'Polynucléaires neutrophiles (PNN)',
      body: 'Les neutrophiles sont des globules blancs qui combattent les infections. Les PNN indiquent combien il y en a dans votre sang. Certains traitements du cancer les font baisser pendant un temps, c’est pourquoi l’équipe soignante les vérifie avant chaque traitement.',
    },
    platelets: {
      name: 'Numération des plaquettes',
      body: 'Les plaquettes sont de petites cellules du sang qui aident le sang à coaguler et à arrêter les saignements. Certains traitements du cancer en font baisser le nombre pendant un temps, c’est pourquoi on le vérifie souvent.',
    },
    hemoglobin: {
      name: 'Hémoglobine',
      body: 'L’hémoglobine est la protéine des globules rouges qui transporte l’oxygène dans tout le corps. Un taux bas s’appelle une anémie et peut fatiguer.',
    },
    wbc: {
      name: 'Numération des globules blancs (leucocytes)',
      body: 'Les globules blancs aident le corps à combattre les infections. Ce test les compte tous ensemble. Les PNN comptent un seul type : les neutrophiles.',
    },
    creatinine_clearance: {
      name: 'Clairance de la créatinine',
      body: 'Ce test montre à quel point vos reins éliminent bien un déchet appelé créatinine de votre sang. L’équipe soignante l’utilise pour choisir des doses sûres de certains médicaments.',
    },
    egfr_kidney: {
      name: 'Débit de filtration glomérulaire estimé (DFGe)',
      body: 'Le DFGe estime à quel point vos reins filtrent bien votre sang. Il est calculé à partir d’une prise de sang pour la créatinine, avec votre âge et votre sexe.',
    },
    creatinine: {
      name: 'Créatinine sanguine',
      body: 'La créatinine est un déchet produit par les muscles et éliminé par les reins. Son taux dans le sang aide à montrer comment fonctionnent les reins.',
    },
    bilirubin: {
      name: 'Bilirubine totale',
      body: 'La bilirubine est une substance jaune produite quand les vieux globules rouges se dégradent. Le foie l’élimine, donc ce test aide à montrer comment fonctionne le foie.',
    },
    ast: {
      name: 'ASAT (aspartate aminotransférase)',
      body: 'L’ASAT est une enzyme présente surtout dans le foie. Quand les cellules du foie sont irritées, une plus grande quantité passe dans le sang. Elle fait partie du bilan hépatique habituel.',
    },
    alt: {
      name: 'ALAT (alanine aminotransférase)',
      body: 'L’ALAT est une enzyme présente surtout dans le foie. Quand les cellules du foie sont irritées, une plus grande quantité passe dans le sang. Elle fait partie du bilan hépatique habituel.',
    },
    lvef: {
      name: 'Fraction d’éjection du ventricule gauche (FEVG)',
      body: 'La FEVG est la part du sang que la principale cavité de pompage du cœur expulse à chaque battement. On la mesure par une échographie du cœur ou un examen d’imagerie, souvent avant et pendant certains traitements.',
    },
    cea: {
      name: 'ACE (antigène carcino-embryonnaire)',
      body: 'L’ACE est une protéine produite par certains cancers. L’équipe soignante peut la mesurer dans le sang au fil du temps pour aider à suivre certains cancers. Une seule valeur en dit peu à elle seule, et d’autres facteurs peuvent la modifier.',
    },
    ca153: {
      name: 'CA 15-3',
      body: 'Le CA 15-3 est une protéine produite par certains cancers du sein. L’équipe soignante peut le mesurer au fil du temps, avec les examens d’imagerie et les examens cliniques. D’autres facteurs peuvent aussi le modifier.',
    },
    ca2729: {
      name: 'CA 27.29',
      body: 'Le CA 27.29 est une protéine produite par certains cancers du sein. Comme le CA 15-3, l’équipe soignante peut le suivre au fil du temps avec les examens d’imagerie et les examens cliniques.',
    },
    ct: {
      name: 'Scanner (TDM)',
      body: 'Un scanner utilise des rayons X et un ordinateur pour faire des images détaillées de l’intérieur du corps. Un radiologue lit les images et rédige le compte rendu.',
    },
    mri: {
      name: 'IRM',
      body: 'Une IRM utilise un aimant puissant et des ondes radio, et non des rayons X, pour faire des images détaillées, souvent du cerveau, de la colonne vertébrale ou du foie.',
    },
    pet: {
      name: 'TEP (tomographie par émission de positons)',
      body: 'Une TEP utilise une petite quantité de sucre radioactif pour montrer où les cellules sont très actives. Elle est souvent faite en même temps qu’un scanner.',
    },
    pathology: {
      name: 'Compte rendu d’anatomopathologie',
      body: 'Un pathologiste examine au microscope un tissu prélevé lors d’une biopsie ou d’une chirurgie. Le compte rendu décrit les cellules et les résultats de tests spéciaux.',
    },
  },
  resultsGlossary: {
    terms: {
      nodule: {
        name: 'Nodule',
        body: 'Une petite tache ou boule arrondie vue sur un examen d’imagerie. Les nodules ont de nombreuses causes, et beaucoup ne sont pas un cancer. L’équipe soignante décide de ce qu’il faut faire.',
      },
      lesion: {
        name: 'Lésion',
        body: 'Toute zone de tissu qui paraît différente de la normale sur un examen d’imagerie ou au microscope. Le mot seul ne dit pas de quoi il s’agit.',
      },
      mass: {
        name: 'Masse',
        body: 'Une boule ou une grosseur vue sur un examen d’imagerie, en général plus grande qu’un nodule.',
      },
      lymphNode: {
        name: 'Ganglion lymphatique',
        body: 'Petits organes en forme de haricot qui font partie du système immunitaire. Les comptes rendus disent souvent s’ils paraissent augmentés de volume.',
      },
      effusion: {
        name: 'Épanchement',
        body: 'Du liquide en trop dans un espace du corps, par exemple autour des poumons (épanchement pleural).',
      },
      sclerotic: {
        name: 'Condensant (sclérotique)',
        body: 'Décrit une zone d’os qui paraît plus dense ou plus blanche que d’habitude sur un examen d’imagerie.',
      },
      lytic: {
        name: 'Lytique',
        body: 'Décrit une zone d’os qui paraît plus mince ou plus sombre que d’habitude sur un examen d’imagerie.',
      },
      enhancing: {
        name: 'Rehaussement',
        body: 'Une zone qui paraît plus claire après l’injection d’un produit de contraste pendant l’examen.',
      },
      opacity: {
        name: 'Opacité',
        body: 'Une zone floue ou blanche sur une image des poumons. Elle a de nombreuses causes possibles.',
      },
      characterize: {
        name: 'Trop petit pour être caractérisé',
        body: 'La tache est trop petite pour que le radiologue puisse dire ce que c’est d’après cet examen.',
      },
      impression: {
        name: 'Conclusion',
        body: 'Le résumé du radiologue à la fin d’un compte rendu : les points principaux.',
      },
      comparison: {
        name: 'Comparaison',
        body: 'L’examen précédent que le radiologue a regardé, pour voir ce qui a changé.',
      },
      intracranial: {
        name: 'Intracrânien',
        body: 'À l’intérieur du crâne, dans le cerveau ou autour.',
      },
      lobe: {
        name: 'Lobe',
        body: 'Une partie d’un organe. Le poumon droit a trois lobes et le poumon gauche en a deux.',
      },
    },
  },
} satisfies Translation;
