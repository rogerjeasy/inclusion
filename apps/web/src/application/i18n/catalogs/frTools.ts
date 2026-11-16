// French copy for the planning tools (translation of enTools.ts). Never "éligible" (invariant I7).
import type { Translation } from '../translate';

export const frTools = {
  compare: {
    nav: 'Enregistrés',
    eyebrow: 'Essais enregistrés',
    title: 'Enregistrés et côte à côte',
    lede: 'Gardez les essais dont vous voulez parler, et placez-en deux ou trois côte à côte. Tout reste sur cet appareil.',
    open: 'Comparer des essais',
    savedTitle: 'Essais enregistrés',
    savedEmpty:
      'Aucun essai enregistré pour l’instant. Ouvrez un essai et touchez « Enregistrer l’essai » pour le garder ici.',
    remove: 'Retirer {id} des essais enregistrés',
    pickTitle: 'Choisissez les essais à comparer',
    pickHelp:
      'Choisissez jusqu’à {max} essais. Les essais enregistrés viennent d’abord, puis vos résultats dans l’ordre.',
    pickFull: 'Vous en avez choisi {max}. Retirez-en un pour en ajouter un autre.',
    pickEmpty:
      'Vérifiez d’abord les essais ou enregistrez-en quelques-uns. Vous pourrez ensuite les comparer ici.',
    tableTitle: 'Côte à côte',
    needTwo: 'Choisissez au moins 2 essais pour les voir côte à côte.',
    caption: 'Comparaison de {count} essais',
    feature: 'À comparer',
    rowStatus: 'Votre résultat',
    rowPhase: 'Phase',
    rowDistance: 'Centre recruteur le plus proche',
    rowSites: 'Centres qui recrutent',
    rowRules: 'Règles vérifiées',
    rules: '{pass} conviennent · {open} ouvertes · {fail} ne conviennent pas',
    rowOpen: 'Données qui régleraient les règles ouvertes',
    openNone: 'Aucune',
    rowUpdated: 'Dernière mise à jour de la fiche',
    stale: 'Il y a plus d’un an. Appelez avant de vous déplacer.',
    notScreened: 'Pas encore vérifié',
    notStated: 'Non indiqué',
    details: 'Ouvrir l’essai',
    showMore: 'Afficher {count} de plus',
    showLess: 'Afficher moins',
  },
} satisfies Translation;
