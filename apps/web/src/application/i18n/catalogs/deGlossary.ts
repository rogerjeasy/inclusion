// German plain-language glossary (translation of enGlossary.ts).
import type { Translation } from '../translate';

export const deGlossary = {
  glossary: {
    nav: 'Glossar',
    eyebrow: 'Einfache Worte',
    title: 'Glossar',
    lede: 'Kurze Erklärungen zu Wörtern, die in Studienanzeigen vorkommen. Tippen Sie irgendwo in der App auf ein unterstrichenes Wort, um seine Bedeutung zu sehen.',
    search: 'Wort suchen',
    searchHint: 'Zum Beispiel: ECOG, Auswaschphase, HER2',
    none: 'Kein Wort passt zu „{query}“.',
    count: 'Gefundene Wörter: {count}',
    open: 'Was „{term}“ bedeutet',
    more: 'Alle Begriffe ansehen',
    note: 'Diese Erklärungen sind allgemein gehalten. Ihr Behandlungsteam kann Ihnen sagen, was sie für Sie bedeuten.',
    terms: {
      ecog: {
        name: 'ECOG-Leistungsstatus',
        body: 'Ein Wert von 0 bis 5, der zeigt, wie stark die Erkrankung Ihren Alltag beeinflusst. 0 bedeutet volle Aktivität; höhere Zahlen bedeuten, dass mehr Ruhe oder Hilfe nötig ist. Viele Studien verlangen 0 oder 1.',
      },
      karnofsky: {
        name: 'Karnofsky-Index (KPS)',
        body: 'Eine weitere Möglichkeit, zu bewerten, wie gut Sie Ihre alltäglichen Aktivitäten bewältigen, von 100 (keine Beschwerden) abwärts. Viele Studien verlangen 70 oder mehr.',
      },
      recist: {
        name: 'RECIST',
        body: 'Gemeinsame Regeln, mit denen Ärztinnen und Ärzte Tumoren auf Bildern ausmessen und beurteilen, ob sie kleiner oder größer geworden oder gleich geblieben sind.',
      },
      measurable: {
        name: 'Messbare Erkrankung',
        body: 'Ein Krebs, der sich auf einem Bild ausmessen lässt, meist ein Tumor von mindestens 1 cm. Studien nutzen dies, um zu sehen, ob eine Behandlung wirkt.',
      },
      ihc: {
        name: 'IHC (Immunhistochemie)',
        body: 'Ein Labortest, bei dem eine Gewebeprobe angefärbt wird, um zu sehen, welche Eiweiße die Krebszellen bilden. HER2-Ergebnisse werden oft als IHC 0, 1+, 2+ oder 3+ angegeben.',
      },
      ish: {
        name: 'ISH oder FISH (In-situ-Hybridisierung)',
        body: 'Ein Labortest, der die Kopien eines Gens, etwa HER2, in Krebszellen zählt. Er wird oft gemacht, wenn die IHC ein unklares Ergebnis liefert (2+).',
      },
      her2: {
        name: 'HER2',
        body: 'Ein Eiweiß auf manchen Krebszellen, das ihr Wachstum fördern kann. Krebserkrankungen werden oft als HER2-positiv oder HER2-negativ bezeichnet, und manche Medikamente zielen darauf ab.',
      },
      her2Low: {
        name: 'HER2-low (niedriges HER2)',
        body: 'Ein Krebs mit wenig HER2: IHC 1+ oder IHC 2+ mit negativem ISH-Test. Früher wurde er oft als HER2-negativ eingestuft, doch manche neueren Medikamente wirken bei ihm.',
      },
      hormoneReceptor: {
        name: 'Hormonrezeptor (ER, PR)',
        body: 'Eiweiße, über die Östrogen (ER) oder Progesteron (PR) manche Brustkrebsarten nähren können. „HR-positiv“ bedeutet, dass der Krebs sie besitzt.',
      },
      tripleNegative: {
        name: 'Triple-negativ',
        body: 'Ein Brustkrebs ohne Östrogenrezeptoren, ohne Progesteronrezeptoren und mit wenig oder gar keinem HER2.',
      },
      pdl1: {
        name: 'PD-L1',
        body: 'Ein Eiweiß, das dem Krebs helfen kann, sich vor dem Immunsystem zu verstecken. Der Wert eines PD-L1-Tests kann zeigen, ob eine Immuntherapie helfen könnte.',
      },
      checkpoint: {
        name: 'Immuntherapie (Checkpoint-Inhibitor)',
        body: 'Medikamente, die Ihrem Immunsystem helfen, Krebs zu erkennen und anzugreifen, zum Beispiel PD-1- oder PD-L1-Hemmer.',
      },
      egfr: {
        name: 'EGFR',
        body: 'Ein Gen, das sich bei manchen Lungenkrebsarten verändern (mutieren) kann. Manche Tabletten richten sich gegen Krebs mit einer EGFR-Mutation.',
      },
      alk: {
        name: 'ALK',
        body: 'Ein Gen, das sich bei manchen Lungenkrebsarten mit einem anderen Gen verbinden kann. Manche Tabletten richten sich gegen ALK-positiven Krebs.',
      },
      kras: {
        name: 'KRAS',
        body: 'Ein Gen, das sich bei Lungen-, Darm- und anderen Krebsarten oft verändert. Manche neueren Medikamente zielen auf eine bestimmte Veränderung ab, die G12C heißt.',
      },
      brca: {
        name: 'BRCA1 und BRCA2',
        body: 'Gene, die helfen, beschädigte DNA zu reparieren. Eine vererbte Veränderung in einem dieser Gene erhöht das Krebsrisiko und kann für manche Behandlungen wichtig sein.',
      },
      mutation: {
        name: 'Mutation',
        body: 'Eine Veränderung in einem Gen. Manche Veränderungen in Krebszellen können gezielt mit bestimmten Medikamenten behandelt werden.',
      },
      ctdna: {
        name: 'Liquid Biopsy (ctDNA, zirkulierende Tumor-DNA)',
        body: 'Ein Bluttest, der im Blut nach kleinen Stücken Tumor-DNA sucht, statt Gewebe zu entnehmen.',
      },
      metastatic: {
        name: 'Metastasiert',
        body: 'Ein Krebs, der sich von der Stelle, an der er entstanden ist, auf andere Teile des Körpers ausgebreitet hat.',
      },
      brainMets: {
        name: 'Hirnmetastasen',
        body: 'Ein Krebs, der sich im Gehirn ausgebreitet hat. Studien fragen oft, ob sie vorhanden, behandelt und stabil sind.',
      },
      lineOfTherapy: {
        name: 'Therapielinie',
        body: 'Jeder einzelne Behandlungsplan, den Sie gegen den Krebs hatten, der Reihe nach gezählt. Eine neue Linie beginnt meist, wenn die Behandlung gewechselt wird, weil der Krebs gewachsen ist.',
      },
      adc: {
        name: 'Antikörper-Wirkstoff-Konjugat (ADC)',
        body: 'Ein Medikament, das einen Antikörper mit einem starken Krebswirkstoff verbindet, um den Wirkstoff zu den Krebszellen zu bringen.',
      },
      tki: {
        name: 'Tyrosinkinase-Hemmer (TKI)',
        body: 'Eine Art gezielte Tablette, die Signale blockiert, die Krebszellen zum Wachsen brauchen, zum Beispiel bei EGFR oder ALK.',
      },
      cdk46: {
        name: 'CDK4/6-Hemmer',
        body: 'Eine Art Tablette, die bei hormonrezeptor-positivem Brustkrebs oft zusammen mit einer Hormontherapie gegeben wird.',
      },
      endocrine: {
        name: 'Hormontherapie (endokrine Therapie)',
        body: 'Medikamente, die Hormone senken oder blockieren, die manche Krebsarten nähren, zum Beispiel Aromatasehemmer oder Tamoxifen.',
      },
      adjuvant: {
        name: 'Adjuvant',
        body: 'Eine Behandlung nach der Operation, die die Wahrscheinlichkeit senken soll, dass der Krebs zurückkommt.',
      },
      neoadjuvant: {
        name: 'Neoadjuvant',
        body: 'Eine Behandlung vor der Operation, oft um den Tumor zunächst zu verkleinern.',
      },
      washout: {
        name: 'Auswaschphase (Washout)',
        body: 'Eine festgelegte Zeit ohne bestimmte Behandlungen vor dem Start einer Studie, damit frühere Medikamente die Ergebnisse nicht beeinflussen.',
      },
      histology: {
        name: 'Histologisch gesichert',
        body: 'Bestätigt durch die Untersuchung einer Gewebeprobe unter dem Mikroskop.',
      },
      biopsy: {
        name: 'Biopsie',
        body: 'Die Entnahme eines kleinen Gewebestücks, um es im Labor zu untersuchen. Manche Studien verlangen vor dem Start eine neue Biopsie.',
      },
      lvef: {
        name: 'LVEF (linksventrikuläre Ejektionsfraktion)',
        body: 'Wie viel Blut Ihr Herz bei jedem Schlag auswirft, angegeben in Prozent. Sie wird mit einer Herzuntersuchung gemessen.',
      },
      qtc: {
        name: 'QTc',
        body: 'Ein Zeitwert in der Herzkurve (EKG). Manche Medikamente können ihn verlängern, deshalb legen Studien eine Grenze fest.',
      },
      anc: {
        name: 'Neutrophile (ANC)',
        body: 'Weiße Blutkörperchen, die Infektionen bekämpfen. Studien prüfen ihre Anzahl, um sicherzugehen, dass die Behandlung sicher ist.',
      },
      platelets: {
        name: 'Blutplättchen (Thrombozyten)',
        body: 'Blutzellen, die bei der Blutgerinnung helfen. Studien prüfen ihre Anzahl vor der Behandlung.',
      },
      hemoglobin: {
        name: 'Hämoglobin',
        body: 'Das Eiweiß in den roten Blutkörperchen, das Sauerstoff transportiert. Ein niedriger Wert heißt Blutarmut (Anämie).',
      },
      kidney: {
        name: 'Nierenwerte (Kreatinin, eGFR)',
        body: 'Bluttests, die zeigen, wie gut Ihre Nieren Abfallstoffe filtern. Studien prüfen sie vor der Behandlung.',
      },
      liver: {
        name: 'Leberwerte (AST, ALT)',
        body: 'Bluttests, die zeigen, wie gut Ihre Leber arbeitet. Studien legen oft eine Obergrenze fest.',
      },
      bilirubin: {
        name: 'Bilirubin',
        body: 'Ein Stoff, den die Leber aus dem Blut entfernt. Ein hoher Wert kann bedeuten, dass die Leber belastet ist.',
      },
      uln: {
        name: 'ULN (obere Normgrenze)',
        body: 'Der höchste Wert eines Labortests, der in Ihrem Labor noch normal ist. „2 × ULN“ bedeutet bis zum Doppelten dieses Werts.',
      },
      randomized: {
        name: 'Randomisiert',
        body: 'Die Teilnehmenden werden per Zufall in Gruppen eingeteilt, wie bei einem Münzwurf, damit sich die Gruppen fair vergleichen lassen.',
      },
      placebo: {
        name: 'Placebo',
        body: 'Etwas, das wie das Studienmedikament aussieht, aber keinen Wirkstoff enthält. In Krebsstudien wird es meist zusätzlich zur Standardbehandlung gegeben, nicht stattdessen.',
      },
      consent: {
        name: 'Einwilligung nach Aufklärung',
        body: 'Der Vorgang, bei dem das Studienteam die Studie erklärt und Sie schriftlich entscheiden, ob Sie mitmachen. Sie können jederzeit aussteigen.',
      },
    },
  },
} satisfies Translation;
