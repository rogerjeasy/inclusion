// Italian: the Android app's own screens and system surfaces (see enAndroid.ts).

export const itAndroid = {
  android: {
    capabilityRulesHint:
      'Questo telefono non può usare l’IA sul dispositivo in questo momento. Le regole controllano comunque ogni studio; alcune domande restano aperte.',
    capabilityLabel: 'Dove vengono valutate le domande sugli studi: {state}',
    off: 'Per ora è disattivato.',
    update: {
      title: 'Aggiorni Inclusion',
      body: 'Questa versione di Inclusion è troppo vecchia per controllare gli studi in modo sicuro. La aggiorni da Google Play per continuare. I suoi dati restano su questo dispositivo.',
      button: 'Apri Google Play',
    },
    screening: {
      preparing: 'Preparazione dell’IA su questo dispositivo…',
      retrying: 'L’IA su questo dispositivo è occupata. Nuovo tentativo tra un momento…',
      pausedBusy:
        'L’IA su questo dispositivo è rimasta occupata, quindi il controllo è in pausa. Riprende da solo tra un minuto. I progressi sono salvati.',
      pausedQuota:
        'L’IA su questo dispositivo ha raggiunto il limite per ora, quindi il controllo è in pausa. Riprenderà da solo più tardi. I progressi sono salvati.',
      pausedBattery:
        'Il controllo è in pausa per risparmiare batteria. Riprenderà da solo più tardi. I progressi sono salvati.',
      pausedBackground:
        'Il controllo si è messo in pausa mentre Inclusion era in background. Riprende quando torna.',
      resume: 'Continua il controllo',
      resumed: 'Si riprende da dove il controllo si era fermato.',
    },
    notify: {
      title: 'Inclusion',
      publicText: 'Inclusion ha una novità',
      progress: 'Controllo degli studi su questo dispositivo: {done} di {total}',
      working: 'Controllo degli studi su questo dispositivo…',
      paused: 'Controllo in pausa. Apra Inclusion per continuare.',
      stop: 'Ferma',
      reminder: 'Uno studio che le interessa potrebbe essere possibile da domani.',
      channelUpdates: 'Novità',
      channelUpdatesBody:
        'Quando qualcosa cambia negli studi che segue. Mai con dettagli sulla salute.',
      channelReminders: 'Promemoria',
      channelRemindersBody: 'I promemoria impostati per le date in «Prossimamente».',
      channelWork: 'Controllo degli studi',
      channelWorkBody:
        'Mostra l’avanzamento mentre gli studi vengono controllati su questo dispositivo.',
      askTitle: 'Consentire notifiche discrete?',
      askBody:
        'Inclusion può avvisarla quando qualcosa cambia. La schermata di blocco dice solo «Inclusion ha una novità», mai nulla sulla sua salute.',
      allow: 'Consenti',
      later: 'Non ora',
      denied:
        'Le notifiche di Inclusion sono disattivate. Può attivarle nelle impostazioni del telefono.',
    },
    resultsCheck: {
      connected:
        'Portale collegato. Alcune volte al giorno, e ogni volta che Lei controlla, questo telefono gli chiede i nuovi risultati.',
    },
    watch: {
      title: 'Controllo delle modifiche',
      body: 'Quando esce un nuovo elenco di studi, questo telefono ricontrolla i suoi studi, sul dispositivo. Il server non sa mai quali studi segue. Se uno studio salvato o possibile cambia, riceve una notifica discreta.',
      label: 'Controlla i cambiamenti dei miei studi',
      changedOn: 'Questo studio ha cambiato i suoi criteri il {date}.',
      changedRecently: 'Questo studio ha cambiato i suoi criteri nell’ultimo elenco di studi.',
      changesTitle: 'Cosa è cambiato',
      ADDED: 'Nuova regola',
      REMOVED: 'Regola tolta',
      CHANGED: 'Regola cambiata',
      before: 'Prima',
      after: 'Ora',
      sitesChanged: 'Centri di reclutamento aggiunti o riaperti: {count}',
      groupChanged: 'Il suo risultato è cambiato da «{from}» a «{to}».',
      groupSame: 'Il suo risultato non è cambiato: «{group}».',
      groupNew: 'Questo studio è nuovo nell’elenco.',
      homeTitle: 'Studi che hanno cambiato i criteri',
      homeBody: 'Questi studi salvati o possibili sono cambiati nell’ultimo elenco di studi:',
    },
    reminder: {
      set: 'Ricordamelo',
      on: 'Promemoria il giorno prima del {date}',
      cancel: 'Annulla il promemoria',
    },
    lock: {
      title: 'Blocca Inclusion',
      body: 'Chiedere impronta, volto o blocco schermo quando apre Inclusion e dopo un minuto di assenza.',
      label: 'Blocca con impronta o blocco schermo',
      unavailable: 'Imposti prima un blocco schermo su questo telefono.',
      lockedTitle: 'Inclusion è bloccato',
      lockedBody: 'I suoi dati sono cifrati su questo dispositivo.',
      unlock: 'Sblocca',
      promptTitle: 'Sblocca Inclusion',
      promptSubtitle: 'I suoi dati restano su questo dispositivo.',
    },
    snap: {
      camera: 'Scatta una foto',
      gallery: 'Scegli una foto',
      reading: 'Lettura della foto su questo dispositivo…',
      foundTitle: 'Trovato in questa pagina',
      foundLine: '{fact}: «{quote}»',
      imageLabel: 'La sua foto, con evidenziate le parole da cui viene ogni dato',
      notMarked: 'Letto nella pagina, ma non è stato possibile segnarne il punto esatto.',
      notSaved:
        'La foto resta su questo dispositivo e viene cancellata quando lascia questa schermata.',
      errors: {
        IMAGE_UNREADABLE: 'Non è stato possibile aprire questa foto. Provi con un’altra.',
        NO_TEXT:
          'Non abbiamo trovato testo in questa foto. La scatti di nuovo con buona luce, in piano e a fuoco.',
        MODEL_UNAVAILABLE:
          'Report Snap ha bisogno dell’IA su questo dispositivo. La imposti nella pagina Privacy, oppure incolli il testo del referto.',
        MODEL_FAILED:
          'L’IA su questo dispositivo non è riuscita a leggere questa foto. Riprovi, oppure incolli il testo del referto.',
        NOTHING_FOUND:
          'Abbiamo letto la pagina ma non abbiamo trovato dati utili agli studi. Può aggiungere dati a mano.',
        NOT_GROUNDED:
          'L’IA ha proposto dei dati, ma non abbiamo trovato le sue parole nella foto, quindi non è stato aggiunto nulla. Provi con una foto più nitida.',
        DEMO_ONLY: 'Nella demo si possono usare solo pazienti fittizi.',
      },
    },
    facts: {
      ageRecent: 'Misurato nell’ultimo mese.',
      ageMonths: 'Misurato circa {months} mesi fa.',
      ageExplain:
        'La maggior parte degli studi ripete questi esami alla selezione. Un valore vecchio non è un problema.',
      tooOld:
        'È troppo vecchio per alcune regole degli studi, che restano quindi aperte fino a un esame più recente. Questo non la esclude mai.',
      latestBiopsy: 'Biopsia più recente',
      usedForNow: 'Usato per ora',
      sideBySide: 'Fianco a fianco',
    },
    brief: {
      pdf: 'Condividi come PDF',
      pdfFailed: 'Non è stato possibile creare il PDF. Provi a stampare.',
      pdfPage: 'Pagina {n} di {total}',
      conflictsTitle: 'Documenti in disaccordo',
      conflictQuestion:
        '{fact}: i miei documenti non concordano ({values}). Quale risultato è giusto?',
      sites: 'Centro di reclutamento più vicino: {site}',
      criteria: 'Regole controllate: {pass} · {open}',
      criteriaPassOne: '{count} adatta',
      criteriaPassOther: '{count} adatte',
      criteriaOpenOne: '{count} aperta',
      criteriaOpenOther: '{count} aperte',
      possibleFrom: '{id}: possibile dal {date}',
    },
    family: {
      row: '{label}: {n} studi simili',
      unlabeled: 'Studi simili',
      show: 'Mostra i {n} studi',
      hide: 'Nascondili',
    },
    explain: {
      title: 'In parole semplici',
      inclusion: 'Lo studio accetta solo persone per cui questo è vero.',
      exclusion: 'Lo studio non accetta persone per cui questo è vero.',
      PASS: 'I suoi dati confermati sono adatti a questa regola.',
      FAIL: 'I suoi dati confermati non sono adatti a questa regola. Per questo lo studio «Non corrisponde».',
      OPEN: 'Non possiamo ancora dirlo, quindi questa regola resta aperta. Una regola aperta non la esclude mai.',
      checks: 'Guarda: {facts}.',
    },
    qa: {
      unavailable:
        'Serve l’IA su questo dispositivo, e questo telefono non l’ha ancora pronta. Può comunque leggere ogni regola in questa pagina.',
    },
    counts: {
      title: 'Conteggi anonimi',
      body: 'Aiuti a migliorare Inclusion senza condividere nulla su di sé. Questi conteggi non includono mai i suoi dati, i suoi studi, le sue domande né orari precisi.',
      telemetry: 'Condividi conteggi d’uso anonimi',
      telemetryHint:
        'Quale strada ha preso ogni controllo con IA (su questo dispositivo, nel backup cloud o solo regole), quanto è durato e perché ha cambiato strada. Inviato al massimo una volta per controllo.',
      impact: 'Conta i miei controlli nei totali pubblici',
      impactHint:
        'Aggiunge 1 ai totali pubblici quando controlla studi, condivide un riepilogo o contatta uno studio. Disattivato finché non lo attiva.',
      demo: 'La demo non si aggiunge mai ai totali pubblici.',
    },
    reportCard: {
      title: 'Pagella dei modelli',
      lede: 'Quanto spesso ogni IA ha concordato con le risposte degli esperti nel nostro set di prova ({benchmark}, {size} domande). Misurato su casi di prova, mai sui suoi dati.',
      notMeasured: 'Non ancora misurato',
      agreement: 'D’accordo con gli esperti: {value}',
      unsafe: 'Errori pericolosi: {value}',
      unknown: 'Risposte «sconosciuto»: {value}',
      measured: 'Misurato il {date} su {n} domande.',
      thisDevice: 'Questo dispositivo',
      backends: {
        'gemini-nano-web': 'Gemini Nano in Chrome',
        'gemini-nano-android': 'Gemini Nano su Android',
        'apple-foundation-models': 'Apple Foundation Models',
        'cloud-judge': 'Backup cloud',
        'rules-only': 'Solo regole',
      },
    },
    portal: {
      opening: 'Apertura dell’accesso al suo portale…',
      inBrowser:
        'Acceda dalla pagina del portale, poi torni qui. Non viene letto nulla finché non lo consente.',
      errors: {
        CANCELLED:
          'L’accesso è stato chiuso prima della fine, quindi non è stato letto nulla. Tocchi il pulsante per riprovare.',
        DENIED:
          'Il portale non ha condiviso i suoi documenti perché l’accesso non è stato consentito. Riprovi e scelga Consenti.',
        EXPIRED:
          'L’accesso ha richiesto troppo tempo, oppure Inclusion è stata chiusa nel frattempo. Riprovi.',
        OFFLINE:
          'Non siamo riusciti a raggiungere il portale. Controlli la connessione a internet e riprovi.',
        NO_BROWSER:
          'Questo telefono non ha un browser per aprire l’accesso al portale. Attivi o installi un browser, poi riprovi.',
        FAILED:
          'Non siamo riusciti a recuperare i documenti dal portale. Riprovi tra qualche minuto.',
        NOTHING_FOUND:
          'Il portale ha inviato i suoi documenti, ma non vi abbiamo trovato dati utili per gli studi. Può aggiungere i dati a mano.',
        DEMO_ONLY: 'Nella demo si può usare solo il portale di prova con pazienti fittizi.',
      },
    },
    purposes: {
      PUSH_TOPIC: 'Attendere un nuovo elenco di studi (uguale per tutti)',
      ROUTING_TELEMETRY: 'Conteggi d’uso anonimi (nulla su di lei)',
      IMPACT_COUNT: 'Conteggio d’impatto pubblico (nulla su di lei)',
    },
  },
};
