// The egress module (PRV-05, architecture §6.3): one place where a request is recorded in the
// privacy ledger before it leaves. Adapters hand it the ledger entry and the request; the entry is
// appended first, so even a request that fails or hangs is on the record. The connectivity probe
// used by the Airplane Challenge (PRV-04) goes through here too.
import type { LedgerPort, NewLedgerEntry } from '../../application';

export interface Egress {
  /** Appends `entry` to the ledger, then runs the request. */
  send<T>(entry: NewLedgerEntry, request: () => Promise<T>): Promise<T>;
  /**
   * Whether this device can reach the network right now: a content-free HEAD request for the
   * public trial manifest (the same request for everyone). Never throws.
   */
  probe(): Promise<boolean>;
}

export interface EgressDeps {
  readonly fetch?: typeof fetch;
  readonly online?: () => boolean;
  readonly host?: string;
  readonly timeoutMs?: number;
}

export const PROBE_PATH = '/bundles/oncology-us.json';

export function createEgress(ledger: LedgerPort, deps: EgressDeps = {}): Egress {
  const doFetch = deps.fetch ?? ((input, init) => fetch(input, init));
  const online = deps.online ?? (() => navigator.onLine);
  const host = deps.host ?? (typeof location === 'undefined' ? 'this site' : location.host);
  const timeoutMs = deps.timeoutMs ?? 4000;

  const send = async <T>(entry: NewLedgerEntry, request: () => Promise<T>): Promise<T> => {
    await ledger.append(entry);
    return request();
  };

  return {
    send,
    async probe() {
      // The browser already knows it has no connection: nothing to ask the network.
      if (!online()) return false;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await send(
          {
            host,
            purpose: 'CONNECTIVITY_PROBE',
            bytesOut: 0,
            bytesIn: 0,
            dataClass: 'PUBLIC',
            carriesPatientData: false,
          },
          () =>
            doFetch(`${PROBE_PATH}?probe=${Date.now().toString(36)}`, {
              method: 'HEAD',
              cache: 'no-store',
              credentials: 'omit',
              signal: ctrl.signal,
            }),
        );
        // Any HTTP answer, even 404, proves the network is reachable. A service worker answering
        // from its cache would not get here for a no-store HEAD request.
        return res.status > 0;
      } catch {
        return false;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
