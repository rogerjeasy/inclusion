// German copy for the iOS photo inputs (translation of enIosPhoto.ts).
import type { NativeTranslation } from './native';

export const deIosPhoto: NativeTranslation = {
  iosPhoto: {
    camera: 'Foto aufnehmen',
    library: 'Foto auswählen',
    sample: 'Synthetisches Foto ausprobieren',
    sampleHint:
      'In der Demo fotografieren Sie eine synthetische Seite, die auf diesem Gerät aus den Unterlagen der Beispielperson gezeichnet wird.',
    reading: 'Das Foto wird auf diesem Gerät gelesen …',
    private:
      'Das Foto wird auf diesem Gerät gelesen und nie gespeichert oder gesendet. Gespeichert wird nur, was Sie behalten.',
    pageAlt: 'Das Foto, das gelesen wurde',
    wordsTitle: 'Wörter, die auf dem Foto gelesen wurden',
    snapTitle: 'Foto eines Befunds',
    snapBody:
      'Nehmen Sie ein Foto eines Pathologie- oder Laborbefunds auf oder wählen Sie eines aus. Die Wörter werden auf diesem Gerät gelesen, und jede Angabe muss sie zitieren.',
    resultsTitle: 'Foto eines Papierbefunds',
    resultsBody:
      'Nehmen Sie ein Foto eines gedruckten Labor- oder Bildgebungsbefunds auf oder wählen Sie eines aus. Nur Zahlen und Sätze, die darauf gedruckt sind, werden behalten.',
    visitTitle: 'Foto der Zusammenfassung',
    visitBody:
      'Nehmen Sie ein Foto Ihrer Besuchszusammenfassung auf oder wählen Sie eines aus. Die Wörter werden auf diesem Gerät gelesen, dann wählen Sie, was Sie behalten.',
    errors: {
      DEMO_ONLY: 'In der Demo kann nur das synthetische Foto gelesen werden.',
      DISABLED:
        'Das Lesen von Fotos ist im Moment ausgeschaltet. Sie können den Text stattdessen einfügen.',
      NO_READER:
        'Dieses Gerät kann keinen Text aus Fotos lesen. Sie können den Text stattdessen einfügen.',
      IMAGE_UNREADABLE: 'Dieses Foto ließ sich nicht öffnen. Versuchen Sie ein anderes Foto.',
      NO_TEXT:
        'Auf diesem Foto wurde kein Text gefunden. Nehmen Sie es bei gutem Licht, flach und scharf erneut auf.',
      NOTHING_FOUND:
        'Wir haben die Seite gelesen, aber nichts zum Hinzufügen gefunden. Sie können Angaben von Hand hinzufügen.',
      NO_SAMPLE: 'Für diese Beispielperson gibt es keine synthetische Seite zum Fotografieren.',
    },
  },
};
