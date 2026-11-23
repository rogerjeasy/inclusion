// Spanish copy for the iOS photo inputs (translation of enIosPhoto.ts).
import type { NativeTranslation } from './native';

export const esIosPhoto: NativeTranslation = {
  iosPhoto: {
    camera: 'Hacer una foto',
    library: 'Elegir una foto',
    sample: 'Probar una foto sintética',
    sampleHint:
      'En la demo, fotografías una página sintética dibujada en este dispositivo a partir de los registros del paciente de ejemplo.',
    reading: 'Leyendo la foto en este dispositivo…',
    private:
      'La foto se lee en este dispositivo y nunca se guarda ni se envía. Solo se guarda lo que decidas conservar.',
    pageAlt: 'La foto que se leyó',
    wordsTitle: 'Palabras leídas en la foto',
    snapTitle: 'Foto de un informe',
    snapBody:
      'Haz o elige una foto de un informe de patología o de laboratorio. Sus palabras se leen en este dispositivo y cada dato debe citarlas.',
    resultsTitle: 'Foto de un informe en papel',
    resultsBody:
      'Haz o elige una foto de un informe impreso de laboratorio o de imagen. Solo se conservan los números y las frases impresos en él.',
    visitTitle: 'Foto del resumen',
    visitBody:
      'Haz o elige una foto de tu resumen de la consulta. Sus palabras se leen en este dispositivo y luego eliges qué conservar.',
    errors: {
      DEMO_ONLY: 'En la demo, solo se puede leer la foto sintética.',
      DISABLED:
        'La lectura de fotos está desactivada por ahora. Puedes pegar el texto en su lugar.',
      NO_READER:
        'Este dispositivo no puede leer texto en fotos. Puedes pegar el texto en su lugar.',
      IMAGE_UNREADABLE: 'No se pudo abrir esta foto. Prueba con otra.',
      NO_TEXT: 'No encontramos texto en esta foto. Hazla de nuevo con buena luz, plana y enfocada.',
      NOTHING_FOUND:
        'Leímos la página pero no encontramos nada que añadir. Puedes añadir datos a mano.',
      NO_SAMPLE: 'Este paciente de ejemplo no tiene una página sintética para fotografiar.',
    },
  },
};
