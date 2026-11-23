// Spanish copy for Hearth push (translation of enHearthPush.ts).
import type { Translation } from '../translate';

export const esHearthPush = {
  hearthPush: {
    title: 'Inclusion',
    body: 'Inclusion tiene novedades.',
    cardTitle: 'Avisos con la app cerrada',
    lede: 'Recibe un aviso discreto en este dispositivo cuando alguien del círculo envía una alerta. El aviso nunca dice qué pasó ni de quién se trata. Abre Inclusion para leerlo.',
    statusOn: 'Activados en este dispositivo.',
    statusOff: 'Desactivados en este dispositivo.',
    turnOn: 'Activar avisos',
    turnOff: 'Desactivar avisos',
    turnedOn: 'Los avisos están activados en este dispositivo.',
    turnedOff: 'Los avisos están desactivados en este dispositivo.',
    blocked:
      'Las notificaciones de Inclusion están bloqueadas en este dispositivo. Permítelas en los ajustes del navegador o del sistema y vuelve a intentarlo.',
    unavailable:
      'Este dispositivo o navegador no puede recibir avisos con Inclusion cerrada. Las alertas nuevas se muestran al abrir la app.',
    demo: 'El portátil familiar simulado vive en este navegador, así que no necesita avisos. Para probarlos, vincula una segunda demo en otra pestaña o en otro dispositivo.',
    failed: 'No se pudieron activar los avisos. Revisa tu conexión y vuelve a intentarlo.',
    privacy:
      'Cómo se mantiene privado: el servidor solo guarda un espacio de dispositivo aleatorio y un token de entrega para este círculo, nunca tu nombre ni tu cuenta. Cada aviso no lleva contenido.',
    channel: 'Avisos del círculo familiar',
    channelBody:
      'Un aviso discreto cuando alguien de tu círculo familiar envía una alerta. Nunca dice qué pasó.',
  },
} satisfies Translation;
