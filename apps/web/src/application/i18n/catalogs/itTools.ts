// Italian copy for the planning tools (translation of enTools.ts). Never "idoneo" as a verdict
// (invariant I7).
import type { Translation } from '../translate';

export const itTools = {
  compare: {
    nav: 'Salvati',
    eyebrow: 'Studi salvati',
    title: 'Salvati e a confronto',
    lede: 'Tenga gli studi di cui vuole parlare e ne metta due o tre uno accanto all’altro. Tutto resta su questo dispositivo.',
    open: 'Confronta studi',
    savedTitle: 'Studi salvati',
    savedEmpty:
      'Nessuno studio salvato. Apra uno studio e tocchi «Salva lo studio» per tenerlo qui.',
    remove: 'Rimuovi {id} dai salvati',
    pickTitle: 'Scelga gli studi da confrontare',
    pickHelp: 'Scelga fino a {max} studi. Prima gli studi salvati, poi i suoi risultati in ordine.',
    pickFull: 'Ne ha scelti {max}. Ne tolga uno per aggiungerne un altro.',
    pickEmpty: 'Prima verifichi gli studi o ne salvi alcuni. Poi potrà confrontarli qui.',
    tableTitle: 'A confronto',
    needTwo: 'Scelga almeno 2 studi per vederli a confronto.',
    caption: 'Confronto di {count} studi',
    feature: 'Cosa confrontare',
    rowStatus: 'Il suo risultato',
    rowPhase: 'Fase',
    rowDistance: 'Centro che recluta più vicino',
    rowSites: 'Centri che reclutano',
    rowRules: 'Regole verificate',
    rules: '{pass} adatte · {open} aperte · {fail} non adatte',
    rowOpen: 'Dati che chiarirebbero le regole aperte',
    openNone: 'Nessuno',
    rowUpdated: 'Ultimo aggiornamento della scheda',
    stale: 'Più di un anno fa. Chiami prima di partire.',
    notScreened: 'Non ancora verificato',
    notStated: 'Non indicato',
    details: 'Apri lo studio',
    showMore: 'Mostra altri {count}',
    showLess: 'Mostra meno',
  },
} satisfies Translation;
