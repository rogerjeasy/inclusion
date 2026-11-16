// Spanish copy for the planning tools (translation of enTools.ts). Never "elegible" (invariant I7).
import type { Translation } from '../translate';

export const esTools = {
  compare: {
    nav: 'Guardados',
    eyebrow: 'Ensayos guardados',
    title: 'Guardados y lado a lado',
    lede: 'Guarde los ensayos de los que quiere hablar y ponga dos o tres uno al lado del otro. Todo se queda en este dispositivo.',
    open: 'Comparar ensayos',
    savedTitle: 'Ensayos guardados',
    savedEmpty:
      'Aún no hay ensayos guardados. Abra un ensayo y toque «Guardar ensayo» para tenerlo aquí.',
    remove: 'Quitar {id} de guardados',
    pickTitle: 'Elija los ensayos que quiere comparar',
    pickHelp:
      'Elija hasta {max} ensayos. Primero aparecen los guardados y después sus resultados en orden.',
    pickFull: 'Ya eligió {max}. Quite uno para añadir otro.',
    pickEmpty: 'Primero revise ensayos o guarde algunos. Después podrá compararlos aquí.',
    tableTitle: 'Lado a lado',
    needTwo: 'Elija al menos 2 ensayos para verlos lado a lado.',
    caption: 'Comparación de {count} ensayos',
    feature: 'Qué comparar',
    rowStatus: 'Su resultado',
    rowPhase: 'Fase',
    rowDistance: 'Centro que recluta más cercano',
    rowSites: 'Centros que reclutan',
    rowRules: 'Reglas revisadas',
    rules: '{pass} encajan · {open} abiertas · {fail} no encajan',
    rowOpen: 'Datos que resolverían las reglas abiertas',
    openNone: 'Ninguno',
    rowUpdated: 'Última actualización del registro',
    stale: 'Hace más de un año. Llame antes de viajar.',
    notScreened: 'Aún no revisado',
    notStated: 'No indicado',
    details: 'Abrir el ensayo',
    showMore: 'Mostrar {count} más',
    showLess: 'Mostrar menos',
  },
} satisfies Translation;
