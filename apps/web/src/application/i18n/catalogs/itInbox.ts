// Italian copy for Results Before the Call (translation of enInbox.ts). Never "idoneo" as a verdict
// (invariant I7).
import type { Translation } from '../translate';

export const itInbox = {
  inbox: {
    nav: 'Nuovi risultati',
    eyebrow: 'I risultati prima della chiamata',
    title: 'I Suoi nuovi risultati',
    lede: 'Nuovi valori di laboratorio e nuovi referti, letti su questo dispositivo. Inclusion spiega le parole e prepara le Sue domande. Non dice mai cosa significa un risultato per Lei: questo lo fa il Suo team di cura.',
    portalLabel: 'Portale del paziente',
    check: 'Cerca nuovi risultati',
    checkDemo: 'Controlla il portale sintetico',
    outcome: {
      new: 'Sono arrivati nuovi risultati. Li trova qui sotto.',
      nothingNew: 'Niente di nuovo dall’ultima volta.',
      backfillOne: 'Niente di nuovo. 1 valore precedente è stato aggiunto alla Sua cronologia.',
      backfillOther:
        'Niente di nuovo. {count} valori precedenti sono stati aggiunti alla Sua cronologia.',
      noSource: 'Prima colleghi il Suo portale del paziente, oppure importi un file.',
      reconnect:
        'L’accesso al portale è scaduto. Si colleghi di nuovo per cercare nuovi risultati.',
      notFhir:
        'Questo file non è una cartella sanitaria FHIR. Esporti i Suoi dati in formato FHIR (JSON) e riprovi.',
      demoOnly: 'La demo usa solo risultati sintetici. Acceda per aggiungere i Suoi.',
      disabled: 'La lettura delle foto è disattivata al momento. Riprovi più tardi.',
      notImage: 'Scelga una foto in formato JPEG o PNG.',
      tooLarge: 'Questa foto è troppo grande. Ne provi una più piccola.',
      modelUnavailable:
        'Per leggere una foto serve il modello sul dispositivo. Può ottenerlo nella pagina Privacy.',
      unreadable:
        'Inclusion non è riuscita a leggere questa foto. Riprovi con una buona luce, una pagina alla volta.',
      failed:
        'Inclusion non è riuscita a raggiungere il Suo portale. Controlli la connessione e riprovi.',
    },
    sources: {
      title: 'Da dove arrivano i nuovi risultati',
      body: 'Il Suo portale li invia direttamente a questo dispositivo. Va bene anche un file FHIR o la foto di un referto cartaceo.',
      connect: 'Collega il mio portale',
      connected: 'Portale collegato. Inclusion gli chiede i nuovi risultati quando Lei controlla.',
      file: 'Importa un file FHIR',
      photo: 'Foto di un referto cartaceo',
      photoBody: 'Letta solo su questo dispositivo. La foto non viene mai salvata né inviata.',
      photoNeedsModel: 'Per leggere una foto serve il modello sul dispositivo.',
      demo: 'Nella demo, un portale sintetico invia nuovi risultati ogni volta che Lei controlla.',
    },
    calm: {
      title: 'Come preferisce vedere i nuovi risultati?',
      body: 'Ad alcune persone piace vedere subito i risultati. Altre preferiscono sentirli prima dal proprio team di cura. Può cambiare questa scelta in qualsiasi momento.',
      afterCall: 'Mostrami i risultati solo dopo la chiamata del mio team',
      afterCallHint:
        'I nuovi risultati aspettano qui. Inclusion glielo ricorda dopo {days} giorni.',
      explain: 'Mostrami i risultati con le spiegazioni',
      explainHint:
        'I nuovi risultati compaiono subito, con parole semplici e domande per il Suo team.',
      current: 'La Sua scelta: {choice}',
      change: 'Cambia',
    },
    today: {
      none: 'Niente di nuovo dall’ultima volta.',
      newOne: '1 nuovo risultato da leggere.',
      newOther: '{count} nuovi risultati da leggere.',
      open: 'Apri i nuovi risultati',
    },
    held: {
      title: 'Ci sono risultati che La aspettano',
      bodyOne:
        '1 nuovo risultato La aspetta. Ha scelto di vedere i risultati dopo la chiamata del Suo team.',
      bodyOther:
        '{count} nuovi risultati La aspettano. Ha scelto di vedere i risultati dopo la chiamata del Suo team.',
      called: 'Il mio team ha chiamato: mostrali',
      later: 'Ricordamelo più tardi',
      reminder: 'Sono passati alcuni giorni. Il Suo team L’ha chiamata?',
    },
    notify: {
      title: 'Inclusion',
      body: 'C’è qualcosa che La aspetta in Inclusion.',
    },
    empty: {
      title: 'Ancora nessun nuovo risultato',
      body: 'Quando il Suo portale ha un nuovo risultato, controlli qui. Inclusion mostra solo ciò che è nuovo dall’ultima volta.',
    },
    delivery: {
      from: 'Da {source}, {date}',
      statusNew: 'Nuovo',
      statusSeen: 'Aperto',
      statusAdded: 'Aggiunto ai Suoi dati',
      backfillOne: 'Anche 1 valore precedente è stato aggiunto alla Sua cronologia.',
      backfillOther: 'Anche {count} valori precedenti sono stati aggiunti alla Sua cronologia.',
      droppedOne: '1 riga della foto non è stata verificata ed è stata esclusa.',
      droppedOther: '{count} righe della foto non sono state verificate e sono state escluse.',
    },
    labs: {
      title: 'Valori di laboratorio',
      flag: {
        LOW: 'Sotto l’intervallo del laboratorio',
        HIGH: 'Sopra l’intervallo del laboratorio',
        IN_RANGE: 'Dentro l’intervallo del laboratorio',
        NO_RANGE: 'Nessun intervallo inviato dal laboratorio',
      },
      range: 'Intervallo del laboratorio: da {low} a {high}',
      rangeLow: 'Intervallo del laboratorio: {low} o più',
      rangeHigh: 'Intervallo del laboratorio: fino a {high}',
      change: {
        FIRST: 'Questo è il primo valore nella Sua cronologia.',
        UP: 'In aumento rispetto a {from} del {date}.',
        DOWN: 'In calo rispetto a {from} del {date}.',
        SAME: 'Uguale a quello del {date}.',
        back: 'Di nuovo dentro l’intervallo del laboratorio.',
        out: 'Ora fuori dall’intervallo del laboratorio.',
      },
      trendLabel: '{test}: i Suoi valori nel tempo',
      date: 'Data',
      value: 'Valore',
    },
    reports: {
      title: 'Referti',
      badge: 'Letto solo su questo dispositivo',
      changedTitle: 'Cosa è cambiato dall’ultima volta',
      changedHint: 'Copiato parola per parola dal Suo referto.',
      impression: 'Conclusioni',
      comparison: 'Confrontato con',
      fullReport: 'Mostra il referto completo',
      noReading:
        'Inclusion non ha trovato le frasi di sintesi in questo referto. Il referto completo è qui sotto.',
      droppedOne: '1 frase è stata esclusa perché non era nel referto parola per parola.',
      droppedOther:
        '{count} frasi sono state escluse perché non erano nel referto parola per parola.',
    },
    questions: {
      title: 'Domande per il Suo team di cura',
      hint: 'Pronte per la Sua prossima chiamata o visita.',
      titleFor: 'Domande per {name}',
    },
    doorNews: {
      one: '1 studio è cambiato con i Suoi nuovi risultati',
      other: '{count} studi sono cambiati con i Suoi nuovi risultati',
    },
    notMeaning: 'Inclusion non dice cosa significa questo per Lei. Lo farà il Suo team di cura.',
    add: 'Aggiungi questi valori ai miei dati',
    addHint: 'Le Sue corrispondenze con gli studi si aggiornano subito, su questo dispositivo.',
    addedNone: 'Valori aggiunti. Nessuna regola degli studi è cambiata.',
    addedNoTrials:
      'Valori aggiunti. Controlli gli studi per vedere come influiscono sulle Sue corrispondenze.',
    doors: {
      leadBack: 'Il Suo valore di {test} è tornato a {value}.',
      leadNow: 'Il Suo valore di {test} ora è {value}.',
      passOne: 'Ora le regole su {group} di 1 studio sono soddisfatte.',
      passOther: 'Ora le regole su {group} di {count} studi sono soddisfatte.',
      failOne: 'Le regole su {group} di 1 studio non sono più soddisfatte.',
      failOther: 'Le regole su {group} di {count} studi non sono più soddisfatte.',
      openedTitle: 'Studi che si sono avvicinati',
      closedTitle: 'Studi che si sono allontanati',
      viewTrials: 'Vedi i Suoi studi',
      groups: {
        BLOOD_COUNT: 'emocromo',
        KIDNEY: 'funzione renale',
        LIVER: 'funzione epatica',
        HEART: 'funzione cardiaca',
        TUMOR_MARKER: 'marcatori tumorali',
        IMAGING: 'esami di imaging',
        PATHOLOGY: 'anatomia patologica',
      },
    },
    explain: {
      ask: 'Che cos’è l’esame {test}?',
      title: 'Su questo esame',
      cloud: 'Domanda pubblica, risposta nel cloud',
      device: 'Risposta su questo dispositivo',
      glossary: 'Dal glossario integrato',
      hint: 'Viene chiesto solo il nome dell’esame. Nessuno dei Suoi risultati viene inviato.',
      loading: 'Ricerca in corso…',
      disclaimer: 'Informazione generale, non riguarda il Suo risultato.',
    },
    q: {
      whatChanged: 'Il mio referto dice «{quote}» Può spiegarmi cosa significa per me?',
      compareLast: 'Come si confronta questo referto con il precedente?',
      term: 'Cosa significa «{term}» nel mio referto?',
      nextSteps:
        'Questo referto cambia il mio piano di cura o la data del mio prossimo esame di imaging?',
      trials: 'Questo referto potrebbe cambiare gli studi clinici a cui potrei partecipare?',
      labOutside:
        'Il mio valore di {test} è fuori dall’intervallo del laboratorio. Cosa significa per il mio prossimo trattamento?',
      labChange:
        'Il mio valore di {test} è passato da {from} a {to}. Come interpreta questo cambiamento?',
      labTrials: 'I miei nuovi risultati cambiano gli studi clinici a cui potrei partecipare?',
    },
    agenda: {
      held: 'Chieda al Suo team di cura dei nuovi risultati ({count}) che ha scelto di sentire prima da loro.',
      unread: 'Chieda del Suo referto del {date}: Inclusion non ha trovato la sintesi.',
      doorsClosed:
        'Chieda come i nuovi risultati influiscono sugli studi: {count} si sono allontanati.',
      doorsOpened: 'Chieda degli studi che i nuovi risultati hanno avvicinato: {count}.',
    },
  },
  resultsTests: {
    anc: {
      name: 'Conta assoluta dei neutrofili (ANC)',
      body: 'I neutrofili sono globuli bianchi che combattono le infezioni. L’ANC conta quanti ce ne sono nel sangue. Alcune cure per il cancro la abbassano per un periodo, per questo il team di cura la controlla prima di ogni trattamento.',
    },
    platelets: {
      name: 'Conta delle piastrine',
      body: 'Le piastrine sono piccole cellule del sangue che aiutano il sangue a coagulare e a fermare le perdite di sangue. Alcune cure per il cancro ne abbassano il numero per un periodo, per questo viene controllato spesso.',
    },
    hemoglobin: {
      name: 'Emoglobina',
      body: 'L’emoglobina è la proteina dei globuli rossi che porta l’ossigeno in tutto il corpo. Un livello basso si chiama anemia e può far sentire stanchi.',
    },
    wbc: {
      name: 'Conta dei globuli bianchi (leucociti)',
      body: 'I globuli bianchi aiutano il corpo a combattere le infezioni. Questo esame li conta tutti insieme. L’ANC conta un solo tipo, i neutrofili.',
    },
    creatinine_clearance: {
      name: 'Clearance della creatinina',
      body: 'Questo esame mostra quanto bene i reni eliminano dal sangue una sostanza di scarto chiamata creatinina. Il team di cura lo usa per scegliere dosi sicure di alcuni farmaci.',
    },
    egfr_kidney: {
      name: 'Velocità di filtrazione glomerulare stimata (eGFR)',
      body: 'L’eGFR stima quanto bene i reni filtrano il sangue. Si calcola da un esame del sangue per la creatinina, insieme all’età e al sesso.',
    },
    creatinine: {
      name: 'Creatinina nel sangue',
      body: 'La creatinina è una sostanza di scarto dei muscoli che i reni eliminano. Il suo livello nel sangue aiuta a mostrare quanto bene funzionano i reni.',
    },
    bilirubin: {
      name: 'Bilirubina totale',
      body: 'La bilirubina è una sostanza gialla che si forma quando i globuli rossi vecchi si scompongono. Il fegato la elimina, quindi questo esame aiuta a mostrare quanto bene funziona il fegato.',
    },
    ast: {
      name: 'AST (aspartato aminotransferasi)',
      body: 'L’AST è un enzima che si trova soprattutto nel fegato. Quando le cellule del fegato sono irritate, ne passa di più nel sangue. Fa parte dei normali esami del fegato.',
    },
    alt: {
      name: 'ALT (alanina aminotransferasi)',
      body: 'L’ALT è un enzima che si trova soprattutto nel fegato. Quando le cellule del fegato sono irritate, ne passa di più nel sangue. Fa parte dei normali esami del fegato.',
    },
    lvef: {
      name: 'Frazione di eiezione del ventricolo sinistro (FEVS)',
      body: 'La FEVS è la parte di sangue che la camera principale di pompaggio del cuore spinge fuori a ogni battito. Si misura con un’ecografia del cuore o con un esame di imaging, spesso prima e durante alcuni trattamenti.',
    },
    cea: {
      name: 'CEA (antigene carcinoembrionario)',
      body: 'Il CEA è una proteina prodotta da alcuni tumori. Il team di cura può misurarlo nel sangue nel tempo per aiutare a seguire alcuni tumori. Un solo valore dice poco da solo, e anche altri fattori possono modificarlo.',
    },
    ca153: {
      name: 'CA 15-3',
      body: 'Il CA 15-3 è una proteina prodotta da alcuni tumori del seno. Il team di cura può misurarlo nel tempo, insieme agli esami di imaging e alle visite. Anche altri fattori possono modificarlo.',
    },
    ca2729: {
      name: 'CA 27.29',
      body: 'Il CA 27.29 è una proteina prodotta da alcuni tumori del seno. Come il CA 15-3, il team di cura può seguirlo nel tempo con esami di imaging e visite.',
    },
    ct: {
      name: 'Tomografia computerizzata (TC)',
      body: 'La TC usa i raggi X e un computer per creare immagini dettagliate dell’interno del corpo. Un radiologo legge le immagini e scrive il referto.',
    },
    mri: {
      name: 'Risonanza magnetica (RM)',
      body: 'La RM usa un magnete potente e onde radio, non raggi X, per creare immagini dettagliate, spesso del cervello, della colonna vertebrale o del fegato.',
    },
    pet: {
      name: 'Tomografia a emissione di positroni (PET)',
      body: 'La PET usa una piccola quantità di uno zucchero radioattivo per mostrare dove le cellule sono molto attive. Spesso si fa insieme a una TC.',
    },
    pathology: {
      name: 'Referto di anatomia patologica',
      body: 'Un anatomopatologo esamina al microscopio il tessuto prelevato con una biopsia o un intervento chirurgico. Il referto descrive le cellule e i risultati di esami speciali.',
    },
  },
  resultsGlossary: {
    terms: {
      nodule: {
        name: 'Nodulo',
        body: 'Una piccola macchia o un piccolo rigonfiamento rotondo visto in un esame di imaging. I noduli hanno molte cause, e molti non sono un tumore. È il team di cura a decidere cosa fare.',
      },
      lesion: {
        name: 'Lesione',
        body: 'Qualsiasi area di tessuto che appare diversa dal normale in un esame di imaging o al microscopio. La parola da sola non dice di cosa si tratta.',
      },
      mass: {
        name: 'Massa',
        body: 'Un rigonfiamento o una crescita visti in un esame di imaging, di solito più grandi di un nodulo.',
      },
      lymphNode: {
        name: 'Linfonodo',
        body: 'Piccoli organi a forma di fagiolo che fanno parte del sistema immunitario. I referti dicono spesso se sembrano ingrossati.',
      },
      effusion: {
        name: 'Versamento',
        body: 'Liquido in più in uno spazio del corpo, per esempio intorno ai polmoni (versamento pleurico).',
      },
      sclerotic: {
        name: 'Sclerotico',
        body: 'Descrive un’area di osso che appare più densa o più bianca del solito in un esame di imaging.',
      },
      lytic: {
        name: 'Litico',
        body: 'Descrive un’area di osso che appare più sottile o più scura del solito in un esame di imaging.',
      },
      enhancing: {
        name: 'Captazione del contrasto',
        body: 'Un’area che appare più chiara dopo che è stato dato un mezzo di contrasto durante l’esame.',
      },
      opacity: {
        name: 'Opacità',
        body: 'Un’area velata o bianca in un’immagine dei polmoni. Ha molte cause possibili.',
      },
      characterize: {
        name: 'Troppo piccolo per essere caratterizzato',
        body: 'La macchia è troppo piccola perché il radiologo possa dire cos’è con questo esame.',
      },
      impression: {
        name: 'Conclusioni',
        body: 'La sintesi del radiologo alla fine di un referto: i punti principali.',
      },
      comparison: {
        name: 'Confronto',
        body: 'L’esame precedente che il radiologo ha guardato, per vedere cosa è cambiato.',
      },
      intracranial: {
        name: 'Intracranico',
        body: 'All’interno del cranio, nel cervello o intorno a esso.',
      },
      lobe: {
        name: 'Lobo',
        body: 'Una parte di un organo. Il polmone destro ha tre lobi e il polmone sinistro ne ha due.',
      },
    },
  },
} satisfies Translation;
