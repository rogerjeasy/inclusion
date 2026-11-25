// French copy for Visit Loop (translation of enVisitLoop.ts). Never "éligible" (invariant I7).
import type { Translation } from '../translate';

export const frVisitLoop = {
  visitLoop: {
    nav: 'Rendez-vous',
    eyebrow: 'Boucle de consultation',
    title: 'Vos rendez-vous',
    lede: 'Arrivez avec les bonnes questions. Repartez avec vos options d’essais à jour. Tout reste sur cet appareil.',
    careTeamDecides:
      'Ce sont des questions à poser, pas des conseils. Votre équipe soignante décide.',
    summaryTitle: 'Compte rendu de consultation',
    upcomingTitle: 'Prochains rendez-vous',
    noVisits:
      'Aucun rendez-vous prévu. Ajoutez votre prochain rendez-vous pour préparer vos questions.',
    addTitle: 'Ajouter un rendez-vous',
    editTitle: 'Modifier ce rendez-vous',
    date: 'Date',
    time: 'Heure (facultatif)',
    clinician: 'Qui vous verrez (facultatif)',
    clinicianHint: 'Par exemple, Dr Patel',
    place: 'Où (facultatif)',
    placeHint: 'Clinique ou hôpital',
    save: 'Enregistrer le rendez-vous',
    cancel: 'Annuler',
    edit: 'Modifier',
    delete: 'Supprimer',
    addSample: 'Ajouter un rendez-vous fictif aujourd’hui',
    today: 'Aujourd’hui',
    visitAt: '{date} à {time}',
    errors: {
      DATE_INVALID: 'Saisissez la date du rendez-vous.',
      TIME_INVALID: 'Saisissez une heure comme 09:30, ou laissez vide.',
      TOO_LONG:
        'Raccourcissez les noms (120 caractères au plus), ou supprimez un ancien rendez-vous.',
    },
    reminderNote:
      'Le matin de chaque rendez-vous, Inclusion vous le rappelle. Le rappel ne dit jamais de quoi il s’agit.',
    ics: 'Ajouter mes rendez-vous à mon agenda',
    notifyTitle: 'Inclusion : un rappel pour aujourd’hui',
    notifyBody: 'Ouvrez Inclusion pour le voir.',
    notifyAsk: 'Me le rappeler par une notification',
    todayTitle: 'Votre rendez-vous est aujourd’hui',
    todayBody:
      'Vos questions sont prêtes ci-dessous. Emportez-les, ou partagez-les avec votre équipe soignante.',
    agendaTitle: 'Questions pour votre rendez-vous',
    agendaFor: 'Pour votre rendez-vous du {date}',
    agendaLede:
      'Classées sur cet appareil : l’urgent d’abord, puis les questions qui tranchent le plus d’essais, puis les résultats à discuter.',
    agendaEmpty:
      'Pas encore de questions. Vérifiez d’abord les essais : Inclusion trouve alors les informations qui trancheraient le plus d’essais.',
    print: 'Imprimer',
    share: 'Partager avec mon équipe soignante',
    shared: 'Lien chiffré prêt. Seule une personne ayant ce lien peut l’ouvrir, jusqu’au {date}.',
    copy: 'Copier le lien',
    copied: 'Lien copié',
    shareFailed: 'Le lien n’a pas pu être créé. Vérifiez votre connexion et réessayez.',
    answersHint:
      'Quand votre équipe soignante répond, vous approuvez chaque réponse une par une dans le résumé.',
    openBrief: 'Ouvrir le résumé',
    urgency: {
      '3': 'Appelez maintenant',
      '2': 'À aborder à cette visite',
      '1': 'À demander',
      '0': 'Bon à savoir',
    },
    agenda: {
      openIn:
        'Demandez votre r\u00e9sultat de {fact}. Il compte dans {count} essais \u00e0 discuter.',
      openInOne:
        'Demandez votre r\u00e9sultat de {fact}. Il compte dans {count} essai \u00e0 discuter.',
      unknown: 'Demandez votre résultat de {fact}. Il tranche {settles} essais.',
      unknownOne: 'Demandez votre résultat de {fact}. Il tranche {settles} essai.',
      doorAlert:
        'Commencer {drug} fermerait {count} essais encore ouverts pour vous aujourd’hui. Posez la question avant la première dose.',
      doorAlertOne:
        'Commencer {drug} fermerait {count} essai encore ouvert pour vous aujourd’hui. Posez la question avant la première dose.',
      calendar:
        '{nctId} pourrait s’ouvrir le {date}. Demandez si le calendrier de votre traitement compte.',
      nearRetest:
        'Une règle sur {fact} garde {nctId} fermé. Demandez si un nouveau test est prévu.',
      nearTime: 'Un délai sur {fact} garde {nctId} fermé. Demandez quand il pourrait s’ouvrir.',
    },
    afterTitle: 'Après votre rendez-vous',
    afterLede:
      'Prenez en photo le compte rendu imprimé, ou tapez vos notes. Il est lu sur cet appareil uniquement, et rien n’est enregistré avant que vous confirmiez chaque élément.',
    photo: 'Photo du compte rendu',
    photoHint:
      'JPEG ou PNG. Lu par le modèle sur l’appareil ; la photo ne quitte jamais cet appareil.',
    notes: 'Ou tapez vos notes',
    notesHint: 'Par exemple : Écho : FEVG 58 %. Plan : commencer la capécitabine.',
    read: 'Lire sur cet appareil',
    useSample: 'Utiliser le compte rendu fictif',
    sampleNote: 'Démo : ce compte rendu de consultation est fictif.',
    readErrors: {
      DEMO_ONLY: 'La démo ne lit que son compte rendu fictif. Connectez-vous pour lire le vôtre.',
      DISABLED: 'La lecture des photos est désactivée pour le moment. Tapez plutôt vos notes.',
      EMPTY: 'Ajoutez d’abord une photo ou tapez vos notes.',
      NOT_AN_IMAGE: 'Choisissez une photo JPEG ou PNG.',
      TOO_LARGE: 'Cette photo est trop grande. Prenez-en une plus petite.',
      MODEL_UNAVAILABLE:
        'Lire une photo demande le modèle sur l’appareil. Tapez plutôt vos notes, ou obtenez le modèle dans Confidentialité.',
      NOTHING_FOUND:
        'Rien à enregistrer n’a été trouvé. Vous pouvez ajouter des informations vous-même dans Vos informations.',
    },
    reviewTitle: 'Vérifiez ce qui a été trouvé',
    reviewLede:
      'Confirmez chaque élément qui correspond à votre compte rendu. Seuls les éléments confirmés sont enregistrés.',
    groupAnswers: 'Réponses à vos questions ouvertes',
    groupMeds: 'Médicaments nouveaux ou prévus',
    groupPlans: 'Examens prévus et prochain rendez-vous',
    confirm: 'Confirmer',
    confirmed: 'Confirmé',
    quoteChecked: 'Trouvé mot pour mot dans le compte rendu.',
    quoteUnchecked: 'Impossible à vérifier sur la photo. Comparez avec votre papier.',
    fromModel: 'Lu par le modèle sur l’appareil',
    answersAgenda: 'Répond à une question de votre liste',
    status: {
      PLANNED: 'Prévu',
      NEW: 'Commencé',
      CURRENT: 'Poursuivi',
      STOPPED: 'Arrêté',
    },
    procedures: {
      ECHO: 'Échographie cardiaque',
      CT: 'Scanner',
      MRI: 'IRM',
      PET: 'TEP',
      BONE_SCAN: 'Scintigraphie osseuse',
      BIOPSY: 'Biopsie',
      SURGERY: 'Chirurgie',
      RADIATION: 'Radiothérapie',
      BLOOD_TEST: 'Prise de sang',
      OTHER: 'Autre',
    },
    nextVisitLine: 'Prochain rendez-vous : {date}',
    nextVisitAdds: 'Le confirmer l’ajoute à vos rendez-vous.',
    saveConfirmed: 'Enregistrer les éléments confirmés',
    nothingConfirmed: 'Confirmez au moins un élément pour enregistrer.',
    discard: 'Recommencer',
    saved:
      'Enregistré. Essais revérifiés : {rescreened}. Désormais correspondance possible : {possible}.',
    medsSaved:
      'Médicaments notés : {count}. Ils ne sont ajoutés à votre historique de traitement qu’une fois commencés.',
    alertTitle: 'Avant la première dose',
    alertBody: 'Commencer {drug} fermerait {count} essais encore ouverts pour vous aujourd’hui.',
    alertBodyOne: 'Commencer {drug} fermerait {count} essai encore ouvert pour vous aujourd’hui.',
    alertAsk:
      'Pensez à interroger votre oncologue sur ces essais avant la première dose. Votre équipe soignante décide.',
    alertUntil: 'Affiché jusqu’au {date}. La question est sur votre liste.',
    dismiss: 'Masquer',
    openDoorCheck: 'Ouvrir Door Check',
    alertBodyNear:
      'Commencer {drug} fermerait {count} essais encore ouverts pour vous aujourd’hui, dont un à {km} km.',
    alertBodyOneNear:
      'Commencer {drug} fermerait {count} essai encore ouvert pour vous aujourd’hui, à {km} km.',
    drugAsk: 'Qu’est-ce que {drug} ?',
    drugTitle: 'À propos de {drug}',
    drugHint:
      'Seul le nom public du médicament est demandé. Rien sur vous ni sur votre traitement n’est envoyé.',
    drugDisclaimer: 'Information générale, pas sur votre traitement.',
    drugGlossaryNone:
      'Il n’y a pas encore de fiche intégrée pour ce médicament. Votre équipe soignante peut vous expliquer ce que c’est et pourquoi il a été choisi.',
    polish: 'Améliorer la formulation sur cet appareil',
    polished:
      'Formulation améliorée par le modèle de l’appareil. Les questions et leur ordre restent les mêmes.',
    polishOriginal: 'Afficher la formulation d’origine',
    polishShow: 'Afficher la formulation améliorée',
    polishUnavailable:
      'Cela demande l’IA de cet appareil, qui n’est pas prête ici. Les questions sont complètes telles quelles.',
    polishNothing:
      'Le modèle de l’appareil n’a pas pu améliorer la formulation sans risque : elle reste telle quelle.',
    polishShareNote:
      'Le lien pour votre équipe soignante garde la formulation standard, dans sa propre langue.',
    drugGlossary: {
      ADC_OTHER:
        'Un anticorps conjugué : un anticorps qui repère une cible sur les cellules cancéreuses et leur apporte directement un médicament anticancéreux puissant.',
      ADC_TOPO1:
        'Un anticorps conjugué qui transporte un inhibiteur de la topo-isomérase I, un médicament qui empêche les cellules cancéreuses de copier leur ADN, jusqu’aux cellules visées.',
      ALK_TKI:
        'Un comprimé ciblé qui bloque la protéine ALK, moteur de certains cancers du poumon avec une anomalie ALK.',
      ANTHRACYCLINE:
        'Un type de chimiothérapie qui abîme l’ADN des cellules qui se multiplient vite. L’équipe vérifie souvent le cœur avant et pendant le traitement.',
      ANTIMETABOLITE:
        'Un type de chimiothérapie qui ressemble aux briques dont les cellules ont besoin pour fabriquer leur ADN : les cellules cancéreuses ne peuvent plus se copier.',
      ANTI_HER2_ANTIBODY:
        'Un anticorps qui se fixe sur la protéine HER2 des cellules cancéreuses et bloque les signaux de croissance qu’elle envoie.',
      ANTI_HER2_TKI:
        'Un comprimé ciblé qui bloque le signal de croissance HER2 depuis l’intérieur de la cellule cancéreuse.',
      ANTI_VEGF:
        'Un médicament qui bloque le VEGF, un signal que les tumeurs utilisent pour fabriquer de nouveaux vaisseaux sanguins.',
      AROMATASE_INHIBITOR:
        'Un comprimé d’hormonothérapie qui fait baisser les œstrogènes en bloquant l’enzyme aromatase. Il sert pour les cancers du sein hormonosensibles.',
      CDK46_INHIBITOR:
        'Un comprimé ciblé qui bloque CDK4 et CDK6, des protéines qui aident les cellules cancéreuses à se diviser. Il est souvent donné avec une hormonothérapie.',
      CHEMOTHERAPY:
        'Un médicament qui tue les cellules qui se multiplient vite, comme les cellules cancéreuses, ou les empêche de se diviser.',
      CTLA4_INHIBITOR:
        'Une immunothérapie qui lève un frein du système immunitaire appelé CTLA-4, pour qu’il puisse attaquer les cellules cancéreuses.',
      EGFR_TKI:
        'Un comprimé ciblé qui bloque l’EGFR, un signal de croissance moteur de certains cancers du poumon avec une anomalie EGFR.',
      ENDOCRINE:
        'Une hormonothérapie qui fait baisser des hormones comme les œstrogènes, ou bloque leur effet sur les cellules cancéreuses qui en ont besoin pour grandir.',
      KRAS_G12C_INHIBITOR:
        'Un comprimé ciblé qui bloque une anomalie précise de la protéine KRAS, appelée G12C, présente dans certains cancers.',
      MET_INHIBITOR:
        'Un comprimé ciblé qui bloque la protéine MET, moteur de certains cancers avec une anomalie MET.',
      OTHER_TARGETED:
        'Une thérapie ciblée : un médicament qui bloque une protéine ou un signal précis qui aide certains cancers à grandir.',
      PARP_INHIBITOR:
        'Un comprimé ciblé qui bloque PARP, une protéine qui sert aux cellules à réparer leur ADN. Il sert surtout pour les cancers avec une anomalie BRCA.',
      PD1_PDL1_INHIBITOR:
        'Une immunothérapie qui bloque le point de contrôle PD-1 ou PD-L1, pour que le système immunitaire reconnaisse et attaque les cellules cancéreuses.',
      PI3K_AKT_MTOR_INHIBITOR:
        'Un comprimé ciblé qui bloque la voie PI3K, AKT ou mTOR, un signal de croissance trop actif dans certains cancers.',
      PLATINUM:
        'Un type de chimiothérapie à base de platine. Il se fixe sur l’ADN pour que les cellules cancéreuses ne puissent plus se diviser.',
      RET_INHIBITOR:
        'Un comprimé ciblé qui bloque la protéine RET, moteur de certains cancers avec une anomalie RET.',
      SERD: 'Une hormonothérapie qui se fixe sur le récepteur des œstrogènes et le détruit, pour que les œstrogènes ne nourrissent plus les cellules cancéreuses.',
      TAXANE:
        'Un type de chimiothérapie qui empêche les cellules cancéreuses de se diviser en deux.',
    },
    nextTitle: 'Prochain rendez-vous',
    nextNone: 'Aucun rendez-vous prévu.',
    openVisits: 'Ouvrir les rendez-vous',
    nextQuestions: 'Questions prêtes : {count}',
    briefAgendaTitle: 'Ordre du jour de la consultation',
    briefVisitOn: 'Consultation du {date}',
  },
} satisfies Translation;
