// French copy for Daily Pulse (translation of enPulse.ts). Never "éligible" (invariant I7).
import type { Translation } from '../translate';

export const frPulse = {
  pulse: {
    nav: 'Pouls du jour',
    eyebrow: 'Pouls du jour',
    title: 'Comment allez-vous aujourd’hui ?',
    lede: 'Vingt secondes par jour. Indiquez comment vous vous sentez, ajoutez votre température si vous l’avez prise, et dites le reste avec vos propres mots. Tout reste sur cet appareil.',
    notInstead:
      'Cela ne remplace pas les consignes de votre centre de soins. En cas d’urgence, appelez le 911.',
    demoNote: 'Patiente fictive : ces bilans sont inventés pour la démo.',
    symptoms: {
      mouth_sores: 'Plaies dans la bouche ou la gorge',
      decreased_appetite: 'Perte d’appétit',
      nausea: 'Nausées',
      vomiting: 'Vomissements',
      diarrhea: 'Diarrhée (selles molles ou liquides)',
      constipation: 'Constipation',
      shortness_of_breath: 'Essoufflement',
      fatigue: 'Fatigue ou manque d’énergie',
      pain: 'Douleur',
      numbness_tingling: 'Engourdissements ou picotements des mains ou des pieds',
      chills: 'Frissons',
    },
    attributes: {
      frequency: 'À quelle fréquence ?',
      severity: 'À quel point, au pire ?',
      interference: 'À quel point cela a gêné vos activités quotidiennes ?',
    },
    scale: {
      frequency0: 'Jamais',
      frequency1: 'Rarement',
      frequency2: 'Parfois',
      frequency3: 'Souvent',
      frequency4: 'Presque tout le temps',
      severity0: 'Aucun',
      severity1: 'Léger',
      severity2: 'Modéré',
      severity3: 'Sévère',
      severity4: 'Très sévère',
      interference0: 'Pas du tout',
      interference1: 'Un peu',
      interference2: 'Moyennement',
      interference3: 'Beaucoup',
      interference4: 'Énormément',
    },
    form: {
      title: 'Le bilan du jour',
      lede: 'Laissez une ligne sur « Aucun » si vous n’avez pas ce symptôme aujourd’hui.',
      temperature: 'Température (facultatif)',
      temperatureHint:
        'Prenez-la dès que vous avez chaud, des bouffées de chaleur, des frissons ou que vous ne vous sentez pas bien.',
      unitC: '°C',
      unitF: '°F',
      unit: 'Unité',
      temperatureInvalid: 'Saisissez une température corporelle, par exemple 37,2 °C ou 99,0 °F.',
      weight: 'Poids (facultatif)',
      weightHint:
        'Pesez-vous à peu près à la même heure de la journée, pour que la tendance ait un sens.',
      unitKg: 'kg',
      unitLb: 'lb',
      weightInvalid: 'Saisissez un poids, par exemple 62,5 kg ou 138 lb.',
      ownWords: 'Autre chose, avec vos propres mots (facultatif)',
      ownWordsHint:
        'Par exemple : « plaies dans la bouche, j’arrive à peine à manger, chaud cette nuit 38,4 ». Lu sur cet appareil uniquement.',
      read: 'Lire mes mots sur cet appareil',
      demoWords: 'Utiliser les mots de Rosa (démo)',
      noModel:
        'L’IA sur l’appareil n’est pas prête ici : seule une température peut être lue dans vos mots. Utilisez l’échelle pour le reste.',
      save: 'Enregistrer le bilan du jour',
      edit: 'Modifier le bilan du jour',
      cancel: 'Annuler',
    },
    reading: {
      title: 'Voici ce que nous avons lu',
      lede: 'Vérifiez chaque élément. Seul ce que vous gardez est enregistré.',
      item: '{symptom} : {level}',
      from: 'D’après vos mots : « {quote} »',
      temperature: 'Température : {value}',
      use: 'Utiliser ces éléments',
      discard: 'Ce n’est pas ça',
      nothing:
        'Nous n’avons trouvé aucun symptôme connu dans ces mots. Utilisez plutôt l’échelle ci-dessus.',
      dropped:
        '{count} autres lectures ont été écartées car elles ne correspondaient pas à vos mots.',
      ruleOnly: 'Lu par une règle simple sur cet appareil (l’IA n’a pas été utilisée).',
      onDevice: 'Lu par l’IA sur cet appareil. Rien n’a été envoyé.',
    },
    result: {
      redTitle: 'Appelez votre équipe d’oncologie maintenant',
      amberTitle: 'Prévenez votre équipe de soins aujourd’hui',
      greenTitle: 'Continuez à noter. Appelez si quelque chose change.',
      greenBody:
        'Aucun signe d’alerte dans les réponses d’aujourd’hui. Si vous allez moins bien, ou si quelque chose de nouveau apparaît, appelez votre équipe de soins.',
      callAfterHours: 'Appeler {name} : {phone}',
      callDaytime: 'Appeler {name} : {phone}',
      clinicFallback: 'votre centre de soins',
      noClinic:
        'Ajoutez ci-dessous le numéro de garde de votre centre de soins, pour qu’il soit là quand vous en avez besoin.',
      emergency:
        'Si vous ne pouvez pas les joindre, ou si vous avez du mal à respirer, appelez le 911 ou allez aux urgences.',
      why: 'Pourquoi',
      source: '{publisher} : « {span} »',
      openSource: 'Lire la source',
      savedAt: 'Enregistré aujourd’hui à {time}.',
      rulesVersion: 'Vérifié avec les règles de tri version {revision}, sur cet appareil.',
      tipsTitle: 'Ce que vous pouvez faire maintenant',
      activity:
        'Votre énergie est basse depuis {days} jours de suite. Certains essais posent des questions sur l’activité quotidienne (ECOG). C’est sur votre liste pour votre prochain rendez-vous.',
    },
    rule: {
      fever:
        'Une température de 38,0 °C (100,4 °F) ou plus pendant un traitement du cancer demande un avis le jour même. C’est parfois le seul signe d’une infection.',
      chills: 'Des frissons peuvent être un signe d’infection pendant un traitement du cancer.',
      chillsMild: 'Vous avez eu quelques frissons. Les frissons peuvent être un signe d’infection.',
      breathSevere: 'Un essoufflement sévère demande un avis urgent.',
      breath: 'L’essoufflement peut être un signe d’infection. Prévenez votre équipe.',
      diarrheaSevere:
        'Une diarrhée fréquente peut devenir dangereuse et nécessiter des soins à l’hôpital.',
      diarrhea:
        'Parlez de la diarrhée à votre équipe, pour qu’elle puisse vous aider à la contrôler.',
      diarrheaLasting: 'Votre diarrhée dure depuis plus d’une journée.',
      vomitingSevere:
        'Des vomissements fréquents peuvent être un signe d’infection et vous déshydrater.',
      vomiting: 'Parlez des vomissements à votre équipe, pour qu’elle puisse vous aider.',
      nausea: 'Parlez des nausées à votre équipe, pour qu’elle puisse vous aider.',
      mouthEating:
        'Une douleur de la bouche ou de la gorge qui gêne pour manger, boire ou dormir est une raison d’appeler.',
      mouthSore:
        'Une nouvelle plaie dans la bouche peut être un signe d’infection. Prévenez votre équipe.',
      pain: 'Une douleur forte ou nouvelle est une raison de prévenir votre équipe.',
    },
    tip: {
      takeTemperature:
        'Prenez votre température chaque fois que vous avez chaud, le visage rouge, des frissons ou que vous ne vous sentez pas bien.',
      keepNumbers:
        'Gardez les numéros de votre clinique à portée de main, et sachez lequel appeler quand le cabinet est ouvert et quand il est fermé.',
    },
    clinic: {
      title: 'Les numéros de votre centre de soins',
      lede: 'Affichés en premier chaque fois qu’un bilan dit d’appeler. Gardés chiffrés sur cet appareil uniquement.',
      name: 'Nom du centre ou de l’équipe (facultatif)',
      afterHours: 'Numéro de garde (soirs et week-ends)',
      afterHoursHint: 'Le numéro que votre équipe vous a donné pour les nuits et les week-ends.',
      daytime: 'Numéro aux heures d’ouverture (facultatif)',
      save: 'Enregistrer les numéros',
      saved: 'Enregistré sur cet appareil.',
      invalid: 'Saisissez un numéro avec des chiffres, des espaces, +, ( ), - ou des points.',
      edit: 'Modifier les numéros',
      current: '{name} : garde {phone}',
    },
    drift: {
      title: 'Un changement que vous voudrez peut-être noter',
      body: 'Vos activités quotidiennes ont été « beaucoup » gênées ou plus {days} jours sur les {window} derniers. Certains essais posent des questions sur l’activité quotidienne (appelée ECOG).',
      question: 'Votre ECOG est peut-être maintenant de {value}. Mettre à jour vos données ?',
      ecog2:
        'ECOG 2 : vous pouvez prendre soin de vous, mais pas travailler, et vous êtes debout plus de la moitié de la journée.',
      ecog3:
        'ECOG 3 : vous ne pouvez faire qu’une partie de vos soins personnels, et vous êtes au lit ou au fauteuil plus de la moitié de la journée.',
      confirm: 'Oui, mettre à jour mes données',
      dismiss: 'Pas maintenant',
      confirmed: 'Mis à jour. Vos résultats d’essais ont été revérifiés sur cet appareil.',
      careTeam:
        'Seule votre équipe de soins peut dire quel est votre ECOG. Demandez-lui lors de votre prochaine visite.',
    },
    trends: {
      title: 'Vos deux dernières semaines',
      lede: 'Chaque barre est un jour. Un vide signifie qu’il n’y a pas eu de bilan ce jour-là.',
      temperature: 'Température',
      feverLine: 'Seuil de fièvre : 38,0 °C',
      weight: 'Poids : {from} le {fromDate}, {to} le {toDate}.',
      none: 'Pas encore de bilan. Vos tendances commencent avec le premier.',
      dayValue: '{date} : {value}',
      noEntry: '{date} : pas de bilan',
      summary: '{name} : pire niveau {level} le {date}.',
    },
    agenda: {
      title: 'Pour votre prochaine visite',
      lede: 'Des points de vos bilans à aborder. Votre équipe de soins décide de ce qu’ils signifient.',
      fever:
        'Fièvre sur {days} des 14 derniers jours ; la plus haute était {max} °C (la dernière le {date}).',
      activity:
        'Vous vous sentez fatigué(e) depuis {days} jours de suite. Certains essais posent des questions sur l’activité quotidienne (ECOG). Parlez-en à votre équipe.',
      weight:
        'Poids en baisse de {percent} % sur les {window} derniers jours : {from} kg le {date}, {to} kg maintenant. Parlez-en à votre équipe.',
      symptoms: {
        mouth_sores:
          'Plaies dans la bouche ou la gorge : modérées ou pires {days} jours sur les {window} derniers.',
        decreased_appetite:
          'Peu d’appétit : modéré ou pire {days} jours sur les {window} derniers.',
        nausea: 'Nausées : modérées ou pires {days} jours sur les {window} derniers.',
        vomiting: 'Vomissements : {days} jours sur les {window} derniers.',
        diarrhea: 'Diarrhée : {days} jours sur les {window} derniers.',
        constipation: 'Constipation : modérée ou pire {days} jours sur les {window} derniers.',
        shortness_of_breath:
          'Essoufflement : modéré ou pire {days} jours sur les {window} derniers.',
        fatigue: 'Fatigue : modérée ou pire {days} jours sur les {window} derniers.',
        pain: 'Douleur : modérée ou pire {days} jours sur les {window} derniers.',
        numbness_tingling:
          'Engourdissements ou picotements : modérés ou pires {days} jours sur les {window} derniers.',
        chills: 'Frissons : {days} jours sur les {window} derniers.',
      },
    },
    story: {
      nav: 'Récit des symptômes',
      title: 'Récit des symptômes',
      lede: 'Une page pour votre équipe de soins : les sept derniers jours de bilans, avec vos propres notes.',
      period: 'Du {from} au {to}',
      logged: 'Bilans : {count} jours sur 7',
      redDays: 'Jours qui disaient d’appeler maintenant : {count}',
      amberDays: 'Jours qui disaient de prévenir l’équipe : {count}',
      temperatureMax: 'Température la plus haute : {value}',
      temperatureNone: 'Aucune température notée.',
      feverDays: 'Jours à 38,0 °C ou plus : {count}',
      noSymptoms: 'Aucun symptôme noté au-dessus de « aucun » cette semaine.',
      symptom: 'Symptôme',
      worst: 'Pire',
      print: 'Imprimer le récit des symptômes',
      open: 'Ouvrir le récit des symptômes de la semaine',
      back: 'Retour au Pouls du jour',
      empty: 'Pas encore de bilan cette semaine.',
      footer:
        'Déclaré par le patient, sur des échelles adaptées du PRO-CTCAE du NCI. Fait sur l’appareil du patient ; ce n’est pas un diagnostic.',
      briefTitle: 'Récit des symptômes (7 derniers jours)',
    },
    reminder: {
      title: 'Rappel quotidien',
      lede: 'Un rappel discret à la même heure chaque jour. Son texte ne parle jamais de votre santé.',
      enable: 'Me le rappeler chaque jour',
      time: 'Heure',
      allow: 'Autoriser les notifications',
      blocked: 'Les notifications sont bloquées dans les réglages de ce navigateur.',
      calendar: 'Ajouter à mon calendrier',
      calendarHint:
        'Enregistre un événement quotidien avec le même texte discret, pour que votre calendrier vous le rappelle même quand l’application est fermée.',
      fileName: 'inclusion-bilan-quotidien.ics',
    },
    notify: {
      title: 'Inclusion',
      body: 'C’est l’heure de votre bilan du jour.',
    },
    dashboard: {
      title: 'Pouls du jour',
      due: 'Vous n’avez pas encore fait votre bilan aujourd’hui.',
      done: 'Bilan fait aujourd’hui.',
      open: 'Faire le bilan',
      openPage: 'Ouvrir le Pouls du jour',
    },
  },
} satisfies Translation;
