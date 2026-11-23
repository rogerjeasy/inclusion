// Hearth push for tests: a browser whose notification permission the test sets, and a store that
// records registrations, removals and pings instead of writing them.
import type {
  HearthPushServices,
  HearthPushStorePort,
  PushCircle,
  PushMessagingPort,
  PushPermission,
} from '../application';

export interface FakePush {
  readonly port: HearthPushServices;
  permission: PushPermission;
  /** What the browser answers when asked (with `ask`). */
  answer: 'granted' | 'denied';
  token: string | null;
  readonly auth: PushCircle[];
  readonly registered: { readonly c: PushCircle; readonly token: string }[];
  readonly unregistered: PushCircle[];
  readonly pings: { readonly c: PushCircle; readonly id: string }[];
}

export function fakePush(): FakePush {
  const f: FakePush = {
    permission: 'default',
    answer: 'granted',
    token: 'fake-fcm-token_0123456789:abcdef',
    auth: [],
    registered: [],
    unregistered: [],
    pings: [],
    port: undefined as unknown as HearthPushServices,
  };
  const messaging: PushMessagingPort = {
    permission: () => f.permission,
    async token(ask) {
      if (f.permission === 'unsupported') return null;
      if (f.permission === 'default' && ask) f.permission = f.answer;
      return f.permission === 'granted' ? f.token : null;
    },
  };
  const store: HearthPushStorePort = {
    ensureAuth: async (c) => void f.auth.push(c),
    register: async (c, token) => void f.registered.push({ c, token }),
    unregister: async (c) => void f.unregistered.push(c),
    ping: async (c, id) => void f.pings.push({ c, id }),
  };
  (f as { port: HearthPushServices }).port = { messaging, store };
  return f;
}
