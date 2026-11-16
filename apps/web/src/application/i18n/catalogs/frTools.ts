// French copy for the planning tools (translation of enTools.ts). Never "éligible" (invariant I7).
import type { Translation } from '../translate';

export const frTools = {
  pressure: {
    nav: 'Carte des critères bloquants',
    eyebrow: 'Données ouvertes',
    title: 'Quelles règles des essais écartent des patients',
    lede: 'Des règles strictes tiennent beaucoup de personnes à l’écart des essais. Avec leur accord, des appareils Inclusion partagent un mot sur le type de règle qui les a le plus bloquées. Chaque mot est brouillé : aucun rapport isolé ne permet de savoir quoi que ce soit sur une personne.',
    howTitle: 'Comment votre vie privée est protégée',
    how1: 'Seules les personnes qui l’activent participent. La démo ne le fait jamais.',
    how2: 'Après une vérification, l’appareil choisit le type de règle qui a bloqué le plus d’essais, par exemple « les traitements déjà reçus ».',
    how3: 'Avant l’envoi, l’appareil remplace généralement ce mot par un mot au hasard. Un rapport isolé n’est vrai que dans environ {p} % des cas.',
    how4: 'Le serveur ne garde que des totaux, et le brouillage est retiré par le calcul. Les petits nombres sont masqués.',
    how5: 'Au plus un rapport par semaine. Rien d’autre n’est envoyé : ni diagnostic, ni essai, ni lieu.',
    chartTitle: 'Ce qui a le plus bloqué les gens',
    reports: 'Rapports reçus jusqu’ici : {count}',
    notEnough:
      'Il n’y a pas encore assez de rapports pour afficher quoi que ce soit en toute sécurité. La carte apparaît après {min} rapports.',
    unavailable:
      'Impossible de charger la carte pour le moment. Vérifiez votre connexion et réessayez.',
    share: 'Environ {share} % des personnes (estimation)',
    suppressed: 'Masqué car les nombres sont trop petits : {count} types de règles.',
    method:
      'Méthode : réponse aléatoire sur {k} catégories avec ε = ln 4, puis totaux corrigés du brouillage. Le code est ouvert.',
    optTitle: 'Aidez à élargir l’accès aux essais',
    optBody:
      'Après une vérification, partagez un mot brouillé sur le type de règle qui vous a le plus bloqué (au plus une fois par semaine). Ensemble, ces mots montrent aux promoteurs quelles règles écartent de vrais patients.',
    optLabel: 'Partager un mot brouillé après une vérification',
    optDemo: 'La démo ne partage jamais rien.',
    lastSent: 'Dernier partage le {date}.',
    seeMap: 'Voir la Carte des critères bloquants',
    back: 'Retour à Inclusion',
    categories: {
      PRIOR_TREATMENT: 'Traitements déjà reçus',
      TIME_SINCE_TREATMENT: 'Délai d’attente depuis un traitement',
      BRAIN_METASTASES: 'Cancer qui s’est propagé au cerveau',
      PERFORMANCE_STATUS: 'Niveau d’activité de la personne (ECOG)',
      BLOOD_COUNTS: 'Numérations sanguines',
      ORGAN_FUNCTION: 'Examens du cœur, des reins ou du foie',
      BIOMARKER: 'Marqueurs de la tumeur, comme HER2 ou EGFR',
      STAGE_OR_TYPE: 'Type ou stade du cancer',
      OTHER_CONDITIONS: 'Autres problèmes de santé',
      AGE_OR_SEX: 'Âge ou sexe',
    },
  },
  interview: {
    eyebrow: 'Questions guidées',
    title: 'Parlez-nous de votre cancer',
    lede: 'Pas de dossier ? Répondez plutôt à de courtes questions. Choisissez une réponse ou écrivez-la avec vos propres mots. Passez ce que vous ne savez pas : cela deviendra une question pour votre équipe soignante.',
    cardTitle: 'Pas de dossier ? Répondez à des questions',
    cardBody: 'Environ 15 courtes questions, une à la fois. Tout reste sur cet appareil.',
    start: 'Commencer les questions',
    progress: 'Question {n} sur {total}',
    known: 'Vous avez déjà confirmé : {value}',
    keep: 'Garder et continuer',
    save: 'Enregistrer et continuer',
    skip: 'Je ne sais pas',
    back: 'Question précédente',
    ownWords: 'Ou répondez avec vos propres mots',
    ownWordsHint:
      'Par exemple : « Mon compte rendu indique HER2 1+. » L’IA de cet appareil le lit. Vos mots ne quittent jamais cet appareil.',
    read: 'Lire ma réponse',
    understood: 'Nous avons compris : {value}',
    basedOn: 'D’après vos mots : « {quote} »',
    confirm: 'Oui, c’est exact',
    notRight: 'Non, je vais choisir',
    notUnderstood:
      'Nous n’avons pas trouvé de réponse claire dans vos mots. Choisissez une réponse ci-dessus, ou « Je ne sais pas ».',
    noModel:
      'Pour écrire une réponse, il faut l’IA de cet appareil. Vous pouvez quand même choisir une réponse ci-dessus.',
    demoHint: 'Démo : répondez pour le patient fictif, pas pour vous-même.',
    doneTitle: 'Voilà toutes les questions. Merci.',
    doneBody:
      'Vos réponses sont enregistrées sur cet appareil comme des données confirmées. Vous pouvez en modifier chacune dans Vos données. Les questions passées deviennent des questions pour votre équipe soignante.',
    answered: 'Réponses données maintenant : {count}',
    toFacts: 'Revoir vos données',
    toResults: 'Vérifier les essais',
    restart: 'Reprendre les questions depuis le début',
    q: {
      primary_cancer: 'Quel type de cancer avez-vous ?',
      age_years: 'Quel âge avez-vous ?',
      sex_at_birth: 'Quel sexe vous a été attribué à la naissance ?',
      pregnancy_status: 'Êtes-vous enceinte ?',
      stage: 'À quel stade est le cancer ?',
      histology: 'Quel type de cellules cancéreuses votre compte rendu indique-t-il ?',
      brain_mets_status: 'Le cancer s’est-il propagé au cerveau ?',
      measurable_disease: 'Le cancer peut-il être mesuré sur les examens d’imagerie ?',
      er_status: 'Le cancer est-il positif aux récepteurs des œstrogènes (RE) ?',
      pr_status: 'Le cancer est-il positif aux récepteurs de la progestérone (RP) ?',
      her2_status: 'Quel est le résultat de HER2 ?',
      germline_brca: 'Avez-vous une mutation BRCA héréditaire ?',
      egfr_status: 'Le cancer a-t-il une mutation de EGFR ?',
      alk_status: 'Le cancer a-t-il une altération de ALK ?',
      pdl1_tps_percent: 'Quel est votre score PD-L1 (TPS), en pourcentage ?',
      prior_lines_metastatic:
        'Combien de plans de traitement avez-vous eus depuis que le cancer s’est propagé ?',
      prior_therapy_classes: 'Quels types de traitement contre le cancer avez-vous reçus ?',
      last_systemic_therapy_date:
        'Quand avez-vous reçu votre dernier médicament contre le cancer ?',
      ecog: 'Quelle phrase décrit le mieux votre vie de tous les jours ?',
      conditions: 'Avez-vous l’un de ces autres problèmes de santé ?',
      allergies: 'Êtes-vous allergique à l’un de ces produits ?',
    },
    help: {
      primary_cancer:
        'Pour l’instant, Inclusion couvre le cancer du sein et le cancer du poumon non à petites cellules.',
      age_years: 'Les essais indiquent une tranche d’âge.',
      sex_at_birth: 'Certains essais n’acceptent qu’un seul sexe.',
      pregnancy_status:
        'La plupart des essais sur le cancer ne peuvent pas inclure les femmes enceintes.',
      stage:
        'Les notes de votre médecin ou votre compte rendu d’anatomopathologie donnent en général le stade, par exemple « stade IV ».',
      histology:
        'Cherchez des mots comme « canalaire », « lobulaire » ou « adénocarcinome » dans votre compte rendu d’anatomopathologie.',
      brain_mets_status:
        'Les essais demandent souvent si l’atteinte du cerveau a été traitée et si elle est stable.',
      measurable_disease:
        'Votre oncologue peut vous dire si une tumeur peut être mesurée sur les examens d’imagerie.',
      er_status:
        'Votre compte rendu d’anatomopathologie donne les RE en pourcentage, ou comme positifs ou négatifs.',
      pr_status:
        'Votre compte rendu d’anatomopathologie donne les RP en pourcentage, ou comme positifs ou négatifs.',
      her2_status:
        'Votre compte rendu d’anatomopathologie donne HER2 sous la forme IHC 0, 1+, 2+ ou 3+, et parfois un résultat ISH.',
      germline_brca:
        'Ce résultat vient d’une prise de sang ou d’un test de salive sur les gènes héréditaires.',
      egfr_status:
        'Ce résultat vient d’un test de la tumeur ou d’une prise de sang (test de biomarqueurs ou test génomique).',
      alk_status:
        'Ce résultat vient d’un test de la tumeur (test de biomarqueurs ou test génomique).',
      pdl1_tps_percent:
        'Votre compte rendu d’anatomopathologie peut donner PD-L1 en pourcentage, appelé TPS.',
      prior_lines_metastatic:
        'Comptez chaque plan de traitement différent depuis que le cancer s’est propagé. Si vous n’êtes pas sûr, choisissez « Je ne sais pas ».',
      prior_therapy_classes:
        'Choisissez tous les types que vous avez reçus, puis dites si la liste est complète.',
      last_systemic_therapy_date:
        'Le jour de votre dernière chimiothérapie, de votre dernier comprimé ou de votre dernière perfusion contre le cancer.',
      ecog: 'Les médecins appellent cela le score ECOG. Il aide les essais à savoir à quel point vous êtes actif.',
      conditions: 'Choisissez tout ce qui vous concerne, puis dites si la liste est complète.',
      allergies: 'Choisissez tout ce qui vous concerne, puis dites si la liste est complète.',
    },
    ecog0: 'Je peux faire tout ce que je faisais avant le cancer.',
    ecog1:
      'Je peux faire un travail léger, comme le ménage ou un travail de bureau, mais pas d’effort physique intense.',
    ecog2:
      'Je peux m’occuper de moi et je suis debout plus de la moitié de la journée, mais je ne peux pas travailler.',
    ecog3:
      'Je ne peux m’occuper de moi qu’en partie, et je suis au lit ou dans un fauteuil plus de la moitié de la journée.',
    ecog4:
      'Je ne peux pas m’occuper de moi, et je suis au lit ou dans un fauteuil toute la journée.',
  },
  qa: {
    title: 'Poser une question sur cet essai',
    lede: 'Posez une question sur cet essai. L’IA de cet appareil répond uniquement à partir de la fiche publique de l’essai et montre les phrases utilisées. Votre question ne quitte jamais cet appareil.',
    label: 'Votre question',
    hint: 'Par exemple : à quelle fréquence sont les visites ?',
    examples: 'Essayez l’une de celles-ci :',
    exampleVisits: 'À quelle fréquence sont les visites ?',
    examplePlacebo: 'Y a-t-il un placebo ?',
    exampleBiopsy: 'Faut-il une nouvelle biopsie ?',
    ask: 'Demander',
    unavailable:
      'Il faut l’IA sur cet appareil, et ce navigateur ne l’a pas encore. Vous pouvez quand même lire chaque règle de cette page.',
    checkModel: 'Vérifier cet appareil dans la page Confidentialité',
    notFound:
      'La fiche de l’essai ne répond pas à cette question. L’équipe de l’essai le peut : ses coordonnées sont sur cette page.',
    answerLabel: 'Réponse de l’IA de cet appareil',
    sources: 'D’après ces phrases de la fiche :',
    caution:
      'Une IA peut se tromper. Lisez les phrases utilisées et vérifiez auprès de l’équipe de l’essai.',
    kinds: {
      SUMMARY: 'Résumé',
      INCLUSION: 'Qui peut participer',
      EXCLUSION: 'Qui ne peut pas participer',
      QUESTION: 'Règle',
      BURDEN: 'Ce que l’essai demande',
      SITES: 'Centres',
    },
  },
  browse: {
    nav: 'Tous les essais',
    eyebrow: 'Tous les essais',
    title: 'Parcourir tous les essais',
    lede: 'Parcourez tous les essais présents sur cet appareil avant d’ajouter vos dossiers. Vos recherches et vos filtres restent sur cet appareil.',
    search: 'Rechercher',
    searchHint: 'Un médicament, un mot du titre, une ville ou un numéro NCT',
    cancer: 'Type de cancer',
    anyCancer: 'Tous les types de cancer',
    phase: 'Phase',
    anyPhase: 'Toutes les phases',
    distance: 'Distance',
    anywhere: 'Partout',
    withinKm: 'À moins de {km} km',
    noLocation: 'Ajoutez votre code postal (ZIP) pour filtrer et trier par distance.',
    setLocation: 'Ajouter votre code postal',
    burden: 'Ce que l’essai demande',
    noPlacebo: 'Pas de placebo (selon le registre)',
    noBiopsy: 'Pas de nouvelle biopsie (selon le registre)',
    sort: 'Ordre',
    sortUpdated: 'Mis à jour récemment',
    sortDistance: 'Les plus proches d’abord',
    sortPhase: 'Phase la plus avancée d’abord',
    count: 'Essais trouvés : {count}',
    of: 'Sur {total} essais présents sur cet appareil.',
    none: 'Aucun essai ne correspond à ces filtres. Essayez d’en retirer un.',
    reset: 'Effacer les filtres',
    more: 'Afficher {count} de plus',
    sites: 'Centres qui recrutent : {count}',
    stale: 'Pas mis à jour depuis plus d’un an',
    noTrials:
      'La liste des essais n’est pas encore sur cet appareil. Vérifiez votre connexion et revenez.',
    fromHome: 'Parcourir tous les essais',
  },
  compare: {
    nav: 'Enregistrés',
    eyebrow: 'Essais enregistrés',
    title: 'Enregistrés et côte à côte',
    lede: 'Gardez les essais dont vous voulez parler, et placez-en deux ou trois côte à côte. Tout reste sur cet appareil.',
    open: 'Comparer des essais',
    savedTitle: 'Essais enregistrés',
    savedEmpty:
      'Aucun essai enregistré pour l’instant. Ouvrez un essai et touchez « Enregistrer l’essai » pour le garder ici.',
    remove: 'Retirer {id} des essais enregistrés',
    pickTitle: 'Choisissez les essais à comparer',
    pickHelp:
      'Choisissez jusqu’à {max} essais. Les essais enregistrés viennent d’abord, puis vos résultats dans l’ordre.',
    pickFull: 'Vous en avez choisi {max}. Retirez-en un pour en ajouter un autre.',
    pickEmpty:
      'Vérifiez d’abord les essais ou enregistrez-en quelques-uns. Vous pourrez ensuite les comparer ici.',
    tableTitle: 'Côte à côte',
    needTwo: 'Choisissez au moins 2 essais pour les voir côte à côte.',
    caption: 'Comparaison de {count} essais',
    feature: 'À comparer',
    rowStatus: 'Votre résultat',
    rowPhase: 'Phase',
    rowDistance: 'Centre recruteur le plus proche',
    rowSites: 'Centres qui recrutent',
    rowRules: 'Règles vérifiées',
    rules: '{pass} conviennent · {open} ouvertes · {fail} ne conviennent pas',
    rowOpen: 'Données qui régleraient les règles ouvertes',
    openNone: 'Aucune',
    rowUpdated: 'Dernière mise à jour de la fiche',
    stale: 'Il y a plus d’un an. Appelez avant de vous déplacer.',
    notScreened: 'Pas encore vérifié',
    notStated: 'Non indiqué',
    details: 'Ouvrir l’essai',
    showMore: 'Afficher {count} de plus',
    showLess: 'Afficher moins',
  },
} satisfies Translation;
