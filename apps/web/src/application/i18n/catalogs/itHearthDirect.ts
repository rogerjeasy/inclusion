// Italian copy for the Hearth direct link (the WebRTC fast path): how each member is reached.
import type { Translation } from '../translate';

export const itHearthDirect = {
  hearthDirect: {
    route: {
      DIRECT: 'Collegamento diretto',
      CONNECTING: 'Collegamento diretto in corso…',
      MAILBOX: 'Tramite la casella',
    },
    routeHint:
      'Quando due dispositivi del cerchio sono aperti nello stesso momento, si parlano direttamente, sempre cifrati end-to-end, senza un server in mezzo. Altrimenti i messaggi aspettano nella casella cifrata.',
  },
} satisfies Translation;
