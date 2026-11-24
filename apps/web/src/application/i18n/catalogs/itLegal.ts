// Italian copy for the privacy policy and the terms of use (translation of enLegal.ts).
import type { Translation } from '../translate';

export const itLegal = {
  legal: {
    updated: 'Ultimo aggiornamento: {date}',
    draftTitle: 'Bozza: mancano alcuni dati',
    draftBody:
      'Il nome, l’indirizzo e l’email di contatto delle persone che gestiscono Inclusion non sono ancora inseriti. Il titolare di questo sito deve aggiungerli prima che questa pagina sia definitiva.',
    notSet: 'Non ancora inserito',
    operatorTitle: 'Chi gestisce Inclusion',
    operatorName: 'Gestore',
    operatorAddress: 'Indirizzo',
    operatorEmail: 'Email di contatto',
    operatorLaw: 'Legge applicabile',
    contentsLabel: 'In questa pagina',
    linksLabel: 'Note legali',
    privacyLink: 'Informativa sulla privacy',
    termsLink: 'Condizioni d’uso',
    agree:
      'Accedendo o provando la demo, Lei accetta le condizioni d’uso e l’informativa sulla privacy.',
    privacy: {
      eyebrow: 'Informativa sulla privacy',
      title: 'I suoi dati sanitari restano sul suo dispositivo',
      lede: 'Cosa tiene Inclusion sul suo dispositivo, cosa può inviare, chi ci aiuta a gestirla e come cancellare tutto.',
      summary: {
        title: 'In breve',
        li1: 'I suoi documenti, i suoi dati e i suoi risultati vengono letti e verificati sul suo dispositivo. Non vengono inviati a noi.',
        li2: 'Ciò che salva viene chiuso a chiave (cifrato) sul suo dispositivo, con una chiave che non lo lascia mai.',
        li3: 'Alcune funzioni usano internet. Ognuna è elencata qui sotto, e il Registro della privacy nell’app elenca ogni richiesta che l’app fa.',
        li4: 'I dati sanitari vanno a un modello di IA nel cloud solo se Lei lo attiva, e solo come breve riassunto, senza nome né altri dati che la identificano.',
        li5: 'Non vendiamo mai i suoi dati. Non ci sono pubblicità né tracker pubblicitari.',
        li6: 'Può cancellare tutto sul suo dispositivo in qualsiasi momento con Cancella tutto (Panic Wipe).',
      },
      device: {
        title: 'Cosa resta sul suo dispositivo',
        p1: 'Inclusion fa il suo lavoro principale sul suo telefono o computer: lì legge i suoi documenti, trova i dati e li confronta con l’elenco degli studi.',
        li1: 'I documenti che importa o fotografa, i dati che conferma, le sue note e le sue schede giornaliere, i suoi risultati e gli studi salvati.',
        li2: 'Tutto questo è tenuto in una cassaforte cifrata sul suo dispositivo. Sul web, la chiave non può essere copiata fuori dal browser.',
        li3: 'L’IA che funziona sul suo dispositivo (Gemini Nano in Chrome o su Android, oppure il modello di Apple integrato nell’iPhone) legge lì i suoi documenti. Quel testo non lascia il dispositivo.',
        li4: 'Anche la lingua, il tema e le altre impostazioni sono salvati solo sul suo dispositivo.',
      },
      sent: {
        title: 'Cosa lascia il suo dispositivo, e quando',
        p1: 'L’app ha bisogno di internet per alcune cose. Nessuna di queste invia i suoi documenti.',
        li1: 'Elenco degli studi: l’app scarica lo stesso elenco pubblico di studi che ricevono tutti. Per ottenerlo non viene inviato nulla su di Lei.',
        li2: 'Accesso: se crea un account, Firebase Authentication (di Google) conserva il suo indirizzo email, il suo numero di telefono o l’ID del suo account Google o Apple, per permetterle di accedere.',
        li3: 'Controllo di sicurezza: per bloccare gli abusi, l’app dimostra di essere l’app vera (reCAPTCHA Enterprise sul web, Play Integrity su Android, App Attest su iPhone). Questi controlli usano segnali del dispositivo e del browser, mai i suoi dati sanitari.',
        li4: 'Impostazioni dell’app: l’app scarica interruttori (acceso o spento) e limiti da Firebase Remote Config. Per questo usa un ID casuale dell’installazione dell’app.',
        li5: 'Spiegazioni degli esami di laboratorio: quando chiede cosa significa un esame, solo il nome pubblico dell’esame va al modello di IA nel cloud di Google, mai il suo risultato.',
        li6: 'Segnalare un problema: se segnala un errore nella scheda di uno studio, riceviamo l’ID dello studio, il tipo di problema e l’eventuale commento che scrive. Per favore non inserisca dati personali nel commento.',
        li7: 'Portale paziente: se collega un portale paziente, i suoi documenti arrivano direttamente dal portale al suo dispositivo. Non passano dai nostri server.',
        li8: 'Visite al sito: come per ogni sito web, il nostro servizio di hosting (Google) vede il suo indirizzo internet e il tipo di browser quando le pagine si caricano.',
      },
      cloud: {
        title: 'Riserva di IA nel cloud: solo se Lei la attiva',
        p1: 'Se il suo dispositivo non può eseguire l’IA da solo, può scegliere «Prima il dispositivo, riserva cloud privata» in Privacy. Solo allora l’app può inviare un breve riassunto al modello Gemini di Google, tramite Firebase AI Logic e la Gemini Developer API.',
        p2: 'Il riassunto non contiene nome, data di nascita, indirizzo, CAP, numero di cartella, note, citazioni né date esatte. Contiene i dati che servono alle regole dello studio (come il tipo di tumore o un valore di laboratorio) e le regole da verificare. Il Registro della privacy mostra ogni volta il riassunto esatto.',
        p3: 'Può disattivarla in qualsiasi momento. Abbiamo disattivato i log di monitoraggio di Firebase AI per queste chiamate. Google gestisce ogni richiesta secondo i termini della Gemini API.',
      },
      brief: {
        title: 'Condividere un riepilogo con il suo team di cura',
        p1: 'Quando condivide un riepilogo, viene prima chiuso a chiave sul suo dispositivo. Il nostro server conserva solo la copia chiusa a chiave. La chiave è nella parte del link dopo il segno #, che i browser non inviano mai a un server.',
        p2: 'Chiunque abbia il link completo può aprire il riepilogo, quindi lo condivida solo con il suo team di cura. Un link funziona fino a 7 giorni. Poi smette di funzionare e la copia salvata viene eliminata.',
        p3: 'Le risposte del suo team di cura sono chiuse con la stessa chiave. È Lei a scegliere quali risposte tenere.',
      },
      hearth: {
        title: 'Cerchia familiare (Hearth)',
        p1: 'Se crea una cerchia familiare, i suoi dispositivi condividono tra loro dati, risultati e allerte. Tutto viene chiuso a chiave su un dispositivo prima di essere inviato, con chiavi che hanno solo i membri della cerchia. Il nostro server conserva caselle chiuse a chiave che non può leggere, e non sa chi fa parte della cerchia.',
        p2: 'Ogni elemento di una casella ha una data di fine di al massimo 30 giorni. Quando due membri sono online nello stesso momento, i dati possono passare direttamente tra i loro dispositivi. Per collegarsi, i dispositivi interrogano il server STUN pubblico di Google, che vede i loro indirizzi internet.',
        p3: 'Se un dispositivo di famiglia risponde alle sue domande sugli studi, usa la propria IA sul dispositivo, mai il cloud.',
      },
      push: {
        title: 'Notifiche',
        p1: 'Se attiva le allerte della cerchia, il token push del suo dispositivo (da Firebase Cloud Messaging) viene salvato in uno spazio casuale per la cerchia, senza nome né account. Il token smette di essere usato dopo 30 giorni, a meno che l’app non lo rinnovi.',
        p2: 'Un avviso dice solo «Inclusion ha una novità». Non dice mai cosa è successo né di chi si tratta. Le app per Android e iPhone possono anche ricevere un messaggio vuoto quando è pronto un nuovo elenco di studi.',
      },
      pressure: {
        title: 'Mappa dei criteri che escludono: solo se partecipa',
        p1: 'Se sceglie di aiutare, una volta alla settimana il suo dispositivo sceglie un tipo di regola di studio che l’ha tenuta fuori. Prima dell’invio aggiunge rumore casuale sul suo dispositivo (un metodo chiamato risposta randomizzata), così nessuna singola risposta dice qualcosa di certo su di Lei.',
        p2: 'Il server conserva solo i totali. Può smettere in qualsiasi momento.',
      },
      counts: {
        title: 'Conteggi d’uso: solo se Lei li attiva',
        p1: 'Può scegliere di inviare conteggi che ci aiutano a migliorare l’app: dove ha funzionato l’IA (sul dispositivo, nel cloud o solo con le regole), quanto tempo ha richiesto più o meno e se ha dovuto ripiegare su un’alternativa. Può anche scegliere di contribuire a conteggi pubblici, come il numero di verifiche fatte.',
        p2: 'I conteggi si sommano a totali giornalieri. Non contengono dati sanitari, ID di studi né orari esatti. L’uso della demo non conta mai. Per fermare gli abusi, il server conta quante volte ogni account invia conteggi in quel giorno, e cancella quel conteggio dopo due giorni.',
      },
      demo: {
        title: 'La demo',
        p1: '«Prova la demo» la fa accedere come nuovo utente anonimo, senza account. Mostra solo pazienti sintetici (inventati). Per favore non inserisca dati sanitari reali nella demo.',
        p2: 'Chiudere la demo elimina quell’utente anonimo. Ogni utente demo rimasto viene eliminato dopo 30 giorni.',
      },
      processors: {
        title: 'Chi ci aiuta a gestire Inclusion',
        p1: 'Usiamo servizi Google: Firebase (Authentication, Cloud Firestore, Cloud Functions, Hosting, Remote Config, App Check, Cloud Messaging e AI Logic), Google Cloud, reCAPTCHA Enterprise e la Gemini Developer API. Google tratta i dati per noi secondo i propri termini. I nostri server sono negli Stati Uniti.',
        p2: 'Sui telefoni, anche Apple e Google distribuiscono l’app, i suoi aggiornamenti e gli avvisi push.',
      },
      sale: {
        title: 'Non vendiamo i suoi dati',
        p1: 'Non vendiamo né affittiamo mai i suoi dati, e non li usiamo per la pubblicità. Condividiamo dati solo con i servizi indicati sopra, o quando lo richiede la legge.',
      },
      keep: {
        title: 'Per quanto tempo conserviamo i dati',
        li1: 'Dati sul suo dispositivo: finché non li cancella, o finché non scatta la cancellazione automatica, se l’ha impostata.',
        li2: 'Riepiloghi condivisi: fino a 7 giorni.',
        li3: 'Elementi della cerchia familiare e token push: fino a 30 giorni ciascuno.',
        li4: 'Utenti demo: eliminati quando la demo finisce, o dopo 30 giorni.',
        li5: 'Il suo account: finché non ci chiede di eliminarlo.',
        li6: 'Segnalazioni di problemi: per il tempo che ci serve a correggere la scheda dello studio.',
      },
      erase: {
        title: 'Come eliminare tutto',
        li1: 'Sul suo dispositivo: apra Privacy e tocchi Cancella tutto (Panic Wipe). Per prima cosa viene eliminata la chiave, così non resta nulla di leggibile. Può anche impostare la cancellazione automatica dopo alcuni giorni senza uso.',
        li2: 'La demo: esca dall’account o avvii una nuova demo. In entrambi i casi l’utente demo viene eliminato.',
        li3: 'Il suo account: ci scriva all’indirizzo di contatto in questa pagina e ci chieda di eliminarlo. Lo eliminiamo entro 30 giorni. I suoi dati sanitari non sono mai stati sui nostri server, quindi non c’è altro da rimuovere.',
      },
      rights: {
        title: 'I suoi diritti',
        p1: 'A seconda di dove vive (per esempio, il GDPR in Europa o il CCPA in California), può avere il diritto di vedere, correggere, eliminare o trasferire i suoi dati, e di opporsi al modo in cui sono usati.',
        p2: 'Quasi tutti i suoi dati sono solo sul suo dispositivo, dove li controlla Lei. Per tutto il resto, ci contatti. Può anche presentare un reclamo all’autorità per la protezione dei dati del suo Paese.',
      },
      children: {
        title: 'Minori',
        p1: 'Inclusion è per adulti dai 18 anni in su, e per chi assiste un paziente. Non è pensata perché i minori la usino da soli.',
      },
      changes: {
        title: 'Modifiche a questa informativa',
        p1: 'Se modifichiamo questa informativa, aggiorniamo la data in alto. Se una modifica è importante, la avvisiamo anche nell’app.',
      },
      contact: {
        title: 'Contatti',
        p1: 'Domande sulla sua privacy, o vuole che il suo account venga eliminato? Scriva all’email di contatto qui sotto.',
      },
    },
    terms: {
      eyebrow: 'Condizioni d’uso',
      title: 'Le regole per usare Inclusion',
      lede: 'Cos’è Inclusion, cosa non è e cosa le chiediamo. Le legga prima di usare l’app.',
      accept: {
        title: 'Accettare queste condizioni',
        p1: 'Queste condizioni sono un accordo tra Lei e il gestore indicato in questa pagina. Usando Inclusion, demo compresa, Lei le accetta. Se non è d’accordo, per favore non la usi.',
      },
      advice: {
        title: 'Non è un consiglio medico',
        p1: 'Inclusion la aiuta a prepararsi a parlare di studi clinici con il suo team di cura. Non dà consigli medici, diagnosi né cure.',
        p2: 'Parli sempre con il suo medico prima di prendere una decisione sulla salute. In caso di emergenza, chiami il numero di emergenza locale.',
      },
      device: {
        title: 'Non è un dispositivo medico',
        p1: 'Inclusion non è un dispositivo medico. Nessuna autorità sanitaria (come la FDA) l’ha autorizzata o approvata. Non la usi per diagnosticare, curare o tenere sotto controllo una malattia.',
      },
      results: {
        title: 'Cosa significa un risultato',
        p1: '«Possibile corrispondenza» significa che nessuna delle regole dello studio che abbiamo potuto verificare la esclude. Non è una promessa: solo il team dello studio può confermare se Lei può partecipare a uno studio.',
        p2: 'I dati sugli studi vengono da ClinicalTrials.gov e possono essere vecchi o sbagliati. L’IA può sbagliare, quindi controlli sempre il testo originale dello studio con il team dello studio.',
      },
      who: {
        title: 'Chi può usare Inclusion',
        p1: 'Deve avere almeno 18 anni. Può usare Inclusion per sé, oppure come persona che assiste un paziente che è d’accordo, o per conto del quale ha il diritto di agire.',
      },
      status: {
        title: 'Un progetto di ricerca e dimostrativo',
        p1: 'Inclusion è un progetto di ricerca e dimostrativo. Le funzioni possono cambiare, smettere di funzionare o essere rimosse in qualsiasi momento.',
        p2: 'La demo usa solo pazienti sintetici (inventati). Non inserisca nella demo i dati sanitari di una persona reale.',
      },
      care: {
        title: 'Il suo account e il suo dispositivo',
        p1: 'Protegga i suoi dati di accesso e il suo dispositivo. I suoi dati sanitari sono salvati solo sul suo dispositivo: se lo perde o lo cancella, non possiamo recuperare i dati.',
      },
      fair: {
        title: 'Uso corretto',
        li1: 'Non provi a rompere o sovraccaricare l’app, né ad aggirarne la sicurezza.',
        li2: 'Non usi Inclusion per fare del male a qualcuno o per raccogliere dati di altre persone.',
        li3: 'Condivida il link di un riepilogo solo con persone di cui si fida: chiunque abbia il link può aprirlo finché non scade.',
        li4: 'Non inserisca dati personali in una segnalazione di problema.',
      },
      code: {
        title: 'Codice open source',
        p1: 'Il codice sorgente di Inclusion è aperto, con la Apache License 2.0. Quella licenza riguarda il codice. Queste condizioni riguardano il suo uso del servizio che gestiamo. Gli altri nomi e loghi appartengono ai rispettivi proprietari.',
      },
      warranty: {
        title: 'Nessuna garanzia',
        p1: 'Inclusion è fornita «così com’è» e «come disponibile», senza alcuna garanzia, nei limiti consentiti dalla legge. Non promettiamo che sia corretta, completa, sempre disponibile o priva di errori.',
      },
      liability: {
        title: 'Limiti della nostra responsabilità',
        p1: 'Nei limiti consentiti dalla legge, il gestore non è responsabile di alcuna perdita o danno derivante dall’uso di Inclusion, o dall’impossibilità di usarla, comprese le scelte fatte in base ai suoi risultati. Alcuni Paesi non permettono questi limiti, quindi potrebbero non valere per Lei.',
      },
      changes: {
        title: 'Modifiche e fine',
        p1: 'Possiamo modificare queste condizioni. Aggiorniamo la data in alto e la avvisiamo nell’app se una modifica è importante. Può smettere di usare Inclusion in qualsiasi momento. Per rimuovere prima i suoi dati, usi Cancella tutto.',
      },
      law: {
        title: 'Legge applicabile',
        p1: 'Queste condizioni sono regolate dalla legge indicata qui sotto.',
      },
      contact: {
        title: 'Contatti',
        p1: 'Domande su queste condizioni? Scriva all’email di contatto qui sotto.',
      },
    },
  },
} satisfies Translation;
