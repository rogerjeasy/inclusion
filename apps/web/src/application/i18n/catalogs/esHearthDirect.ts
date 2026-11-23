// Spanish copy for the Hearth direct link (the WebRTC fast path): how each member is reached.
import type { Translation } from '../translate';

export const esHearthDirect = {
  hearthDirect: {
    route: {
      DIRECT: 'Enlace directo',
      CONNECTING: 'Conectando directamente…',
      MAILBOX: 'Por el buzón',
    },
    routeHint:
      'Cuando dos dispositivos del círculo están abiertos a la vez, se hablan directamente, siempre cifrados de extremo a extremo, sin un servidor en medio. Si no, los mensajes esperan en el buzón cifrado.',
  },
} satisfies Translation;
