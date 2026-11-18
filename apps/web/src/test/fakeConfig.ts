// A ConfigPort for UI tests: the bundled defaults, with any settings overridden; set() simulates
// newly activated Remote Config values.
import {
  DEFAULT_SETTINGS,
  type ConfigPort,
  type Feature,
  type RemoteSettings,
} from '../application';

export interface FakeConfigOptions {
  readonly settings?: Partial<Omit<RemoteSettings, 'features'>>;
  readonly off?: readonly Feature[];
  readonly appVersion?: string;
}

export function fakeConfig(options: FakeConfigOptions = {}) {
  const listeners = new Set<() => void>();
  const build = (o: FakeConfigOptions): RemoteSettings => ({
    ...DEFAULT_SETTINGS,
    ...o.settings,
    features: Object.fromEntries(
      Object.entries(DEFAULT_SETTINGS.features).map(([f, on]) => [
        f,
        on && !(o.off ?? []).includes(f as Feature),
      ]),
    ) as Record<Feature, boolean>,
  });
  let current = build(options);
  const port: ConfigPort = {
    appVersion: options.appVersion ?? '1.0.0',
    settings: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh: async () => undefined,
  };
  return {
    port,
    set(next: FakeConfigOptions) {
      current = build(next);
      listeners.forEach((l) => l());
    },
  };
}
