// Italian copy for Daily Pulse (translation of enPulse.ts). Never "idoneo" (invariant I7).
import type { Translation } from '../translate';

export const itPulse = {
  pulse: {
    nav: 'Polso quotidiano',
    eyebrow: 'Polso quotidiano',
    title: 'Come sta oggi?',
    lede: 'Venti secondi al giorno. Tocchi come si sente, aggiunga la temperatura se l’ha misurata e racconti il resto con parole sue. Tutto resta su questo dispositivo.',
    notInstead:
      'Questo non sostituisce le istruzioni del suo centro di cura. In caso di emergenza, chiami il 911.',
    demoNote: 'Paziente fittizia: queste schede sono inventate per la demo.',
    symptoms: {
      mouth_sores: 'Piaghe in bocca o in gola',
      decreased_appetite: 'Poco appetito',
      nausea: 'Nausea',
      vomiting: 'Vomito',
      diarrhea: 'Diarrea (feci molli o acquose)',
      constipation: 'Stitichezza',
      shortness_of_breath: 'Fiato corto',
      fatigue: 'Stanchezza o mancanza di energia',
      pain: 'Dolore',
      numbness_tingling: 'Intorpidimento o formicolio a mani o piedi',
      chills: 'Brividi con tremori',
    },
    attributes: {
      frequency: 'Quanto spesso?',
      severity: 'Quanto forte, nel momento peggiore?',
      interference: 'Quanto le ha impedito le attività quotidiane?',
    },
    scale: {
      frequency0: 'Mai',
      frequency1: 'Raramente',
      frequency2: 'A volte',
      frequency3: 'Spesso',
      frequency4: 'Quasi sempre',
      severity0: 'Per niente',
      severity1: 'Lieve',
      severity2: 'Moderato',
      severity3: 'Forte',
      severity4: 'Molto forte',
      interference0: 'Per niente',
      interference1: 'Un po’',
      interference2: 'Abbastanza',
      interference3: 'Molto',
      interference4: 'Moltissimo',
    },
    form: {
      title: 'La scheda di oggi',
      lede: 'Lasci una riga su «Per niente» se oggi non ha quel sintomo.',
      temperature: 'Temperatura (facoltativa)',
      temperatureHint:
        'La misuri ogni volta che si sente accaldato, arrossato, con brividi o non sta bene.',
      unitC: '°C',
      unitF: '°F',
      unit: 'Unità',
      temperatureInvalid: 'Inserisca una temperatura corporea, per esempio 37,2 °C o 99,0 °F.',
      weight: 'Peso (facoltativo)',
      weightHint: 'Si pesi più o meno alla stessa ora del giorno, così l’andamento ha un senso.',
      unitKg: 'kg',
      unitLb: 'lb',
      weightInvalid: 'Inserisca un peso corporeo, per esempio 62,5 kg o 138 lb.',
      ownWords: 'Altro, con parole sue (facoltativo)',
      ownWordsHint:
        'Per esempio: «piaghe in bocca, riesco a mangiare poco, stanotte caldo 38,4». Letto solo su questo dispositivo.',
      read: 'Leggi le mie parole su questo dispositivo',
      demoWords: 'Usa le parole di Rosa (demo)',
      noModel:
        'L’IA sul dispositivo qui non è pronta, quindi dalle sue parole si può leggere solo una temperatura. Usi la scala per il resto.',
      save: 'Salva la scheda di oggi',
      edit: 'Modifica la scheda di oggi',
      cancel: 'Annulla',
    },
    reading: {
      title: 'Ecco cosa abbiamo letto',
      lede: 'Controlli ogni voce. Si salva solo ciò che tiene.',
      item: '{symptom}: {level}',
      from: 'Dalle sue parole: «{quote}»',
      temperature: 'Temperatura: {value}',
      use: 'Usa queste',
      discard: 'Non è giusto',
      nothing: 'Non abbiamo trovato sintomi noti in queste parole. Usi invece la scala qui sopra.',
      dropped:
        'Altre {count} letture sono state escluse perché non corrispondevano alle sue parole.',
      ruleOnly: 'Letto da una semplice regola su questo dispositivo (l’IA non è stata usata).',
      onDevice: 'Letto dall’IA su questo dispositivo. Non è stato inviato nulla.',
    },
    result: {
      redTitle: 'Chiami ora la sua équipe di oncologia',
      amberTitle: 'Avvisi oggi la sua équipe di cura',
      greenTitle: 'Continui a registrare. Chiami se qualcosa cambia.',
      greenBody:
        'Nessun segnale di allarme nelle risposte di oggi. Se sta peggio, o compare qualcosa di nuovo, chiami la sua équipe di cura.',
      callAfterHours: 'Chiama {name}: {phone}',
      callDaytime: 'Chiama {name}: {phone}',
      clinicFallback: 'il suo centro di cura',
      noClinic:
        'Aggiunga qui sotto il numero fuori orario del suo centro di cura, così sarà qui quando le serve.',
      emergency:
        'Se non riesce a contattarli, o fa fatica a respirare, chiami il 911 o vada al pronto soccorso.',
      why: 'Perché',
      source: '{publisher}: «{span}»',
      openSource: 'Leggi la fonte',
      savedAt: 'Salvato oggi alle {time}.',
      rulesVersion:
        'Controllato con le regole di triage versione {revision}, su questo dispositivo.',
      tipsTitle: 'Cosa può fare adesso',
      activity:
        'Ha poca energia da {days} giorni di fila. Alcuni studi chiedono dell’attività quotidiana (ECOG). È nella sua lista per la prossima visita.',
    },
    rule: {
      fever:
        'Una temperatura di 38,0 °C (100,4 °F) o più durante la cura del cancro richiede un consiglio in giornata. Può essere l’unico segno di un’infezione.',
      chills: 'I brividi possono essere un segno di infezione durante la cura del cancro.',
      chillsMild: 'Ha avuto qualche brivido. I brividi possono essere un segno di infezione.',
      breathSevere: 'Il fiato corto forte richiede un consiglio urgente.',
      breath: 'Il fiato corto può essere un segno di infezione. Avvisi la sua équipe.',
      diarrheaSevere:
        'La diarrea frequente può diventare pericolosa e richiedere cure in ospedale.',
      diarrhea: 'Parli della diarrea con la sua équipe, così può aiutarla a controllarla.',
      diarrheaLasting: 'La diarrea dura da più di un giorno.',
      vomitingSevere: 'Il vomito frequente può essere un segno di infezione e può disidratarla.',
      vomiting: 'Parli del vomito con la sua équipe, così può aiutarla.',
      nausea: 'Parli della nausea con la sua équipe, così può aiutarla.',
      mouthEating:
        'Il dolore a bocca o gola che rende difficile mangiare, bere o dormire è un motivo per chiamare.',
      mouthSore: 'Una nuova piaga in bocca può essere un segno di infezione. Avvisi la sua équipe.',
      pain: 'Un dolore forte o nuovo è un motivo per avvisare la sua équipe.',
    },
    tip: {
      takeTemperature:
        'Si misuri la temperatura ogni volta che si sente accaldato, arrossato, con brividi o non sta bene.',
      keepNumbers:
        'Tenga a portata di mano i numeri del suo centro di cura, e sappia quale chiamare quando l’ambulatorio è aperto e quando è chiuso.',
    },
    clinic: {
      title: 'I numeri del suo centro di cura',
      lede: 'Mostrati per primi ogni volta che una scheda dice di chiamare. Conservati cifrati solo su questo dispositivo.',
      name: 'Nome del centro o dell’équipe (facoltativo)',
      afterHours: 'Numero fuori orario',
      afterHoursHint: 'Il numero che la sua équipe le ha dato per notti e fine settimana.',
      daytime: 'Numero in orario d’ufficio (facoltativo)',
      save: 'Salva i numeri',
      saved: 'Salvato su questo dispositivo.',
      invalid: 'Inserisca un numero di telefono con cifre, spazi, +, ( ), - o punti.',
      edit: 'Modifica i numeri',
      current: '{name}: fuori orario {phone}',
    },
    drift: {
      title: 'Un cambiamento che forse vuole registrare',
      body: 'Le sue attività quotidiane sono state limitate «molto» o di più in {days} degli ultimi {window} giorni. Alcuni studi chiedono dell’attività quotidiana (chiamata ECOG).',
      question: 'Il suo ECOG ora potrebbe essere {value}. Aggiornare i suoi dati?',
      ecog2:
        'ECOG 2: riesce a prendersi cura di sé, ma non a lavorare, e sta in piedi più di metà della giornata.',
      ecog3:
        'ECOG 3: riesce a fare solo una parte della cura di sé e sta a letto o in poltrona più di metà della giornata.',
      confirm: 'Sì, aggiorna i miei dati',
      dismiss: 'Non ora',
      confirmed:
        'Aggiornato. I risultati degli studi sono stati ricontrollati su questo dispositivo.',
      careTeam:
        'Solo la sua équipe di cura può dire qual è il suo ECOG. Lo chieda alla prossima visita.',
    },
    trends: {
      title: 'Le sue ultime due settimane',
      lede: 'Ogni barra è un giorno. Uno spazio vuoto significa nessuna scheda quel giorno.',
      temperature: 'Temperatura',
      feverLine: 'Soglia di febbre: 38,0 °C',
      weight: 'Peso: {from} il {fromDate}, {to} il {toDate}.',
      none: 'Ancora nessuna scheda. Gli andamenti iniziano con la prima.',
      dayValue: '{date}: {value}',
      noEntry: '{date}: nessuna scheda',
      summary: '{name}: il peggio è stato {level} il {date}.',
    },
    agenda: {
      title: 'Per la sua prossima visita',
      lede: 'Punti delle sue schede da menzionare. La sua équipe di cura decide cosa significano.',
      fever:
        'Febbre in {days} degli ultimi 14 giorni; la più alta è stata {max} °C (l’ultima il {date}).',
      activity:
        'Si sente stanco/a da {days} giorni di fila. Alcuni studi chiedono dell’attività quotidiana (ECOG). Ne parli con la sua équipe.',
      weight:
        'Peso sceso del {percent}% negli ultimi {window} giorni: {from} kg il {date}, {to} kg ora. Ne parli con la sua équipe.',
      symptoms: {
        mouth_sores:
          'Piaghe in bocca o in gola: moderate o peggio in {days} degli ultimi {window} giorni.',
        decreased_appetite:
          'Poco appetito: moderato o peggio in {days} degli ultimi {window} giorni.',
        nausea: 'Nausea: moderata o peggio in {days} degli ultimi {window} giorni.',
        vomiting: 'Vomito: in {days} degli ultimi {window} giorni.',
        diarrhea: 'Diarrea: in {days} degli ultimi {window} giorni.',
        constipation: 'Stitichezza: moderata o peggio in {days} degli ultimi {window} giorni.',
        shortness_of_breath:
          'Fiato corto: moderato o peggio in {days} degli ultimi {window} giorni.',
        fatigue: 'Stanchezza: moderata o peggio in {days} degli ultimi {window} giorni.',
        pain: 'Dolore: moderato o peggio in {days} degli ultimi {window} giorni.',
        numbness_tingling:
          'Intorpidimento o formicolio: moderato o peggio in {days} degli ultimi {window} giorni.',
        chills: 'Brividi: in {days} degli ultimi {window} giorni.',
      },
    },
    story: {
      nav: 'Storia dei sintomi',
      title: 'Storia dei sintomi',
      lede: 'Una pagina per la sua équipe di cura: le schede degli ultimi sette giorni, con le sue valutazioni.',
      period: 'Dal {from} al {to}',
      logged: 'Schede: {count} su 7 giorni',
      redDays: 'Giorni che dicevano di chiamare subito: {count}',
      amberDays: 'Giorni che dicevano di avvisare l’équipe: {count}',
      temperatureMax: 'Temperatura più alta: {value}',
      temperatureNone: 'Nessuna temperatura registrata.',
      feverDays: 'Giorni a 38,0 °C o più: {count}',
      noSymptoms: 'Questa settimana nessun sintomo valutato sopra «per niente».',
      symptom: 'Sintomo',
      worst: 'Il peggio',
      print: 'Stampa la Storia dei sintomi',
      open: 'Apri la Storia dei sintomi della settimana',
      back: 'Torna al Polso quotidiano',
      empty: 'Ancora nessuna scheda questa settimana.',
      footer:
        'Riferito dal paziente, con scale adattate dal PRO-CTCAE del NCI. Creato sul dispositivo del paziente; non è una diagnosi.',
      briefTitle: 'Storia dei sintomi (ultimi 7 giorni)',
    },
    reminder: {
      title: 'Promemoria quotidiano',
      lede: 'Un promemoria discreto alla stessa ora ogni giorno. Il testo non parla mai della sua salute.',
      enable: 'Ricordamelo ogni giorno',
      time: 'Ora',
      allow: 'Consenti le notifiche',
      blocked: 'Le notifiche sono bloccate nelle impostazioni di questo browser.',
      calendar: 'Aggiungi al mio calendario',
      calendarHint:
        'Salva un evento quotidiano con lo stesso testo discreto, così il calendario glielo ricorda anche quando l’app è chiusa.',
      fileName: 'inclusion-scheda-quotidiana.ics',
    },
    notify: {
      title: 'Inclusion',
      body: 'È ora della sua scheda quotidiana.',
    },
    dashboard: {
      title: 'Polso quotidiano',
      due: 'Oggi non ha ancora compilato la scheda.',
      done: 'Scheda di oggi compilata.',
      open: 'Compila la scheda',
      openPage: 'Apri il Polso quotidiano',
    },
  },
} satisfies Translation;
