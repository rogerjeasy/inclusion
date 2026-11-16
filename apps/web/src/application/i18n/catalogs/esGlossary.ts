// Spanish plain-language glossary (translation of enGlossary.ts).
import type { Translation } from '../translate';

export const esGlossary = {
  glossary: {
    nav: 'Glosario',
    eyebrow: 'Palabras sencillas',
    title: 'Glosario',
    lede: 'Explicaciones breves de las palabras que usan los anuncios de ensayos. Toque una palabra subrayada en cualquier parte de la aplicación para ver su significado.',
    search: 'Buscar una palabra',
    searchHint: 'Por ejemplo: ECOG, lavado, HER2',
    none: 'Ninguna palabra coincide con «{query}».',
    count: 'Palabras encontradas: {count}',
    open: 'Qué significa «{term}»',
    more: 'Ver todas las palabras',
    note: 'Estas explicaciones son generales. Su equipo de atención puede decirle qué significan en su caso.',
    terms: {
      ecog: {
        name: 'Estado funcional ECOG',
        body: 'Una puntuación de 0 a 5 que indica cuánto afecta la enfermedad a su vida diaria. 0 significa plena actividad; los números más altos indican que se necesita más descanso o ayuda. Muchos ensayos piden 0 o 1.',
      },
      karnofsky: {
        name: 'Índice de Karnofsky (KPS)',
        body: 'Otra forma de puntuar qué tan bien se desenvuelve en las actividades diarias, desde 100 (sin síntomas) hacia abajo. Muchos ensayos piden 70 o más.',
      },
      recist: {
        name: 'RECIST',
        body: 'Reglas comunes que usan los médicos para medir los tumores en las imágenes y decidir si han disminuido, crecido o se han mantenido igual.',
      },
      measurable: {
        name: 'Enfermedad medible',
        body: 'Un cáncer que se puede medir en una imagen, normalmente un tumor de al menos 1 cm. Los ensayos lo usan para ver si un tratamiento funciona.',
      },
      ihc: {
        name: 'IHC (inmunohistoquímica)',
        body: 'Una prueba de laboratorio que tiñe una muestra de tejido para ver qué proteínas producen las células cancerosas. Los resultados de HER2 suelen escribirse como IHC 0, 1+, 2+ o 3+.',
      },
      ish: {
        name: 'ISH o FISH (hibridación in situ)',
        body: 'Una prueba de laboratorio que cuenta las copias de un gen, como HER2, en las células cancerosas. A menudo se hace cuando la IHC da un resultado poco claro (2+).',
      },
      her2: {
        name: 'HER2',
        body: 'Una proteína que hay en algunas células cancerosas y que puede ayudarlas a crecer. A los cánceres se les suele llamar HER2 positivos o HER2 negativos, y algunos medicamentos actúan sobre ella.',
      },
      her2Low: {
        name: 'HER2-low (HER2 bajo)',
        body: 'Un cáncer con una pequeña cantidad de HER2: IHC 1+, o IHC 2+ con una prueba ISH negativa. Antes se solía informar como HER2 negativo, pero algunos medicamentos más nuevos funcionan en estos casos.',
      },
      hormoneReceptor: {
        name: 'Receptores hormonales (RE, RP)',
        body: 'Proteínas que permiten que los estrógenos (RE) o la progesterona (RP) alimenten algunos cánceres de mama. «RH positivo» significa que el cáncer los tiene.',
      },
      tripleNegative: {
        name: 'Triple negativo',
        body: 'Un cáncer de mama sin receptores de estrógeno, sin receptores de progesterona y con poco HER2 o nada.',
      },
      pdl1: {
        name: 'PD-L1',
        body: 'Una proteína que puede ayudar al cáncer a esconderse del sistema inmunitario. La puntuación de una prueba de PD-L1 puede ayudar a saber si la inmunoterapia podría servir.',
      },
      checkpoint: {
        name: 'Inmunoterapia (inhibidor de puntos de control)',
        body: 'Medicamentos que ayudan a su sistema inmunitario a encontrar y atacar el cáncer, como los bloqueadores de PD-1 o PD-L1.',
      },
      egfr: {
        name: 'EGFR',
        body: 'Un gen que puede cambiar (mutar) en algunos cánceres de pulmón. Algunas pastillas actúan sobre los cánceres con una mutación de EGFR.',
      },
      alk: {
        name: 'ALK',
        body: 'Un gen que en algunos cánceres de pulmón puede unirse a otro gen. Algunas pastillas actúan sobre los cánceres ALK positivos.',
      },
      kras: {
        name: 'KRAS',
        body: 'Un gen que cambia a menudo en los cánceres de pulmón, de colon y otros. Algunos medicamentos más nuevos actúan sobre un cambio concreto, llamado G12C.',
      },
      brca: {
        name: 'BRCA1 y BRCA2',
        body: 'Genes que ayudan a reparar el ADN dañado. Un cambio heredado en uno de ellos aumenta el riesgo de cáncer y puede ser importante para algunos tratamientos.',
      },
      mutation: {
        name: 'Mutación',
        body: 'Un cambio en un gen. Algunos cambios en las células cancerosas pueden ser el objetivo de medicamentos específicos.',
      },
      ctdna: {
        name: 'Biopsia líquida (ADN tumoral circulante, ctDNA)',
        body: 'Un análisis de sangre que busca pequeños fragmentos de ADN del tumor en la sangre, en lugar de tomar tejido.',
      },
      metastatic: {
        name: 'Metastásico',
        body: 'Un cáncer que se ha extendido desde el lugar donde empezó a otras partes del cuerpo.',
      },
      brainMets: {
        name: 'Metástasis cerebrales',
        body: 'Un cáncer que se ha extendido al cerebro. Los ensayos suelen preguntar si están presentes, si han sido tratadas y si están estables.',
      },
      lineOfTherapy: {
        name: 'Línea de tratamiento',
        body: 'Cada plan de tratamiento distinto que ha recibido contra el cáncer, contado en orden. Una nueva línea suele empezar cuando se cambia el tratamiento porque el cáncer ha crecido.',
      },
      adc: {
        name: 'Anticuerpo conjugado con un fármaco (ADC)',
        body: 'Un medicamento que une un anticuerpo a un fármaco potente contra el cáncer, para llevar ese fármaco hasta las células cancerosas.',
      },
      tki: {
        name: 'Inhibidor de la tirosina cinasa (TKI)',
        body: 'Un tipo de pastilla dirigida que bloquea las señales que las células cancerosas usan para crecer, por ejemplo para EGFR o ALK.',
      },
      cdk46: {
        name: 'Inhibidor de CDK4/6',
        body: 'Un tipo de pastilla que suele darse junto con la terapia hormonal en el cáncer de mama con receptores hormonales positivos.',
      },
      endocrine: {
        name: 'Terapia hormonal (endocrina)',
        body: 'Medicamentos que reducen o bloquean las hormonas que alimentan algunos cánceres, como los inhibidores de la aromatasa o el tamoxifeno.',
      },
      adjuvant: {
        name: 'Adyuvante',
        body: 'Tratamiento que se da después de la cirugía para disminuir la probabilidad de que el cáncer vuelva.',
      },
      neoadjuvant: {
        name: 'Neoadyuvante',
        body: 'Tratamiento que se da antes de la cirugía, a menudo para reducir primero el tamaño del tumor.',
      },
      washout: {
        name: 'Periodo de lavado',
        body: 'Un tiempo establecido sin ciertos tratamientos antes de que empiece un ensayo, para que los medicamentos anteriores no afecten a los resultados.',
      },
      histology: {
        name: 'Confirmado histológicamente',
        body: 'Confirmado al observar una muestra de tejido con el microscopio.',
      },
      biopsy: {
        name: 'Biopsia',
        body: 'Extraer un pequeño trozo de tejido para analizarlo en un laboratorio. Algunos ensayos piden una nueva biopsia antes de empezar.',
      },
      lvef: {
        name: 'LVEF (fracción de eyección del ventrículo izquierdo)',
        body: 'La cantidad de sangre que su corazón bombea en cada latido, expresada en porcentaje. Se mide con una prueba de imagen del corazón.',
      },
      qtc: {
        name: 'QTc',
        body: 'Una medida de tiempo en un registro del corazón (ECG). Algunos medicamentos pueden alargarla, por eso los ensayos fijan un límite.',
      },
      anc: {
        name: 'Neutrófilos (ANC)',
        body: 'Glóbulos blancos que combaten las infecciones. Los ensayos comprueban su cantidad para asegurarse de que el tratamiento es seguro.',
      },
      platelets: {
        name: 'Plaquetas',
        body: 'Células de la sangre que ayudan a que la sangre se coagule. Los ensayos comprueban su cantidad antes del tratamiento.',
      },
      hemoglobin: {
        name: 'Hemoglobina',
        body: 'La proteína de los glóbulos rojos que transporta el oxígeno. Un nivel bajo se llama anemia.',
      },
      kidney: {
        name: 'Pruebas renales (creatinina, eGFR)',
        body: 'Análisis de sangre que muestran qué tan bien filtran sus riñones los desechos. Los ensayos las comprueban antes del tratamiento.',
      },
      liver: {
        name: 'Pruebas hepáticas (AST, ALT)',
        body: 'Análisis de sangre que muestran cómo está funcionando su hígado. Los ensayos suelen fijar un límite superior.',
      },
      bilirubin: {
        name: 'Bilirrubina',
        body: 'Una sustancia que el hígado elimina de la sangre. Un nivel alto puede significar que el hígado está sobrecargado.',
      },
      uln: {
        name: 'ULN (límite superior de la normalidad, LSN)',
        body: 'El valor más alto de una prueba de laboratorio que todavía es normal en su laboratorio. «2 × ULN» significa hasta el doble de ese valor.',
      },
      randomized: {
        name: 'Aleatorizado',
        body: 'Las personas se reparten en grupos al azar, como al lanzar una moneda, para poder comparar los grupos de forma justa.',
      },
      placebo: {
        name: 'Placebo',
        body: 'Algo que se parece al medicamento del estudio pero no contiene ningún medicamento. En los ensayos de cáncer suele darse junto con el tratamiento habitual, no en lugar de él.',
      },
      consent: {
        name: 'Consentimiento informado',
        body: 'El proceso en el que el equipo del estudio le explica el ensayo y usted decide, por escrito, si participa. Puede dejarlo en cualquier momento.',
      },
    },
  },
} satisfies Translation;
