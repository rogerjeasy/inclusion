// German copy for the planning tools (translation of enTools.ts). Never "geeignet" as a verdict
// (invariant I7).
import type { Translation } from '../translate';

export const deTools = {
  compare: {
    nav: 'Gemerkt',
    eyebrow: 'Gemerkte Studien',
    title: 'Gemerkt und nebeneinander',
    lede: 'Behalten Sie die Studien, über die Sie sprechen möchten, und stellen Sie zwei oder drei nebeneinander. Alles bleibt auf diesem Gerät.',
    open: 'Studien vergleichen',
    savedTitle: 'Gemerkte Studien',
    savedEmpty:
      'Noch keine Studien gemerkt. Öffnen Sie eine Studie und tippen Sie auf „Studie merken“, um sie hier zu behalten.',
    remove: '{id} aus den gemerkten Studien entfernen',
    pickTitle: 'Studien zum Vergleichen wählen',
    pickHelp:
      'Wählen Sie bis zu {max} Studien. Gemerkte Studien stehen zuerst, dann Ihre Ergebnisse in ihrer Reihenfolge.',
    pickFull: 'Sie haben {max} gewählt. Entfernen Sie eine, um eine andere hinzuzufügen.',
    pickEmpty:
      'Prüfen Sie zuerst Studien oder merken Sie sich einige. Dann können Sie sie hier vergleichen.',
    tableTitle: 'Nebeneinander',
    needTwo: 'Wählen Sie mindestens 2 Studien, um sie nebeneinander zu sehen.',
    caption: 'Vergleich von {count} Studien',
    feature: 'Was verglichen wird',
    rowStatus: 'Ihr Ergebnis',
    rowPhase: 'Phase',
    rowDistance: 'Nächstes rekrutierendes Zentrum',
    rowSites: 'Rekrutierende Zentren',
    rowRules: 'Geprüfte Regeln',
    rules: '{pass} passen · {open} offen · {fail} passen nicht',
    rowOpen: 'Angaben, die offene Regeln klären würden',
    openNone: 'Keine',
    rowUpdated: 'Eintrag zuletzt aktualisiert',
    stale: 'Vor über einem Jahr. Rufen Sie vor der Anreise an.',
    notScreened: 'Noch nicht geprüft',
    notStated: 'Nicht angegeben',
    details: 'Studie öffnen',
    showMore: '{count} weitere anzeigen',
    showLess: 'Weniger anzeigen',
  },
} satisfies Translation;
