// Italian copy for Visit Loop (translation of enVisitLoop.ts). Never "idoneo" (invariant I7).
import type { Translation } from '../translate';

export const itVisitLoop = {
  visitLoop: {
    nav: 'Visite',
    eyebrow: 'Ciclo della visita',
    title: 'Le tue visite',
    lede: 'Entra con le domande giuste. Esci con le opzioni di studio aggiornate. Tutto resta su questo dispositivo.',
    careTeamDecides: 'Sono domande da fare, non consigli. Decide il tuo team di cura.',
    summaryTitle: 'Riepilogo della visita',
    upcomingTitle: 'Prossime visite',
    noVisits:
      'Nessuna visita in programma. Aggiungi il prossimo appuntamento per preparare le domande.',
    addTitle: 'Aggiungi una visita',
    editTitle: 'Modifica questa visita',
    date: 'Data',
    time: 'Ora (facoltativa)',
    clinician: 'Chi vedrai (facoltativo)',
    clinicianHint: 'Per esempio, Dott.ssa Patel',
    place: 'Dove (facoltativo)',
    placeHint: 'Ambulatorio o ospedale',
    save: 'Salva la visita',
    cancel: 'Annulla',
    edit: 'Modifica',
    delete: 'Elimina',
    addSample: 'Aggiungi una visita sintetica per oggi',
    today: 'Oggi',
    visitAt: '{date} alle {time}',
    errors: {
      DATE_INVALID: 'Inserisci la data della visita.',
      TIME_INVALID: 'Inserisci un’ora come 09:30, oppure lascia vuoto.',
      TOO_LONG: 'Accorcia i nomi (fino a 120 caratteri), oppure elimina una visita vecchia.',
    },
    reminderNote:
      'La mattina di ogni visita, Inclusion te lo ricorda. Il promemoria non dice mai di cosa si tratta.',
    ics: 'Aggiungi le mie visite al calendario',
    notifyTitle: 'Inclusion: un promemoria per oggi',
    notifyBody: 'Apri Inclusion per vederlo.',
    notifyAsk: 'Ricordamelo con una notifica',
    todayTitle: 'La tua visita è oggi',
    todayBody:
      'Le tue domande sono pronte qui sotto. Portale con te, oppure condividile con il tuo team di cura.',
    agendaTitle: 'Domande per la tua visita',
    agendaFor: 'Per la tua visita del {date}',
    agendaLede:
      'Ordinate su questo dispositivo: prima l’urgente, poi le domande che chiariscono più studi, poi i risultati da discutere.',
    agendaEmpty:
      'Ancora nessuna domanda. Prima controlla gli studi: Inclusion troverà i dati che chiarirebbero più studi.',
    print: 'Stampa',
    share: 'Condividi con il mio team di cura',
    shared: 'Link cifrato pronto. Solo chi ha questo link può aprirlo, fino al {date}.',
    copy: 'Copia link',
    copied: 'Link copiato',
    shareFailed: 'Non è stato possibile creare il link. Controlla la connessione e riprova.',
    answersHint:
      'Quando il tuo team di cura risponde, approvi ogni risposta una alla volta nel riepilogo.',
    openBrief: 'Apri il riepilogo',
    urgency: {
      '3': 'Chiama ora',
      '2': 'Da chiedere a questa visita',
      '1': 'Da chiedere',
      '0': 'Buono a sapersi',
    },
    agenda: {
      openIn: 'Chiedi il tuo risultato di {fact}. Conta in {count} studi da discutere.',
      openInOne: 'Chiedi il tuo risultato di {fact}. Conta in {count} studio da discutere.',
      unknown: 'Chiedi il tuo risultato di {fact}. Decide {settles} studi.',
      unknownOne: 'Chiedi il tuo risultato di {fact}. Decide {settles} studio.',
      doorAlert:
        'Iniziare {drug} chiuderebbe {count} studi oggi ancora aperti per te. Chiedi informazioni prima della prima dose.',
      doorAlertOne:
        'Iniziare {drug} chiuderebbe {count} studio oggi ancora aperto per te. Chiedi informazioni prima della prima dose.',
      calendar: '{nctId} potrebbe aprirsi il {date}. Chiedi se i tempi della tua terapia contano.',
      nearRetest: 'Una regola su {fact} tiene chiuso {nctId}. Chiedi se è previsto un nuovo esame.',
      nearTime:
        'Un limite di tempo su {fact} tiene chiuso {nctId}. Chiedi quando potrebbe aprirsi.',
    },
    afterTitle: 'Dopo la visita',
    afterLede:
      'Fotografa il riepilogo stampato della visita, oppure scrivi le tue note. Viene letto solo su questo dispositivo e nulla viene salvato finché non confermi ogni voce.',
    photo: 'Foto del riepilogo',
    photoHint:
      'JPEG o PNG. Letto dal modello sul dispositivo; la foto non lascia mai questo dispositivo.',
    notes: 'Oppure scrivi le tue note',
    notesHint: 'Per esempio: Eco: FEVS 58%. Piano: iniziare capecitabina.',
    read: 'Leggi su questo dispositivo',
    useSample: 'Usa il riepilogo sintetico della visita',
    sampleNote: 'Demo: questo riepilogo della visita è sintetico.',
    readErrors: {
      DEMO_ONLY: 'La demo legge solo il suo riepilogo sintetico. Accedi per leggere il tuo.',
      DISABLED: 'La lettura delle foto è disattivata per ora. Scrivi invece le tue note.',
      EMPTY: 'Prima aggiungi una foto o scrivi le tue note.',
      NOT_AN_IMAGE: 'Scegli una foto JPEG o PNG.',
      TOO_LARGE: 'Questa foto è troppo grande. Scattane una più piccola.',
      MODEL_UNAVAILABLE:
        'Per leggere una foto serve il modello sul dispositivo. Scrivi le tue note, oppure scarica il modello in Privacy.',
      NOTHING_FOUND:
        'Non è stato trovato nulla da salvare. Puoi aggiungere i dati tu stesso in I tuoi dati.',
    },
    reviewTitle: 'Controlla cosa è stato trovato',
    reviewLede:
      'Conferma ogni voce che corrisponde al tuo riepilogo. Vengono salvate solo le voci confermate.',
    groupAnswers: 'Risposte alle tue domande aperte',
    groupMeds: 'Farmaci nuovi o previsti',
    groupPlans: 'Esami previsti e prossima visita',
    confirm: 'Conferma',
    confirmed: 'Confermato',
    quoteChecked: 'Trovato parola per parola nel riepilogo.',
    quoteUnchecked: 'Non è stato possibile verificarlo sulla foto. Confrontalo con il tuo foglio.',
    fromModel: 'Letto dal modello sul dispositivo',
    answersAgenda: 'Risponde a una domanda della tua lista',
    status: {
      PLANNED: 'Previsto',
      NEW: 'Iniziato',
      CURRENT: 'Prosegue',
      STOPPED: 'Sospeso',
    },
    procedures: {
      ECHO: 'Ecocardiogramma',
      CT: 'TAC',
      MRI: 'Risonanza magnetica',
      PET: 'PET',
      BONE_SCAN: 'Scintigrafia ossea',
      BIOPSY: 'Biopsia',
      SURGERY: 'Intervento chirurgico',
      RADIATION: 'Radioterapia',
      BLOOD_TEST: 'Esami del sangue',
      OTHER: 'Altro',
    },
    nextVisitLine: 'Prossima visita: {date}',
    nextVisitAdds: 'Confermandola viene aggiunta alle tue visite.',
    saveConfirmed: 'Salva le voci confermate',
    nothingConfirmed: 'Conferma almeno una voce per salvare.',
    discard: 'Ricomincia',
    saved: 'Salvato. Studi ricontrollati: {rescreened}. Ora possibile corrispondenza: {possible}.',
    medsSaved:
      'Farmaci annotati: {count}. Non vengono aggiunti alla tua storia di terapia finché non li inizi.',
    alertTitle: 'Prima della prima dose',
    alertBody: 'Iniziare {drug} chiuderebbe {count} studi oggi ancora aperti per te.',
    alertBodyOne: 'Iniziare {drug} chiuderebbe {count} studio oggi ancora aperto per te.',
    alertAsk:
      'Valuta di chiedere al tuo oncologo di questi studi prima della prima dose. Decide il tuo team di cura.',
    alertUntil: 'Visibile fino al {date}. La domanda è nella tua lista.',
    dismiss: 'Nascondi',
    openDoorCheck: 'Apri Door Check',
    alertBodyNear:
      'Iniziare {drug} chiuderebbe {count} studi oggi aperti per te, incluso uno a {km} km.',
    alertBodyOneNear: 'Iniziare {drug} chiuderebbe {count} studio oggi aperto per te, a {km} km.',
    drugAsk: 'Che cos’è {drug}?',
    drugTitle: 'Informazioni su {drug}',
    drugHint:
      'Viene chiesto solo il nome pubblico del farmaco. Non viene inviato nulla su di te o sulla tua cura.',
    drugDisclaimer: 'Informazioni generali, non sulla tua cura.',
    drugGlossaryNone:
      'Non c’è ancora una voce integrata per questo farmaco. Il tuo team di cura può spiegarti che cos’è e perché è stato scelto.',
    polish: 'Migliora la formulazione su questo dispositivo',
    polished:
      'Formulazione migliorata dal modello del dispositivo. Le domande e il loro ordine restano gli stessi.',
    polishOriginal: 'Mostra la formulazione originale',
    polishShow: 'Mostra la formulazione migliorata',
    polishUnavailable:
      'Serve l’IA di questo dispositivo, che qui non è pronta. Le domande sono complete così come sono.',
    polishNothing:
      'Il modello del dispositivo non è riuscito a migliorare la formulazione in modo sicuro, quindi resta com’è.',
    polishShareNote:
      'Il link per il tuo team di cura mantiene la formulazione standard, nella sua lingua.',
    drugGlossary: {
      ADC_OTHER:
        'Un anticorpo coniugato: un anticorpo che trova un segnale sulle cellule tumorali e porta loro direttamente un farmaco antitumorale potente.',
      ADC_TOPO1:
        'Un anticorpo coniugato che porta un inibitore della topoisomerasi I, un farmaco che impedisce alle cellule tumorali di copiare il loro DNA, direttamente alle cellule bersaglio.',
      ALK_TKI:
        'Una compressa mirata che blocca la proteina ALK, che spinge alcuni tumori del polmone con un’alterazione di ALK.',
      ANTHRACYCLINE:
        'Un tipo di chemioterapia che danneggia il DNA delle cellule che crescono in fretta. Il team spesso controlla il cuore prima e durante la cura.',
      ANTIMETABOLITE:
        'Un tipo di chemioterapia che assomiglia ai mattoni che le cellule usano per costruire il DNA, così le cellule tumorali non riescono a copiarsi.',
      ANTI_HER2_ANTIBODY:
        'Un anticorpo che si lega alla proteina HER2 delle cellule tumorali e blocca i segnali di crescita che invia.',
      ANTI_HER2_TKI:
        'Una compressa mirata che blocca il segnale di crescita HER2 dall’interno della cellula tumorale.',
      ANTI_VEGF:
        'Un farmaco che blocca il VEGF, un segnale che i tumori usano per formare nuovi vasi sanguigni.',
      AROMATASE_INHIBITOR:
        'Una compressa di terapia ormonale che abbassa gli estrogeni nel corpo bloccando l’enzima aromatasi. Si usa nel tumore al seno con recettori ormonali positivi.',
      CDK46_INHIBITOR:
        'Una compressa mirata che blocca CDK4 e CDK6, proteine che aiutano le cellule tumorali a dividersi. Di solito si dà insieme alla terapia ormonale.',
      CHEMOTHERAPY:
        'Un farmaco che uccide le cellule che crescono in fretta, come quelle tumorali, o impedisce che si dividano.',
      CTLA4_INHIBITOR:
        'Un’immunoterapia che toglie un freno del sistema immunitario chiamato CTLA-4, così può attaccare le cellule tumorali.',
      EGFR_TKI:
        'Una compressa mirata che blocca l’EGFR, un segnale di crescita che spinge alcuni tumori del polmone con un’alterazione di EGFR.',
      ENDOCRINE:
        'Una terapia ormonale che abbassa ormoni come gli estrogeni, o ne blocca l’effetto sulle cellule tumorali che ne hanno bisogno per crescere.',
      KRAS_G12C_INHIBITOR:
        'Una compressa mirata che blocca una precisa alterazione della proteina KRAS, chiamata G12C, presente in alcuni tumori.',
      MET_INHIBITOR:
        'Una compressa mirata che blocca la proteina MET, che spinge alcuni tumori con un’alterazione di MET.',
      OTHER_TARGETED:
        'Una terapia mirata: un farmaco che blocca una proteina o un segnale preciso che aiuta alcuni tumori a crescere.',
      PARP_INHIBITOR:
        'Una compressa mirata che blocca PARP, una proteina che le cellule usano per riparare il loro DNA. Si usa soprattutto nei tumori con un’alterazione di BRCA.',
      PD1_PDL1_INHIBITOR:
        'Un’immunoterapia che blocca il checkpoint PD-1 o PD-L1, così il sistema immunitario può riconoscere e attaccare le cellule tumorali.',
      PI3K_AKT_MTOR_INHIBITOR:
        'Una compressa mirata che blocca la via PI3K, AKT o mTOR, un segnale di crescita troppo attivo in alcuni tumori.',
      PLATINUM:
        'Un tipo di chemioterapia a base di platino. Si lega al DNA così le cellule tumorali non possono dividersi.',
      RET_INHIBITOR:
        'Una compressa mirata che blocca la proteina RET, che spinge alcuni tumori con un’alterazione di RET.',
      SERD: 'Una terapia ormonale che si lega al recettore degli estrogeni e lo distrugge, così gli estrogeni non alimentano più le cellule tumorali.',
      TAXANE: 'Un tipo di chemioterapia che impedisce alle cellule tumorali di dividersi in due.',
    },
    nextTitle: 'Prossima visita',
    nextNone: 'Nessuna visita in programma.',
    openVisits: 'Apri le visite',
    nextQuestions: 'Domande pronte: {count}',
    briefAgendaTitle: 'Argomenti per la visita',
    briefVisitOn: 'Visita del {date}',
  },
} satisfies Translation;
