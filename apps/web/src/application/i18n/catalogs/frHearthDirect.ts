// French copy for the Hearth direct link (the WebRTC fast path): how each member is reached.
import type { Translation } from '../translate';

export const frHearthDirect = {
  hearthDirect: {
    route: {
      DIRECT: 'Lien direct',
      CONNECTING: 'Connexion directe…',
      MAILBOX: 'Par la boîte aux lettres',
    },
    routeHint:
      'Quand deux appareils du cercle sont ouverts en même temps, ils se parlent directement, toujours chiffrés de bout en bout, sans serveur entre eux. Sinon, les messages attendent dans la boîte aux lettres chiffrée.',
  },
} satisfies Translation;
