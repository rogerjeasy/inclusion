// The generated Hearth push worker, run against a fake service-worker global: it shows only the
// generic notice (never anything from the payload) and a tap opens the Family circle page.
import { hearthPushWorkerSource } from './serviceWorker';

type Handler = (e: {
  waitUntil(p: Promise<unknown>): void;
  notification?: { close(): void };
}) => void;

function run(opts: { lang?: string; focused?: boolean } = {}) {
  const handlers: Record<string, Handler> = {};
  const shown: { title: string; options: NotificationOptions }[] = [];
  const opened: string[] = [];
  const navigated: string[] = [];
  const win = {
    focused: opts.focused ?? false,
    visibilityState: opts.focused ? 'visible' : 'hidden',
    focus: async () => win,
    navigate: async (u: string) => void navigated.push(u),
  };
  const self = {
    navigator: { language: opts.lang ?? 'en-US' },
    addEventListener: (type: string, h: Handler) => (handlers[type] = h),
    skipWaiting: () => undefined,
    clients: {
      claim: async () => undefined,
      matchAll: async () => (opts.focused === undefined ? [] : [win]),
      openWindow: async (u: string) => void opened.push(u),
    },
    registration: {
      showNotification: async (title: string, options: NotificationOptions) =>
        void shown.push({ title, options }),
    },
  };
  const source = hearthPushWorkerSource(
    {
      en: { title: 'Inclusion', body: 'Inclusion has an update.' },
      fr: { title: 'Inclusion', body: 'Inclusion a du nouveau.' },
    },
    '/circle',
  );
  new Function('self', source)(self);
  const fire = async (type: string, extra: object = {}) => {
    let p: Promise<unknown> = Promise.resolve();
    handlers[type]?.({ waitUntil: (x) => (p = x), ...extra });
    await p;
  };
  return { fire, shown, opened, navigated, source };
}

describe('Hearth push service worker', () => {
  it('shows the generic notice in the device language, whatever the push carries', async () => {
    const w = run({ lang: 'fr-CH' });
    await w.fire('push', { data: { json: () => ({ name: 'Rosa', kind: 'RED_FLAG' }) } });
    expect(w.shown).toEqual([
      {
        title: 'Inclusion',
        options: expect.objectContaining({ body: 'Inclusion a du nouveau.', tag: 'hearth' }),
      },
    ]);
    expect(w.source).not.toMatch(/\.data\b|json\(/);
  });
  it('falls back to English, and stays quiet while the app is open and focused', async () => {
    const w = run({ lang: 'pt-BR' });
    await w.fire('push');
    expect(w.shown[0]?.options.body).toBe('Inclusion has an update.');
    const open = run({ focused: true });
    await open.fire('push');
    expect(open.shown).toEqual([]);
  });
  it('opens the Family circle page on a tap', async () => {
    const w = run();
    await w.fire('notificationclick', { notification: { close: () => undefined } });
    expect(w.opened).toEqual(['/circle']);
    const existing = run({ focused: false });
    await existing.fire('notificationclick', { notification: { close: () => undefined } });
    expect(existing.navigated).toEqual(['/circle']);
  });
});
