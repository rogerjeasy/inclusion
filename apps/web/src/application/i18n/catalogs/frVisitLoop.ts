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
    nextTitle: 'Prochain rendez-vous',
    nextNone: 'Aucun rendez-vous prévu.',
    openVisits: 'Ouvrir les rendez-vous',
    nextQuestions: 'Questions prêtes : {count}',
    briefAgendaTitle: 'Ordre du jour de la consultation',
    briefVisitOn: 'Consultation du {date}',
  },
} satisfies Translation;
