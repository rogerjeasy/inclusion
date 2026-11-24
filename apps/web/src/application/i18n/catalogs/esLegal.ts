// Spanish copy for the privacy policy and the terms of use (translation of enLegal.ts).
import type { Translation } from '../translate';

export const esLegal = {
  legal: {
    updated: 'Última actualización: {date}',
    draftTitle: 'Borrador: faltan algunos datos',
    draftBody:
      'Aún no figuran el nombre, la dirección y el correo de contacto de las personas que gestionan Inclusion. El propietario de este sitio debe añadirlos antes de que esta página sea definitiva.',
    notSet: 'Aún sin completar',
    operatorTitle: 'Quién gestiona Inclusion',
    operatorName: 'Operador',
    operatorAddress: 'Dirección',
    operatorEmail: 'Correo de contacto',
    operatorLaw: 'Ley aplicable',
    contentsLabel: 'En esta página',
    linksLabel: 'Información legal',
    privacyLink: 'Política de privacidad',
    termsLink: 'Condiciones de uso',
    agree:
      'Al iniciar sesión o probar la demo, usted acepta las condiciones de uso y la política de privacidad.',
    privacy: {
      eyebrow: 'Política de privacidad',
      title: 'Sus datos de salud se quedan en su dispositivo',
      lede: 'Qué guarda Inclusion en su dispositivo, qué puede llegar a enviar, quién nos ayuda a gestionarla y cómo borrarlo todo.',
      summary: {
        title: 'En resumen',
        li1: 'Sus registros, datos y resultados se leen y se revisan en su dispositivo. No se nos envían.',
        li2: 'Lo que usted guarda se bloquea (se cifra) en su dispositivo, con una clave que nunca sale de él.',
        li3: 'Algunas funciones usan internet. Cada una aparece abajo, y el Registro de privacidad de la app muestra cada solicitud que hace la app.',
        li4: 'Los datos de salud van a un modelo de IA en la nube solo si usted lo activa, y solo como un resumen breve, sin nombre ni otros datos que le identifiquen.',
        li5: 'Nunca vendemos sus datos. No hay anuncios ni rastreadores publicitarios.',
        li6: 'Puede borrar todo lo que hay en su dispositivo en cualquier momento con Borrarlo todo (Panic Wipe).',
      },
      device: {
        title: 'Lo que se queda en su dispositivo',
        p1: 'Inclusion hace su trabajo principal en su teléfono o su ordenador: ahí lee sus registros, encuentra los datos y los compara con la lista de ensayos.',
        li1: 'Los registros que usted importa o fotografía, los datos que confirma, sus notas y sus registros diarios, sus resultados y sus ensayos guardados.',
        li2: 'Todo esto se guarda en una bóveda cifrada en su dispositivo. En la web, la clave del bloqueo no se puede copiar fuera del navegador.',
        li3: 'La IA que funciona en su dispositivo (Gemini Nano en Chrome o en Android, o el modelo integrado de Apple en iPhone) lee ahí sus registros. Ese texto no sale del dispositivo.',
        li4: 'Su idioma, su tema y sus demás ajustes también se guardan solo en su dispositivo.',
      },
      sent: {
        title: 'Lo que sale de su dispositivo, y cuándo',
        p1: 'La app necesita internet para algunas cosas. Ninguna de ellas envía sus registros.',
        li1: 'Lista de ensayos: la app descarga la misma lista pública de ensayos que recibe todo el mundo. No se envía nada sobre usted para obtenerla.',
        li2: 'Inicio de sesión: si crea una cuenta, Firebase Authentication (de Google) guarda su correo electrónico, su número de teléfono o el ID de su cuenta de Google o Apple, para que pueda iniciar sesión.',
        li3: 'Control de seguridad: para frenar el abuso, la app demuestra que es la app real (reCAPTCHA Enterprise en la web, Play Integrity en Android, App Attest en iPhone). Estos controles usan señales del dispositivo y del navegador, nunca sus datos de salud.',
        li4: 'Ajustes de la app: la app descarga interruptores (activado o desactivado) y límites desde Firebase Remote Config. Para esto usa un ID aleatorio de la instalación de la app.',
        li5: 'Explicaciones de pruebas de laboratorio: cuando usted pregunta qué significa una prueba, solo el nombre público de la prueba va al modelo de IA en la nube de Google, nunca su resultado.',
        li6: 'Informar de un problema: si informa de un error en la ficha de un ensayo, recibimos el ID del ensayo, el tipo de problema y el comentario que escriba, si escribe uno. Por favor, no ponga datos personales en el comentario.',
        li7: 'Portal del paciente: si conecta un portal del paciente, sus registros van directamente del portal a su dispositivo. No pasan por nuestros servidores.',
        li8: 'Visitas al sitio web: como cualquier sitio web, nuestro servicio de alojamiento (Google) ve su dirección de internet y el tipo de navegador cuando se cargan las páginas.',
      },
      cloud: {
        title: 'Respaldo de IA en la nube: solo si usted lo activa',
        p1: 'Si su dispositivo no puede ejecutar la IA por sí mismo, puede elegir «Primero el dispositivo, respaldo privado en la nube» en Privacidad. Solo entonces la app puede enviar un resumen breve al modelo Gemini de Google, a través de Firebase AI Logic y la Gemini Developer API.',
        p2: 'El resumen no lleva nombre, fecha de nacimiento, dirección, código postal, número de historia, notas, citas textuales ni fechas exactas. Lleva los datos que necesitan las reglas del ensayo (como el tipo de cáncer o un valor de laboratorio) y las reglas que hay que revisar. El Registro de privacidad muestra el resumen exacto cada vez.',
        p3: 'Puede desactivarlo en cualquier momento. Desactivamos los registros de supervisión de Firebase AI para estas llamadas. Google trata cada solicitud según las condiciones de la Gemini API.',
      },
      brief: {
        title: 'Compartir un resumen con su equipo médico',
        p1: 'Cuando comparte un resumen, primero se bloquea en su dispositivo. Nuestro servidor guarda solo la copia bloqueada. La clave está en la parte del enlace que va después del signo #, que los navegadores nunca envían a un servidor.',
        p2: 'Cualquier persona con el enlace completo puede abrir el resumen, así que compártalo solo con su equipo médico. Un enlace funciona hasta 7 días. Después deja de funcionar y la copia guardada se elimina.',
        p3: 'Las respuestas de su equipo médico se bloquean con la misma clave. Usted elige qué respuestas conservar.',
      },
      hearth: {
        title: 'Círculo familiar (Hearth)',
        p1: 'Si crea un círculo familiar, sus dispositivos comparten entre sí datos, resultados y alertas. Todo se bloquea en un dispositivo antes de enviarse, con claves que solo tienen los miembros del círculo. Nuestro servidor guarda buzones bloqueados que no puede leer, y no sabe quién está en el círculo.',
        p2: 'Cada elemento de un buzón tiene una fecha de fin de 30 días como máximo. Cuando dos miembros están en línea a la vez, los datos pueden ir directamente de un dispositivo a otro. Para conectarse, los dispositivos consultan el servidor STUN público de Google, que ve sus direcciones de internet.',
        p3: 'Si un dispositivo de la familia responde a sus preguntas sobre ensayos, usa su propia IA en el dispositivo, nunca la nube.',
      },
      push: {
        title: 'Notificaciones',
        p1: 'Si activa las alertas del círculo, el token de notificaciones de su dispositivo (de Firebase Cloud Messaging) se guarda en un espacio aleatorio del círculo, sin nombre ni cuenta. El token deja de usarse a los 30 días, salvo que la app lo renueve.',
        p2: 'Un aviso solo dice «Inclusion tiene novedades». Nunca dice qué pasó ni a quién se refiere. Las apps de Android y iPhone también pueden recibir un mensaje vacío cuando hay una nueva lista de ensayos.',
      },
      pressure: {
        title: 'Mapa de criterios que excluyen: solo si usted participa',
        p1: 'Si decide ayudar, una vez por semana su dispositivo elige un tipo de regla de ensayo que le dejó fuera. Antes de enviarlo, añade ruido aleatorio en su dispositivo (un método llamado respuesta aleatorizada), así que ninguna respuesta por sí sola dice nada seguro sobre usted.',
        p2: 'El servidor guarda solo totales. Puede dejarlo en cualquier momento.',
      },
      counts: {
        title: 'Recuentos de uso: solo si usted los activa',
        p1: 'Puede elegir enviar recuentos que nos ayudan a mejorar la app: dónde funcionó la IA (en el dispositivo, en la nube o solo con reglas), cuánto tardó más o menos y si tuvo que recurrir a una alternativa. También puede elegir sumarse a recuentos públicos, como el número de revisiones hechas.',
        p2: 'Los recuentos se suman a totales diarios. No llevan datos de salud, ni IDs de ensayos, ni horas exactas. El uso de la demo nunca cuenta. Para frenar el abuso, el servidor cuenta cuántas veces envía recuentos cada cuenta ese día, y borra ese conteo a los dos días.',
      },
      demo: {
        title: 'La demo',
        p1: '«Probar la demo» inicia su sesión como un nuevo usuario anónimo, sin cuenta. Solo muestra pacientes ficticios (inventados). Por favor, no introduzca datos de salud reales en la demo.',
        p2: 'Al terminar la demo, se elimina ese usuario anónimo. Cualquier usuario de demo que quede se elimina a los 30 días.',
      },
      processors: {
        title: 'Quién nos ayuda a gestionar Inclusion',
        p1: 'Usamos servicios de Google: Firebase (Authentication, Cloud Firestore, Cloud Functions, Hosting, Remote Config, App Check, Cloud Messaging y AI Logic), Google Cloud, reCAPTCHA Enterprise y la Gemini Developer API. Google trata los datos por nosotros según sus propias condiciones. Nuestros servidores están en Estados Unidos.',
        p2: 'En los teléfonos, Apple y Google también entregan la app, sus actualizaciones y las notificaciones push.',
      },
      sale: {
        title: 'No vendemos sus datos',
        p1: 'Nunca vendemos ni alquilamos sus datos, y no los usamos para anuncios. Solo compartimos datos con los servicios de arriba, o cuando la ley lo exige.',
      },
      keep: {
        title: 'Cuánto tiempo guardamos los datos',
        li1: 'Datos en su dispositivo: hasta que usted los borre, o hasta el borrado automático, si lo configuró.',
        li2: 'Resúmenes compartidos: hasta 7 días.',
        li3: 'Elementos del círculo familiar y tokens de notificaciones: hasta 30 días cada uno.',
        li4: 'Usuarios de demo: se eliminan al terminar la demo, o a los 30 días.',
        li5: 'Su cuenta: hasta que nos pida eliminarla.',
        li6: 'Informes de problemas: el tiempo que los necesitemos para corregir la ficha del ensayo.',
      },
      erase: {
        title: 'Cómo borrarlo todo',
        li1: 'En su dispositivo: abra Privacidad y toque Borrarlo todo (Panic Wipe). Primero se borra la clave, así que no queda nada legible. También puede configurar que se borre solo tras algunos días sin uso.',
        li2: 'La demo: cierre la sesión o empiece una nueva demo. Cualquiera de las dos cosas elimina el usuario de demo.',
        li3: 'Su cuenta: escríbanos a la dirección de contacto de esta página y pídanos que la eliminemos. La eliminamos en un plazo de 30 días. Sus datos de salud nunca estuvieron en nuestros servidores, así que no hay nada más que quitar.',
      },
      rights: {
        title: 'Sus derechos',
        p1: 'Según dónde viva (por ejemplo, el RGPD en Europa o la CCPA en California), puede tener derecho a ver, corregir, eliminar o trasladar sus datos, y a oponerse a la forma en que se usan.',
        p2: 'La mayoría de sus datos están solo en su dispositivo, donde usted los controla. Para todo lo demás, contáctenos. También puede presentar una queja ante la autoridad de protección de datos de su lugar de residencia.',
      },
      children: {
        title: 'Menores',
        p1: 'Inclusion es para adultos de 18 años o más, y para cuidadores que ayudan a un paciente. No está pensada para que los menores la usen solos.',
      },
      changes: {
        title: 'Cambios en esta política',
        p1: 'Si cambiamos esta política, actualizamos la fecha de arriba. Si un cambio es importante, también se lo decimos en la app.',
      },
      contact: {
        title: 'Contacto',
        p1: '¿Tiene preguntas sobre su privacidad o quiere eliminar su cuenta? Escriba al correo de contacto que aparece abajo.',
      },
    },
    terms: {
      eyebrow: 'Condiciones de uso',
      title: 'Las reglas para usar Inclusion',
      lede: 'Qué es Inclusion, qué no es y qué le pedimos a usted. Léalas antes de usar la app.',
      accept: {
        title: 'Aceptar estas condiciones',
        p1: 'Estas condiciones son un acuerdo entre usted y el operador que figura en esta página. Al usar Inclusion, incluida la demo, usted las acepta. Si no está de acuerdo, por favor no la use.',
      },
      advice: {
        title: 'No es consejo médico',
        p1: 'Inclusion le ayuda a prepararse para hablar con su equipo médico sobre ensayos clínicos. No da consejo médico, diagnóstico ni tratamiento.',
        p2: 'Hable siempre con su médico antes de tomar una decisión de salud. En una emergencia, llame al número de emergencias de su zona.',
      },
      device: {
        title: 'No es un producto sanitario',
        p1: 'Inclusion no es un producto sanitario. Ninguna autoridad sanitaria (como la FDA) la ha autorizado ni aprobado. No la use para diagnosticar, tratar ni vigilar ninguna enfermedad.',
      },
      results: {
        title: 'Qué significa un resultado',
        p1: '«Posible coincidencia» significa que ninguna de las reglas del ensayo que pudimos revisar le dejó fuera. No es una promesa: solo el equipo del estudio puede confirmar si usted puede participar en un ensayo.',
        p2: 'Los datos de los ensayos vienen de ClinicalTrials.gov y pueden estar desactualizados o ser incorrectos. La IA puede equivocarse, así que revise siempre el texto original del ensayo con el equipo del estudio.',
      },
      who: {
        title: 'Quién puede usar Inclusion',
        p1: 'Debe tener 18 años o más. Puede usar Inclusion para usted, o como cuidador de un paciente que esté de acuerdo, o en cuyo nombre tenga permiso para actuar.',
      },
      status: {
        title: 'Un proyecto de investigación y demostración',
        p1: 'Inclusion es un proyecto de investigación y demostración. Las funciones pueden cambiar, dejar de funcionar o retirarse en cualquier momento.',
        p2: 'La demo usa solo pacientes ficticios (inventados). No introduzca en la demo datos de salud de una persona real.',
      },
      care: {
        title: 'Su cuenta y su dispositivo',
        p1: 'Proteja sus datos de inicio de sesión y su dispositivo. Sus datos de salud se guardan solo en su dispositivo, así que si lo pierde o lo borra, no podemos recuperar los datos.',
      },
      fair: {
        title: 'Uso justo',
        li1: 'No intente romper ni sobrecargar la app, ni saltarse su seguridad.',
        li2: 'No use Inclusion para hacer daño a nadie ni para recopilar datos de otras personas.',
        li3: 'Comparta el enlace de un resumen solo con personas de confianza: cualquiera con el enlace puede abrirlo hasta que caduque.',
        li4: 'No ponga datos personales en un informe de problema.',
      },
      code: {
        title: 'Código abierto',
        p1: 'El código fuente de Inclusion es abierto, bajo la Apache License 2.0. Esa licencia cubre el código. Estas condiciones cubren su uso del servicio que gestionamos. Los demás nombres y logotipos pertenecen a sus dueños.',
      },
      warranty: {
        title: 'Sin garantía',
        p1: 'Inclusion se ofrece «tal cual» y «según disponibilidad», sin ninguna garantía, en la medida en que la ley lo permita. No prometemos que sea correcta, completa, que esté siempre disponible ni que no tenga errores.',
      },
      liability: {
        title: 'Límites de nuestra responsabilidad',
        p1: 'En la medida en que la ley lo permita, el operador no es responsable de ninguna pérdida o daño por usar Inclusion, o por no poder usarla, incluidas las decisiones tomadas por sus resultados. Algunos lugares no permiten estos límites, así que puede que no se apliquen a usted.',
      },
      changes: {
        title: 'Cambios y fin del uso',
        p1: 'Podemos cambiar estas condiciones. Actualizamos la fecha de arriba y se lo decimos en la app si un cambio es importante. Puede dejar de usar Inclusion en cualquier momento. Para quitar antes sus datos, use Borrarlo todo.',
      },
      law: {
        title: 'Ley aplicable',
        p1: 'Estas condiciones se rigen por la ley que se indica abajo.',
      },
      contact: {
        title: 'Contacto',
        p1: '¿Tiene preguntas sobre estas condiciones? Escriba al correo de contacto que aparece abajo.',
      },
    },
  },
} satisfies Translation;
