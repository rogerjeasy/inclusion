// German copy for the Hearth direct link (the WebRTC fast path): how each member is reached.
import type { Translation } from '../translate';

export const deHearthDirect = {
  hearthDirect: {
    route: {
      DIRECT: 'Direkte Verbindung',
      CONNECTING: 'Direkte Verbindung wird aufgebaut…',
      MAILBOX: 'Über den Briefkasten',
    },
    routeHint:
      'Wenn zwei Geräte im Kreis gleichzeitig geöffnet sind, sprechen sie direkt miteinander, weiterhin Ende-zu-Ende-verschlüsselt und ohne Server dazwischen. Sonst warten Nachrichten im verschlüsselten Briefkasten.',
  },
} satisfies Translation;
