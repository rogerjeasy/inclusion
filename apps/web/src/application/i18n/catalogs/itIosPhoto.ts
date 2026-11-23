// Italian copy for the iOS photo inputs (translation of enIosPhoto.ts).
import type { NativeTranslation } from './native';

export const itIosPhoto: NativeTranslation = {
  iosPhoto: {
    camera: 'Scatta una foto',
    library: 'Scegli una foto',
    sample: 'Prova una foto sintetica',
    sampleHint:
      'Nella demo fotografi una pagina sintetica disegnata su questo dispositivo dalla documentazione del paziente di esempio.',
    reading: 'Lettura della foto su questo dispositivo…',
    private:
      'La foto viene letta su questo dispositivo e non viene mai salvata né inviata. Viene salvato solo ciò che decidi di tenere.',
    pageAlt: 'La foto che è stata letta',
    wordsTitle: 'Parole lette dalla foto',
    snapTitle: 'Foto di un referto',
    snapBody:
      'Scatta o scegli la foto di un referto di anatomia patologica o di laboratorio. Le sue parole vengono lette su questo dispositivo e ogni dato deve citarle.',
    resultsTitle: 'Foto di un referto cartaceo',
    resultsBody:
      'Scatta o scegli la foto di un referto stampato di laboratorio o di diagnostica per immagini. Si tengono solo i numeri e le frasi stampati sul foglio.',
    visitTitle: 'Foto del riepilogo',
    visitBody:
      'Scatta o scegli la foto del riepilogo della visita. Le sue parole vengono lette su questo dispositivo, poi scegli cosa tenere.',
    errors: {
      DEMO_ONLY: 'Nella demo si può leggere solo la foto sintetica.',
      DISABLED: 'La lettura delle foto è disattivata per ora. Puoi incollare il testo.',
      NO_READER: 'Questo dispositivo non può leggere il testo dalle foto. Puoi incollare il testo.',
      IMAGE_UNREADABLE: 'Non è stato possibile aprire questa foto. Prova con un’altra.',
      NO_TEXT:
        'Non abbiamo trovato testo in questa foto. Scattala di nuovo con buona luce, in piano e a fuoco.',
      NOTHING_FOUND:
        'Abbiamo letto la pagina ma non abbiamo trovato nulla da aggiungere. Puoi aggiungere i dati a mano.',
      NO_SAMPLE: 'Questo paziente di esempio non ha una pagina sintetica da fotografare.',
    },
  },
};
