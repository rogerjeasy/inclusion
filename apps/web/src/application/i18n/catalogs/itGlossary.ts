// Italian plain-language glossary (translation of enGlossary.ts).
import type { Translation } from '../translate';

export const itGlossary = {
  glossary: {
    nav: 'Glossario',
    eyebrow: 'Parole semplici',
    title: 'Glossario',
    lede: 'Brevi spiegazioni delle parole usate negli annunci degli studi. Tocchi una parola sottolineata in qualsiasi punto dell’app per vederne il significato.',
    search: 'Cerca una parola',
    searchHint: 'Per esempio: ECOG, washout, HER2',
    none: 'Nessuna parola corrisponde a «{query}».',
    count: 'Parole trovate: {count}',
    open: 'Cosa significa «{term}»',
    more: 'Vedi tutti i termini',
    note: 'Queste spiegazioni sono generali. Il Suo team di cura può dirLe cosa significano nel Suo caso.',
    terms: {
      ecog: {
        name: 'Performance status ECOG',
        body: 'Un punteggio da 0 a 5 che indica quanto la malattia incide sulla vita di tutti i giorni. 0 significa piena attività; i numeri più alti indicano che servono più riposo o aiuto. Molti studi richiedono 0 o 1.',
      },
      karnofsky: {
        name: 'Indice di Karnofsky (KPS)',
        body: 'Un altro modo di valutare quanto Lei se la cava nelle attività quotidiane, da 100 (nessun sintomo) verso il basso. Molti studi richiedono 70 o più.',
      },
      recist: {
        name: 'RECIST',
        body: 'Regole condivise che i medici usano per misurare i tumori nelle immagini e stabilire se sono diminuiti, cresciuti o rimasti uguali.',
      },
      measurable: {
        name: 'Malattia misurabile',
        body: 'Un tumore che si può misurare in un’immagine, di solito una massa di almeno 1 cm. Gli studi la usano per vedere se una terapia funziona.',
      },
      ihc: {
        name: 'IHC (immunoistochimica)',
        body: 'Un esame di laboratorio che colora un campione di tessuto per vedere quali proteine producono le cellule tumorali. I risultati di HER2 sono spesso scritti come IHC 0, 1+, 2+ o 3+.',
      },
      ish: {
        name: 'ISH o FISH (ibridazione in situ)',
        body: 'Un esame di laboratorio che conta le copie di un gene, come HER2, nelle cellule tumorali. Si fa spesso quando l’IHC dà un risultato poco chiaro (2+).',
      },
      her2: {
        name: 'HER2',
        body: 'Una proteina presente su alcune cellule tumorali che può aiutarle a crescere. I tumori sono spesso definiti HER2-positivi o HER2-negativi, e alcuni farmaci la prendono di mira.',
      },
      her2Low: {
        name: 'HER2-low (HER2 basso)',
        body: 'Un tumore con una piccola quantità di HER2: IHC 1+, oppure IHC 2+ con un test ISH negativo. In passato veniva spesso riportato come HER2-negativo, ma alcuni farmaci più recenti funzionano in questi casi.',
      },
      hormoneReceptor: {
        name: 'Recettori ormonali (ER, PR)',
        body: 'Proteine che permettono a estrogeni (ER) o progesterone (PR) di nutrire alcuni tumori del seno. «HR-positivo» significa che il tumore li ha.',
      },
      tripleNegative: {
        name: 'Triplo negativo',
        body: 'Un tumore del seno senza recettori per gli estrogeni, senza recettori per il progesterone e con poco o nessun HER2.',
      },
      pdl1: {
        name: 'PD-L1',
        body: 'Una proteina che può aiutare il tumore a nascondersi dal sistema immunitario. Il punteggio di un test PD-L1 può aiutare a capire se l’immunoterapia potrebbe essere utile.',
      },
      checkpoint: {
        name: 'Immunoterapia (inibitore dei checkpoint)',
        body: 'Farmaci che aiutano il Suo sistema immunitario a riconoscere e attaccare il tumore, come i bloccanti di PD-1 o PD-L1.',
      },
      egfr: {
        name: 'EGFR',
        body: 'Un gene che può cambiare (mutare) in alcuni tumori del polmone. Alcune compresse agiscono sui tumori con una mutazione di EGFR.',
      },
      alk: {
        name: 'ALK',
        body: 'Un gene che in alcuni tumori del polmone può unirsi a un altro gene. Alcune compresse agiscono sui tumori ALK-positivi.',
      },
      kras: {
        name: 'KRAS',
        body: 'Un gene che spesso cambia nei tumori del polmone, del colon e di altri organi. Alcuni farmaci più recenti agiscono su una modifica precisa, chiamata G12C.',
      },
      brca: {
        name: 'BRCA1 e BRCA2',
        body: 'Geni che aiutano a riparare il DNA danneggiato. Una modifica ereditata in uno di essi aumenta il rischio di tumore e può essere importante per alcune terapie.',
      },
      mutation: {
        name: 'Mutazione',
        body: 'Un cambiamento in un gene. Alcuni cambiamenti nelle cellule tumorali possono essere colpiti da farmaci specifici.',
      },
      ctdna: {
        name: 'Biopsia liquida (DNA tumorale circolante, ctDNA)',
        body: 'Un esame del sangue che cerca nel sangue piccoli frammenti di DNA del tumore, invece di prelevare tessuto.',
      },
      metastatic: {
        name: 'Metastatico',
        body: 'Un tumore che si è diffuso dal punto in cui è iniziato ad altre parti del corpo.',
      },
      brainMets: {
        name: 'Metastasi cerebrali',
        body: 'Un tumore che si è diffuso al cervello. Gli studi chiedono spesso se sono presenti, trattate e stabili.',
      },
      lineOfTherapy: {
        name: 'Linea di terapia',
        body: 'Ogni piano di cura distinto che Lei ha avuto per il tumore, contato in ordine. Una nuova linea inizia di solito quando la terapia viene cambiata perché il tumore è cresciuto.',
      },
      adc: {
        name: 'Anticorpo coniugato a un farmaco (ADC)',
        body: 'Un farmaco che unisce un anticorpo a un potente farmaco antitumorale, per portare quest’ultimo fino alle cellule tumorali.',
      },
      tki: {
        name: 'Inibitore della tirosin-chinasi (TKI)',
        body: 'Un tipo di compressa mirata che blocca i segnali usati dalle cellule tumorali per crescere, per esempio per EGFR o ALK.',
      },
      cdk46: {
        name: 'Inibitore di CDK4/6',
        body: 'Un tipo di compressa spesso somministrata insieme alla terapia ormonale nel tumore del seno con recettori ormonali positivi.',
      },
      endocrine: {
        name: 'Terapia ormonale (endocrina)',
        body: 'Farmaci che riducono o bloccano gli ormoni che nutrono alcuni tumori, come gli inibitori dell’aromatasi o il tamoxifene.',
      },
      adjuvant: {
        name: 'Adiuvante',
        body: 'Una terapia somministrata dopo l’intervento chirurgico per ridurre la probabilità che il tumore ritorni.',
      },
      neoadjuvant: {
        name: 'Neoadiuvante',
        body: 'Una terapia somministrata prima dell’intervento chirurgico, spesso per ridurre prima le dimensioni del tumore.',
      },
      washout: {
        name: 'Periodo di washout',
        body: 'Un tempo stabilito senza certe terapie prima dell’inizio di uno studio, perché i farmaci precedenti non influenzino i risultati.',
      },
      histology: {
        name: 'Confermato istologicamente',
        body: 'Confermato osservando un campione di tessuto al microscopio.',
      },
      biopsy: {
        name: 'Biopsia',
        body: 'Il prelievo di un piccolo frammento di tessuto da analizzare in laboratorio. Alcuni studi richiedono una nuova biopsia prima dell’inizio.',
      },
      lvef: {
        name: 'LVEF (frazione di eiezione ventricolare sinistra)',
        body: 'La quantità di sangue che il Suo cuore pompa a ogni battito, espressa in percentuale. Si misura con un esame di imaging del cuore.',
      },
      qtc: {
        name: 'QTc',
        body: 'Una misura di tempo su un tracciato del cuore (ECG). Alcuni farmaci possono allungarla, perciò gli studi fissano un limite.',
      },
      anc: {
        name: 'Neutrofili (ANC)',
        body: 'Globuli bianchi che combattono le infezioni. Gli studi controllano il loro numero per assicurarsi che la terapia sia sicura.',
      },
      platelets: {
        name: 'Piastrine',
        body: 'Cellule del sangue che aiutano il sangue a coagulare. Gli studi controllano il loro numero prima della terapia.',
      },
      hemoglobin: {
        name: 'Emoglobina',
        body: 'La proteina dei globuli rossi che trasporta l’ossigeno. Un livello basso si chiama anemia.',
      },
      kidney: {
        name: 'Esami renali (creatinina, eGFR)',
        body: 'Esami del sangue che mostrano quanto bene i reni filtrano le scorie. Gli studi li controllano prima della terapia.',
      },
      liver: {
        name: 'Esami epatici (AST, ALT)',
        body: 'Esami del sangue che mostrano come sta funzionando il fegato. Gli studi fissano spesso un limite massimo.',
      },
      bilirubin: {
        name: 'Bilirubina',
        body: 'Una sostanza che il fegato elimina dal sangue. Un livello alto può significare che il fegato è sotto sforzo.',
      },
      uln: {
        name: 'ULN (limite superiore della norma)',
        body: 'Il valore più alto di un esame di laboratorio che è ancora normale nel Suo laboratorio. «2 × ULN» significa fino al doppio di quel valore.',
      },
      randomized: {
        name: 'Randomizzato',
        body: 'Le persone vengono assegnate ai gruppi per caso, come lanciando una moneta, così i gruppi si possono confrontare in modo equo.',
      },
      placebo: {
        name: 'Placebo',
        body: 'Qualcosa che sembra il farmaco dello studio ma non contiene alcun farmaco. Negli studi sul cancro di solito viene dato insieme alla terapia standard, non al suo posto.',
      },
      consent: {
        name: 'Consenso informato',
        body: 'Il processo in cui il team dello studio Le spiega lo studio e Lei decide, per iscritto, se partecipare. Può ritirarsi in qualsiasi momento.',
      },
    },
  },
} satisfies Translation;
