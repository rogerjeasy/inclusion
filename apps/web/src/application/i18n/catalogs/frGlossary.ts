// French plain-language glossary (translation of enGlossary.ts).
import type { Translation } from '../translate';

export const frGlossary = {
  glossary: {
    nav: 'Glossaire',
    eyebrow: 'Des mots simples',
    title: 'Glossaire',
    lede: 'De courtes explications des mots utilisés dans les annonces d’essais. Touchez un mot souligné, n’importe où dans l’application, pour voir sa signification.',
    search: 'Chercher un mot',
    searchHint: 'Par exemple : ECOG, wash-out, HER2',
    none: 'Aucun mot ne correspond à « {query} ».',
    count: 'Mots trouvés : {count}',
    open: 'Ce que signifie « {term} »',
    more: 'Voir tous les mots',
    note: 'Ces explications sont générales. Votre équipe soignante peut vous dire ce qu’elles signifient pour vous.',
    terms: {
      ecog: {
        name: 'Indice de performance ECOG',
        body: 'Un score de 0 à 5 qui indique à quel point la maladie limite votre vie de tous les jours. 0 signifie une activité normale ; plus le chiffre est élevé, plus il faut de repos ou d’aide. Beaucoup d’essais demandent 0 ou 1.',
      },
      karnofsky: {
        name: 'Indice de Karnofsky (KPS)',
        body: 'Une autre façon de noter votre autonomie dans les activités quotidiennes, de 100 (aucun symptôme) vers le bas. Beaucoup d’essais demandent 70 ou plus.',
      },
      recist: {
        name: 'RECIST',
        body: 'Des règles communes que les médecins utilisent pour mesurer les tumeurs sur les images et décider si elles ont diminué, grossi ou sont restées stables.',
      },
      measurable: {
        name: 'Maladie mesurable',
        body: 'Un cancer que l’on peut mesurer sur une image, en général une tumeur d’au moins 1 cm. Les essais s’en servent pour voir si un traitement agit.',
      },
      ihc: {
        name: 'IHC (immunohistochimie)',
        body: 'Un examen de laboratoire qui colore un échantillon de tissu pour voir quelles protéines fabriquent les cellules cancéreuses. Les résultats HER2 s’écrivent souvent IHC 0, 1+, 2+ ou 3+.',
      },
      ish: {
        name: 'ISH ou FISH (hybridation in situ)',
        body: 'Un examen de laboratoire qui compte les copies d’un gène, comme HER2, dans les cellules cancéreuses. On le fait souvent quand l’IHC donne un résultat peu clair (2+).',
      },
      her2: {
        name: 'HER2',
        body: 'Une protéine présente sur certaines cellules cancéreuses, qui peut les aider à se multiplier. On parle souvent de cancer HER2-positif ou HER2-négatif, et certains médicaments la ciblent.',
      },
      her2Low: {
        name: 'HER2-low (HER2 faible)',
        body: 'Un cancer avec une petite quantité de HER2 : IHC 1+, ou IHC 2+ avec un test ISH négatif. Il était souvent rapporté comme HER2-négatif autrefois, mais certains médicaments plus récents agissent sur lui.',
      },
      hormoneReceptor: {
        name: 'Récepteurs hormonaux (RE, RP)',
        body: 'Des protéines qui permettent aux œstrogènes (RE) ou à la progestérone (RP) de nourrir certains cancers du sein. « RH-positif » signifie que le cancer en possède.',
      },
      tripleNegative: {
        name: 'Triple négatif',
        body: 'Un cancer du sein sans récepteurs aux œstrogènes, sans récepteurs à la progestérone et avec peu ou pas de HER2.',
      },
      pdl1: {
        name: 'PD-L1',
        body: 'Une protéine qui peut aider le cancer à se cacher du système immunitaire. Le score d’un test PD-L1 peut aider à savoir si l’immunothérapie risque d’être utile.',
      },
      checkpoint: {
        name: 'Immunothérapie (inhibiteur de point de contrôle)',
        body: 'Des médicaments qui aident votre système immunitaire à repérer et à attaquer le cancer, comme les anti-PD-1 ou anti-PD-L1.',
      },
      egfr: {
        name: 'EGFR',
        body: 'Un gène qui peut changer (muter) dans certains cancers du poumon. Certains comprimés ciblent les cancers porteurs d’une mutation d’EGFR.',
      },
      alk: {
        name: 'ALK',
        body: 'Un gène qui peut se fusionner avec un autre gène dans certains cancers du poumon. Certains comprimés ciblent les cancers ALK-positifs.',
      },
      kras: {
        name: 'KRAS',
        body: 'Un gène qui change souvent dans les cancers du poumon, du côlon et d’autres. Certains médicaments plus récents ciblent une altération précise, appelée G12C.',
      },
      brca: {
        name: 'BRCA1 et BRCA2',
        body: 'Des gènes qui aident à réparer l’ADN abîmé. Une altération héritée de l’un d’eux augmente le risque de cancer et peut compter pour certains traitements.',
      },
      mutation: {
        name: 'Mutation',
        body: 'Un changement dans un gène. Certains changements dans les cellules cancéreuses peuvent être ciblés par des médicaments précis.',
      },
      ctdna: {
        name: 'Biopsie liquide (ADN tumoral circulant, ctDNA)',
        body: 'Une prise de sang qui recherche de petits fragments d’ADN de la tumeur dans le sang, au lieu de prélever du tissu.',
      },
      metastatic: {
        name: 'Métastatique',
        body: 'Un cancer qui s’est étendu de l’endroit où il a commencé vers d’autres parties du corps.',
      },
      brainMets: {
        name: 'Métastases cérébrales',
        body: 'Un cancer qui s’est étendu au cerveau. Les essais demandent souvent si elles sont présentes, traitées et stables.',
      },
      lineOfTherapy: {
        name: 'Ligne de traitement',
        body: 'Chaque plan de traitement distinct que vous avez eu contre le cancer, compté dans l’ordre. Une nouvelle ligne commence en général quand on change de traitement parce que le cancer a progressé.',
      },
      adc: {
        name: 'Anticorps conjugué à un médicament (ADC)',
        body: 'Un médicament qui relie un anticorps à un puissant médicament contre le cancer, pour amener ce dernier jusqu’aux cellules cancéreuses.',
      },
      tki: {
        name: 'Inhibiteur de tyrosine kinase (TKI)',
        body: 'Un type de comprimé ciblé qui bloque les signaux dont les cellules cancéreuses ont besoin pour se multiplier, par exemple pour EGFR ou ALK.',
      },
      cdk46: {
        name: 'Inhibiteur de CDK4/6',
        body: 'Un type de comprimé souvent donné avec une hormonothérapie dans le cancer du sein à récepteurs hormonaux positifs.',
      },
      endocrine: {
        name: 'Hormonothérapie (traitement endocrinien)',
        body: 'Des médicaments qui diminuent ou bloquent les hormones qui nourrissent certains cancers, comme les inhibiteurs de l’aromatase ou le tamoxifène.',
      },
      adjuvant: {
        name: 'Adjuvant',
        body: 'Un traitement donné après la chirurgie pour diminuer le risque que le cancer revienne.',
      },
      neoadjuvant: {
        name: 'Néoadjuvant',
        body: 'Un traitement donné avant la chirurgie, souvent pour réduire d’abord la taille de la tumeur.',
      },
      washout: {
        name: 'Période de wash-out (fenêtre thérapeutique)',
        body: 'Un temps fixé sans certains traitements avant le début d’un essai, pour que les médicaments précédents n’influencent pas les résultats.',
      },
      histology: {
        name: 'Confirmé histologiquement',
        body: 'Confirmé en examinant un échantillon de tissu au microscope.',
      },
      biopsy: {
        name: 'Biopsie',
        body: 'Le prélèvement d’un petit morceau de tissu pour l’analyser en laboratoire. Certains essais demandent une nouvelle biopsie avant le début.',
      },
      lvef: {
        name: 'FEVG (fraction d’éjection ventriculaire gauche, LVEF)',
        body: 'La quantité de sang que votre cœur envoie à chaque battement, exprimée en pourcentage. Elle se mesure par une imagerie du cœur.',
      },
      qtc: {
        name: 'QTc',
        body: 'Une mesure de durée sur un tracé du cœur (ECG). Certains médicaments peuvent l’allonger, donc les essais fixent une limite.',
      },
      anc: {
        name: 'Neutrophiles (ANC)',
        body: 'Des globules blancs qui combattent les infections. Les essais vérifient leur nombre pour s’assurer que le traitement est sûr.',
      },
      platelets: {
        name: 'Plaquettes',
        body: 'Des cellules du sang qui aident le sang à coaguler. Les essais vérifient leur nombre avant le traitement.',
      },
      hemoglobin: {
        name: 'Hémoglobine',
        body: 'La protéine des globules rouges qui transporte l’oxygène. Un taux bas s’appelle l’anémie.',
      },
      kidney: {
        name: 'Tests rénaux (créatinine, eGFR)',
        body: 'Des analyses de sang qui montrent comment vos reins filtrent les déchets. Les essais les vérifient avant le traitement.',
      },
      liver: {
        name: 'Tests hépatiques (AST, ALT)',
        body: 'Des analyses de sang qui montrent comment fonctionne votre foie. Les essais fixent souvent une limite supérieure.',
      },
      bilirubin: {
        name: 'Bilirubine',
        body: 'Une substance que le foie élimine du sang. Un taux élevé peut signifier que le foie est sous tension.',
      },
      uln: {
        name: 'ULN (limite supérieure de la normale, LSN)',
        body: 'La valeur la plus haute d’un examen de laboratoire qui reste normale dans votre laboratoire. « 2 × ULN » signifie jusqu’à deux fois cette valeur.',
      },
      randomized: {
        name: 'Randomisé',
        body: 'Les personnes sont réparties en groupes par tirage au sort, comme à pile ou face, afin de pouvoir comparer les groupes de façon équitable.',
      },
      placebo: {
        name: 'Placebo',
        body: 'Un produit qui ressemble au médicament étudié mais qui ne contient aucun médicament. Dans les essais sur le cancer, il est en général donné en plus du traitement habituel, et non à sa place.',
      },
      consent: {
        name: 'Consentement éclairé',
        body: 'Le moment où l’équipe de l’étude vous explique l’essai et où vous décidez, par écrit, d’y participer ou non. Vous pouvez vous retirer à tout moment.',
      },
    },
  },
} satisfies Translation;
