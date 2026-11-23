// Hearth push for the open circle: keeps this device's registration fresh while push is on (one
// write per app start, which also renews its 30-day expiry), and gives the Family circle page the
// status and the on/off actions. Rendered by HearthProvider, inside its context.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { HearthCryptoPort } from './ports';
import { pushCircle, pushStatus, type HearthPushServices, type PushStatus } from './push';
import type { HearthMembership, HearthSettings } from './state';

export type PushEnableResult = 'ON' | 'BLOCKED' | 'FAILED';

export interface HearthPushValue {
  readonly status: PushStatus;
  enable(): Promise<PushEnableResult>;
  disable(): Promise<void>;
}

const UNAVAILABLE: HearthPushValue = {
  status: 'UNAVAILABLE',
  enable: async () => 'FAILED',
  disable: async () => undefined,
};

const HearthPushContext = createContext<HearthPushValue>(UNAVAILABLE);

export function HearthPushHost({
  services,
  crypto,
  membership,
  setSettings,
  children,
}: {
  services: HearthPushServices | undefined;
  crypto: HearthCryptoPort;
  membership: HearthMembership | null;
  setSettings: (patch: Partial<HearthSettings>) => Promise<void>;
  children: ReactNode;
}) {
  // Permission can change outside the app; re-read it after each action.
  const [, setTick] = useState(0);
  const refreshed = useRef(new Set<string>());
  const status = pushStatus(services, membership);
  const circle = membership?.transport === 'CLOUD' ? membership.keys.circle : null;
  const wantsPush = membership?.settings.push === true;
  const mRef = useRef(membership);
  mRef.current = membership;

  // While push is on: register once per app start (and after a rekey, which changes the slot).
  // When permission was withdrawn, take the token out of the circle.
  useEffect(() => {
    const m = mRef.current;
    if (!services || !m || !circle || !wantsPush) return;
    let live = true;
    void (async () => {
      const pc = await pushCircle(crypto, m);
      const key = `${circle}:${pc.slot}`;
      if (refreshed.current.has(key) || !live) return;
      refreshed.current.add(key);
      if (services.messaging.permission() !== 'granted') {
        await services.store.unregister(pc);
        return;
      }
      const token = await services.messaging.token(false);
      if (!token || !live) return;
      await services.store.ensureAuth(pc);
      await services.store.register(pc, token);
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [services, crypto, circle, wantsPush, membership?.keys.epoch]);

  const enable = useCallback(async (): Promise<PushEnableResult> => {
    const m = mRef.current;
    if (!services || !m || m.transport !== 'CLOUD') return 'FAILED';
    try {
      const token = await services.messaging.token(true);
      setTick((n) => n + 1);
      if (!token) return services.messaging.permission() === 'granted' ? 'FAILED' : 'BLOCKED';
      const pc = await pushCircle(crypto, m);
      await services.store.ensureAuth(pc);
      await services.store.register(pc, token);
      refreshed.current.add(`${pc.circle}:${pc.slot}`);
      await setSettings({ push: true });
      return 'ON';
    } catch {
      return 'FAILED';
    }
  }, [services, crypto, setSettings]);

  const disable = useCallback(async () => {
    const m = mRef.current;
    if (!services || !m) return;
    if (m.transport === 'CLOUD')
      await services.store.unregister(await pushCircle(crypto, m)).catch(() => undefined);
    await setSettings({ push: false });
    setTick((n) => n + 1);
  }, [services, crypto, setSettings]);

  return (
    <HearthPushContext.Provider value={{ status, enable, disable }}>
      {children}
    </HearthPushContext.Provider>
  );
}

/** Push for the open circle (UNAVAILABLE outside a HearthProvider or without push services). */
export const useHearthPush = (): HearthPushValue => useContext(HearthPushContext);
