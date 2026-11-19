// Italian copy for the remote controls, Amendment Watch, trial families, Report Snap, reminders,
// the Airplane Challenge, the vault lock, the brief PDF and the Model Report Card (translation of
// enFeatures.ts). Never "idoneo" or "eleggibile" (invariant I7).
import type { Translation } from '../translate';

export const itFeatures = {
  config: {
    turnedOff: 'Per ora è disattivato.',
    turnedOffBody: 'Tutto il resto di Inclusion funziona ancora. Riprovi più tardi.',
    updateTitle: 'Aggiorni Inclusion',
    updateBody:
      'Questa versione di Inclusion è troppo vecchia per essere usata. Ricarichi la pagina per avere l’ultima versione. I suoi dati restano su questo dispositivo.',
    updateButton: 'Ricarica',
    updateVersion: 'Questa versione: {current}. Necessaria: {minimum} o più recente.',
  },
  counts: {
    title: 'Conteggi anonimi',
    lede: 'Due conteggi facoltativi ci aiutano a capire come funziona Inclusion su dispositivi reali. Ognuno è solo un totale sul nostro server, mai una scheda su di lei.',
    usageLabel: 'Condividi conteggi d’uso anonimi',
    usageBody:
      'Conta quale strada ha preso ogni verifica dell’IA (su questo dispositivo, nella riserva cloud privata o solo regole), quanto è durata e perché è stata usata una riserva. Inviato al massimo una volta per controllo.',
    impactLabel: 'Conta i miei controlli nei totali pubblici',
    impactBody:
      'Aggiunge uno ai totali pubblici di controlli fatti, riepiloghi condivisi e tocchi su «Contatta questo studio». Disattivato finché non lo attiva.',
    impactDemo: 'I controlli fatti nella demo non vengono mai contati nei totali pubblici.',
    never:
      'Mai inviati: i suoi dati, le sue domande, quali studi ha guardato né l’ora del giorno. Ogni invio è elencato nel registro qui sotto.',
  },
  amend: {
    title: 'Cosa è cambiato in questo studio',
    updatesTitle: 'Novità sui suoi studi',
    updatesBody: 'Con l’ultimo elenco di studi, questi studi sono cambiati per lei:',
    changedOn: 'Criteri cambiati il {date}.',
    changed: 'Criteri cambiati.',
    sitesOne: '{count} centro dello studio è cambiato.',
    sitesOther: '{count} centri dello studio sono cambiati.',
    groupChanged: 'Il suo gruppo: {from} → {to}.',
    groupSame: 'Il suo gruppo non è cambiato.',
    sectionChangedOn: 'Questo studio ha cambiato i criteri il {date}.',
    sectionChanged: 'Questo studio ha cambiato i criteri nell’ultimo elenco di studi.',
    kinds: {
      ADDED: 'Nuova regola',
      REMOVED: 'Regola tolta',
      CHANGED: 'Regola cambiata',
    },
    before: 'Prima',
    after: 'Ora',
    noWording: 'Il testo del registro per questa modifica non è disponibile.',
    source:
      'Dal registro pubblico. Inclusion ha ricontrollato i suoi dati su questo dispositivo; solo il team dello studio può confermarlo.',
    chip: 'Cambiato il {date}',
    see: 'Vedi cosa è cambiato',
  },
  family: {
    title: '{label}: {count} studi simili',
    defaultLabel: 'Una famiglia di studi',
    lede: 'Questi studi provano lo stesso tipo di trattamento per lo stesso tumore. Ognuno ha le sue regole e i suoi centri.',
    chip: 'Studi simili',
    show: 'Mostra tutti i {count}',
    hide: 'Nascondili',
  },
  recheck: {
    partial:
      'L’ultima modifica è stata controllata su {count} studi su {total}: solo quelli che usano ciò che è cambiato. Gli altri restano come erano.',
  },
  publicBrowse: {
    noLocation:
      'Per la distanza serve il suo codice postale, che resta sul suo dispositivo. Provi la demo o crei un account per aggiungerlo.',
    tryTitle: 'Controlli gli studi con i suoi dati',
    tryBody:
      'Per sfogliare non le serve nulla. Per vedere quali di questi studi potrebbero corrispondere, aggiunga i suoi dati nella demo o nel suo account. Restano su questo dispositivo.',
    back: 'Tutti gli studi',
    cta: 'Sfogli tutti gli studi, senza account',
  },
  reportCard: {
    title: 'Pagella dei modelli',
    lede: 'Quanto spesso ogni IA giudice ha concordato con le risposte degli esperti sulle stesse domande di prova pubblicate. Gli errori pericolosi sono quelli che contano di più: una risposta che avvicinerebbe per sbaglio uno studio a una corrispondenza.',
    none: 'Non sono ancora stati pubblicati risultati.',
    benchmark: 'Set di prova: {benchmark}, {count} domande.',
    backend: 'Giudice',
    agreement: 'D’accordo con gli esperti',
    unsafe: 'Errori pericolosi',
    unknown: 'Risposte «sconosciuto»',
    measured: 'Misurato',
    n: '({count} domande)',
    notMeasured: 'Non ancora misurato',
    thisDevice: 'Questo browser',
    how: 'Misurato dalla valutazione aperta nel repository di Inclusion, mai stimato. Una risposta «sconosciuto» è sicura: la domanda va al suo team di cura.',
    backends: {
      'gemini-nano-web': 'Gemini Nano in Chrome',
      'gemini-nano-android': 'Gemini Nano su Android',
      'apple-foundation-models': 'Modello Apple sul dispositivo',
      'cloud-judge': 'Riserva cloud privata',
      'rules-only': 'Solo regole (senza IA)',
    },
  },
  reminder: {
    remind: 'Ricordamelo in questa data',
    on: 'Promemoria attivo',
    ics: 'Aggiungi i miei promemoria al calendario',
    icsHint:
      'Il file del calendario dice solo «{title}» in ogni data: nessun nome di studio e nessun dettaglio medico.',
    notifyAsk: 'Avvisami anche in questo browser',
    notifyOn: 'Le notifiche sono attive in questo browser. Dicono solo «{title}».',
    notifyDenied:
      'Questo browser blocca le notifiche di Inclusion. I promemoria compaiono comunque qui quando apre l’app.',
    notifyUnsupported:
      'Questo browser non può mostrare notifiche. I promemoria compaiono comunque qui quando apre l’app.',
    inApp: 'Sul web, i promemoria compaiono quando apre Inclusion.',
    notifyTitle: 'Inclusion ha una novità',
    notifyBody: 'Apra Inclusion per vederla.',
    arrivedTitle: 'Uno studio che le interessa potrebbe essere possibile ora',
    arrivedBody:
      'È la prima data possibile, secondo i suoi documenti. Solo il team dello studio può confermarlo.',
    dismiss: 'Rimuovi il promemoria',
  },
  airplane: {
    online: 'Questo dispositivo è online in questo momento.',
    offline: 'Questo dispositivo è offline.',
    start: 'Inizia la sfida',
    retry: 'Riprova',
    again: 'Ripeti la sfida',
    stillOnline:
      'È ancora online. Attivi la modalità aereo (o spenga il Wi-Fi), poi riprovi. La sfida parte da sola appena è offline.',
    noFacts: 'Prima aggiunga e confermi alcuni dati, così c’è qualcosa da controllare.',
    noTrials:
      'L’elenco degli studi non è ancora su questo dispositivo. Si colleghi a internet una volta per scaricarlo, poi riprovi.',
    needs: 'Prima servono dati confermati e l’elenco degli studi su questo dispositivo.',
    running: 'Offline. Controllo di {trials} studi su questo dispositivo…',
    doneTitle: 'Fatto senza internet: {trials} studi controllati su questo dispositivo.',
    proofDeviceOne: '{count} verifica dell’IA su questo dispositivo',
    proofDeviceOther: '{count} verifiche dell’IA su questo dispositivo',
    proofPatientOne: '{count} richiesta con i suoi dati',
    proofPatientOther: '{count} richieste con i suoi dati',
    proofNetworkOne: '{count} altra richiesta di rete tentata (non è potuta uscire)',
    proofNetworkOther: '{count} altre richieste di rete tentate (nessuna è potuta uscire)',
    proofSource:
      'Contati dal registro della privacy qui sotto, che elenca ogni richiesta fatta da questa app.',
  },
  lock: {
    title: 'Blocco con impronta, volto o PIN',
    lede: 'Con il blocco attivo, il suo spazio si apre solo dopo che questo dispositivo ha verificato che è lei. Si blocca di nuovo dopo 5 minuti di assenza.',
    on: 'Il blocco è attivo.',
    off: 'Il blocco è disattivato.',
    turnOn: 'Attiva il blocco',
    turnOff: 'Disattiva il blocco',
    lockNow: 'Blocca ora',
    passkeyName: 'Blocco di Inclusion su questo dispositivo',
    failed: 'Non ha funzionato. Riprovi.',
    unsupported:
      'Questo browser non può usare impronta, volto o PIN per bloccare Inclusion. I suoi dati restano comunque cifrati con una chiave che questo browser non può esportare. Per tenere fuori gli altri, blocchi il dispositivo o usi un browser che supporta le passkey.',
    noAuthenticator:
      'Questo dispositivo non ha impronta, volto o PIN di blocco schermo che il browser possa usare. I suoi dati restano comunque cifrati con una chiave che questo browser non può esportare. Imposti un blocco schermo su questo dispositivo per usare questa funzione.',
    encrypted:
      'Tutto ciò che Inclusion conserva qui è cifrato su questo dispositivo. Il blocco aggiunge un controllo che sia lei prima di mostrare qualsiasi cosa. Non sono coinvolti account né server.',
    lockedTitle: 'Inclusion è bloccato',
    lockedBody: 'Usi impronta, volto o PIN del dispositivo per aprire il suo spazio.',
    unlock: 'Sblocca',
  },
  briefPlus: {
    suggested: 'Valore più recente: suggerito',
    useSuggested: 'Usa il valore più recente',
    questionDisputed: '(i suoi documenti non concordano: quale valore è giusto ora?)',
    disputesTitle: 'Documenti in disaccordo',
    disputeCurrent: 'in uso ora: {value}',
    criteria: '{rules}, {open}',
    criteriaRulesOne: '{met} su {total} regola soddisfatta',
    criteriaRulesOther: '{met} su {total} regole soddisfatte',
    criteriaOpenOne: '{count} ancora aperta',
    criteriaOpenOther: '{count} ancora aperte',
    nearby: 'Centri di reclutamento vicini:',
    nothingToSend:
      'Ancora niente da inviare: risponda ad almeno una domanda con un valore adatto, o scriva una nota.',
  },
  pdf: {
    button: 'Condividi o salva come PDF',
    shared: 'Condiviso da questo dispositivo.',
    saved: 'Salvato su questo dispositivo come PDF.',
    failed: 'Non è stato possibile creare il PDF. Riprovi, o stampi la pagina.',
    footer:
      'Inclusion · creato su questo dispositivo · solo il team dello studio può confermare una corrispondenza',
    synthetic: 'Paziente fittizio (demo): non è una persona reale.',
  },
  review: {
    needsTitle: 'Qualcuno sta controllando le regole di questo studio.',
    needsBody:
      'L’elenco dei criteri dello studio è stato preparato dal registro e aspetta che un infermiere o un coordinatore di ricerca volontario lo controlli. Chieda al team dello studio di ogni regola che le sta a cuore.',
  },
  snap: {
    reading: 'Lettura della foto su questo dispositivo…',
    photoAlt: 'La sua foto del referto, con evidenziata la frase da cui viene ogni dato',
    caption:
      'Le parole evidenziate mostrano dove è stato letto il dato. La foto resta su questo dispositivo e non viene salvata.',
    noDetector:
      'Questo browser non riesce a trovare parole in una foto, quindi le frasi sono elencate qui sotto invece che evidenziate. La foto resta su questo dispositivo e non viene salvata.',
    found: 'Evidenziato nella foto',
    notPlaced: 'Non è stato possibile trovarlo nella foto: lo controlli lei',
    show: 'Mostra nella foto',
    errors: {
      DEMO_ONLY: 'La demo usa solo pazienti fittizi. Acceda per leggere il suo referto.',
      DISABLED: 'Per ora è disattivato.',
      NOT_AN_IMAGE: 'Quel file non è una foto. Scelga un’immagine JPEG o PNG di una sola pagina.',
      TOO_LARGE:
        'Quella foto è troppo grande da leggere. La scatti di nuovo, o scelga un’immagine più piccola.',
      MODEL_UNAVAILABLE:
        'Per leggere le foto serve l’IA su questo dispositivo, e non è pronta. Controlli l’IA nella pagina Privacy, oppure scriva il referto.',
      UNREADABLE:
        'Non è stato possibile leggere la foto. Riprovi con tutta la pagina in piano, con buona luce, una pagina per foto.',
      NOTHING_FOUND:
        'In questa pagina non è stato trovato nulla di ciò che Inclusion cerca. Può aggiungere i dati da sé nella pagina I suoi dati.',
    },
  },
} satisfies Translation;
