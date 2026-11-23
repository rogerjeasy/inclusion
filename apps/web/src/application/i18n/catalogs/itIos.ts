// Italian copy used only by the iOS app (translation of enIos.ts). Never "idoneo" (invariant I7).
import type { NativeTranslation } from './native';

export const itIos: NativeTranslation = {
  ios: {
    capability: {
      rulesHint:
        'Questo dispositivo non può usare l’IA sul dispositivo in questo momento. Le regole controllano comunque ogni studio; alcune domande restano aperte.',
      open: 'Vedi dove funziona l’IA',
    },
    model: {
      title: 'IA su questo dispositivo',
      lede: 'Inclusion risponde alle domande degli studi con Apple Intelligence, su questo dispositivo. Ecco cosa serve.',
      available: 'Pronta. Le domande degli studi e i referti vengono letti su questo dispositivo.',
      downloading:
        'Apple Intelligence sta scaricando il suo modello. Tieni il dispositivo connesso al Wi-Fi e in carica. Può volerci un po’.',
      notEnabled:
        'Apple Intelligence è disattivata. Attivala in Impostazioni, alla voce Apple Intelligence e Siri, poi torna qui.',
      notEligible:
        'Questo dispositivo non può usare Apple Intelligence. Le regole controllano comunque ogni studio, e alcune domande restano aperte per il tuo team di cura.',
      unavailable: 'L’IA di questo dispositivo non è pronta al momento. Riprova più tardi.',
      requirements: 'Cosa serve all’IA sul dispositivo',
      reqDevice:
        'Un dispositivo che supporta Apple Intelligence: iPhone 15 Pro o successivo, oppure un iPad o un Mac con chip M1 o successivo',
      reqEnabled: 'Apple Intelligence attivata in Impostazioni',
      reqModel: 'Il modello di Apple Intelligence scaricato (si scarica da solo con il Wi-Fi)',
      met: 'Fatto',
      notMet: 'Non ancora',
      unknown: 'Non ancora noto',
      openSettings: 'Apri Impostazioni',
      checking: 'Nuovo controllo ogni pochi secondi…',
      warmUp: 'Prepara l’IA ora',
      warming: 'Preparazione dell’IA…',
      warm: 'L’IA è pronta a rispondere.',
      cloudNote:
        'Se questo dispositivo non può usare l’IA, puoi attivare il backup privato nel cloud in «Dove funziona l’IA».',
    },
    airplane: {
      title: 'Sfida modalità aereo',
      lede: 'Verificalo tu: Inclusion controlla gli studi senza internet, perché tutto avviene su questo dispositivo.',
      start: 'Inizia la sfida modalità aereo',
      step1: 'Attiva la modalità aereo. Apri il Centro di Controllo e tocca l’aereo.',
      online: 'Questo dispositivo è ancora online.',
      offline: 'Questo dispositivo è offline.',
      step2: 'Ora controlla gli studi, senza internet.',
      run: 'Controlla gli studi offline',
      needOffline: 'Attiva prima la modalità aereo.',
      needFacts: 'Conferma prima i tuoi dati, così c’è qualcosa da controllare.',
      running: 'Controllo degli studi su questo dispositivo…',
      proofTitle: 'La prova, dal registro della privacy',
      proof:
        'Durante la sfida: {onDevice} controlli con l’IA su questo dispositivo · {requests} richieste di rete · {patient} con i tuoi dati.',
      done: 'Fatto. Inclusion ha controllato {trials} studi senza internet.',
      doneBody: 'Ora puoi disattivare la modalità aereo.',
    },
    lock: {
      title: 'Blocca Inclusion',
      body: 'Chiedi Face ID, Touch ID o il codice per aprire Inclusion. I tuoi dati sono sempre cifrati su questo dispositivo.',
      toggle: 'Blocca con {method}',
      faceID: 'Face ID',
      touchID: 'Touch ID',
      opticID: 'Optic ID',
      passcode: 'il tuo codice',
      after: 'Blocca dopo aver lasciato Inclusion per',
      immediately: 'Subito',
      minute: '1 minuto',
      minutes: '{minutes} minuti',
      unavailable: 'Imposta un codice su questo dispositivo per usare il blocco.',
      locked: 'Inclusion è bloccata',
      lockedBody: 'Sblocca per vedere i tuoi dati e i risultati.',
      unlock: 'Sblocca',
      reason: 'Sblocca Inclusion per vedere i tuoi dati sanitari.',
    },
    notify: {
      quiet: 'Inclusion ha una novità',
      reminder: 'Uno studio che ti interessa potrebbe essere possibile da domani.',
      remind: 'Ricordamelo il giorno prima',
      reminderSet: 'Promemoria per il {date}. Non mostrerà dettagli medici.',
      reminderCancel: 'Annulla il promemoria',
      reminderDenied: 'Le notifiche di Inclusion sono disattivate. Puoi attivarle in Impostazioni.',
      reminderFailed: 'Non è stato possibile impostare il promemoria. Riprova.',
      watchTitle: 'Controllo delle modifiche',
      watchBody:
        'Quando uno studio cambia le sue regole, Inclusion lo ricontrolla su questo dispositivo. Ricevi un avviso solo se uno studio salvato o che potrebbe fare per te cambia gruppo. L’avviso dice solo «Inclusion ha una novità».',
      watchToggle: 'Avvisami quando cambia uno studio che seguo',
      lockScreen: 'Gli avvisi non mostrano mai dettagli medici sulla schermata di blocco.',
      allow: 'Consenti le notifiche',
      denied: 'Le notifiche di Inclusion sono disattivate in Impostazioni.',
    },
    amend: {
      changedOn: 'Questo studio ha cambiato i suoi criteri il {date}.',
      changed: 'Questo studio ha cambiato i suoi criteri.',
      added: 'Nuova regola',
      removed: 'Regola tolta',
      changedRule: 'Regola cambiata',
      before: 'Prima: «{text}»',
      after: 'Ora: «{text}»',
      groupChanged: 'Il tuo gruppo è cambiato: {from} → {to}.',
      groupSame: 'Il tuo gruppo non è cambiato: {group}.',
      groupNew: 'Nuovo per te: {group}.',
      sites: '{count} centri che arruolano sono stati aggiunti o riaperti.',
      homeTitle: 'Sono cambiati studi che segui',
      homeBody: 'Con l’ultima lista di studi, questi studi hanno cambiato gruppo per te:',
      gone: 'Non più nella lista',
      shift: '{from} → {to}',
    },
    families: {
      row: '{label}: {count} studi simili',
      unnamed: '{count} studi simili',
      show: 'Mostra gli studi simili',
      hide: 'Nascondi gli studi simili',
    },
    trial: {
      sitesClosed: 'Altri {count} centri non arruolano ancora o hanno chiuso.',
    },
    config: {
      off: 'Per ora questa funzione è disattivata.',
      updateTitle: 'Aggiorna Inclusion',
      updateBody:
        'Questa versione non si può più usare. Aggiorna Inclusion dall’App Store per continuare a controllare gli studi in sicurezza.',
      updateButton: 'Apri l’App Store',
    },
    telemetry: {
      title: 'Conteggi anonimi',
      usage: 'Condividi conteggi d’uso anonimi',
      usageBody:
        'Conta che strada ha fatto ogni controllo con l’IA (questo dispositivo, backup nel cloud o solo regole), quanto è durato e perché. Mai i tuoi dati, le tue domande, gli studi o il luogo.',
      impact: 'Conta i miei controlli nei totali pubblici',
      impactBody:
        'Aggiunge uno ai contatori pubblici: controlli fatti, riepiloghi condivisi e contatti con gli studi. Nessuna malattia, nessuno studio e nessun luogo.',
      demo: 'La demo non si aggiunge mai ai totali pubblici.',
    },
    reportCard: {
      nav: 'Pagella dei modelli',
      title: 'Quanto l’IA è d’accordo con gli esperti',
      lede: 'Misurato su {size} domande etichettate da esperti ({benchmark}). Sono mostrati solo risultati pubblicati.',
      notMeasured: 'Non ancora misurato',
      agreement: 'D’accordo con gli esperti: {value}',
      unsafe: 'Errori che potrebbero trarre in inganno: {value}',
      unknownRate: 'Domanda lasciata aperta: {value}',
      measured: 'Misurato su {n} domande, {date}.',
      thisDevice: 'Questo dispositivo',
      missing: 'La pagella non è in questa versione.',
      backends: {
        'apple-foundation-models': 'Apple Intelligence (iPhone, iPad, Mac)',
        'gemini-nano-android': 'Gemini Nano (Android)',
        'gemini-nano-web': 'Gemini Nano (Chrome)',
        'cloud-judge': 'Backup privato nel cloud (Gemini)',
        'rules-only': 'Solo regole, senza IA',
      },
    },
    pdf: {
      share: 'Condividi il riepilogo in PDF',
      failed: 'Non è stato possibile creare il PDF. Riprova.',
      page: 'Pagina {n} di {total}',
      rules: 'Regole: {pass} vanno bene · {open} sconosciute · {fail} non vanno bene',
      site: 'Centro che arruola più vicino: {site}',
      sites: 'Centri che arruolano: {count}',
      disagree: 'Documenti che non concordano',
      calendarLine: '{title} ({id}): possibile dal {date}',
      stale: 'Scheda aggiornata il {date}: chiama prima di metterti in viaggio.',
    },
    export: {
      title: 'Importa un’esportazione di Apple Salute',
      body: 'Nell’app Salute, tocca la tua foto e poi «Esporta tutti i dati sanitari». Scegli qui il file export.zip, oppure la sua cartella clinical-records. Vengono letti solo i documenti clinici, su questo dispositivo.',
      zip: 'Scegli export.zip',
      folder: 'Scegli una cartella',
      NOT_EXPORT:
        'Questa non è un’esportazione di Apple Salute. Scegli il file export.zip o la sua cartella clinical-records.',
      TOO_LARGE: 'Questa esportazione è troppo grande per essere letta su questo dispositivo.',
    },
    contradiction: {
      question: 'I miei documenti non concordano su {fact}: qual è il risultato giusto?',
      suggested: 'Biopsia più recente: suggerita',
      newest: 'La più recente',
      line: '{source}, {date}',
    },
    night: {
      theme: 'Notte (poca luce)',
      body: 'Scuro, con colori tenui e senza movimento, per leggere a tarda sera.',
    },
    resume: {
      paused: 'Il controllo è in pausa. Riprende da dove si era fermato quando torni.',
    },
    qa: {
      unavailable:
        'Serve l’IA di questo dispositivo, e non è ancora pronta. Puoi comunque leggere ogni regola in questa pagina.',
    },
    purposes: {
      ROUTING_TELEMETRY: 'Conteggi d’uso anonimi (nessun dato personale)',
      IMPACT_COUNT: 'Totali pubblici: uno in più (nessun dato personale)',
      PUSH_REGISTRATION: 'Avvisi sulla lista degli studi (uguali per tutti)',
    },
    infoPlist: {
      NSCameraUsageDescription:
        'Inclusion usa la fotocamera per leggere un referto medico su questo dispositivo. La foto non viene mai salvata né inviata.',
        'Inclusion usa la fotocamera per scansionare il codice di abbinamento di un cerchio familiare. Niente di ciò che vede viene caricato.',
      NSFaceIDUsageDescription:
        'Inclusion usa Face ID per bloccare i tuoi dati sanitari su questo dispositivo.',
      NSHealthShareUsageDescription:
        'Inclusion legge i tuoi documenti sanitari su questo dispositivo per vedere quali studi clinici potrebbero fare per te. Non viene caricato nulla.',
      NSHealthClinicalHealthRecordsShareUsageDescription:
        'Inclusion legge i tuoi documenti sanitari su questo dispositivo per vedere quali studi clinici potrebbero fare per te. Non viene caricato nulla.',
    },
  },
};
