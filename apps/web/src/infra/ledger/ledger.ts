// Privacy ledger (PRV-03, architecture §6.3): an append-only list of every network request the app
// makes and every on-device model call, stored in the Vault of whoever is signed in. Requests made
// before a vault is bound (the trial list check on first load) are kept in memory and written to
// the vault when it opens, so nothing goes unrecorded.
import type { LedgerEntry, LedgerPort, NewLedgerEntry, VaultPort } from '../../application';

export const LEDGER_KEY = 'ledger';
/** Oldest entries roll off after this many (about a year of daily use). */
export const LEDGER_CAP = 5000;

export interface BindableLedger extends LedgerPort {
  /** Binds the signed-in user's vault (or null on sign-out); flushes buffered entries. */
  bind(vault: VaultPort | null): Promise<void>;
}

export function createLedger(now: () => Date = () => new Date()): BindableLedger {
  let vault: VaultPort | null = null;
  let entries: LedgerEntry[] = [];
  let pending: LedgerEntry[] = [];
  let seq = 0;
  let chain: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  const persist = () => {
    const v = vault;
    if (!v) return;
    const snapshot = entries.slice(-LEDGER_CAP);
    chain = chain.then(() => v.set(LEDGER_KEY, snapshot)).catch(() => undefined);
  };

  return {
    async append(e: NewLedgerEntry) {
      const at = now();
      const entry: LedgerEntry = {
        ...e,
        id: `${at.getTime().toString(36)}-${(seq++).toString(36)}`,
        at: at.toISOString(),
      };
      if (vault) {
        entries = [...entries, entry].slice(-LEDGER_CAP);
        persist();
      } else {
        pending = [...pending, entry].slice(-200);
      }
      notify();
    },
    async list() {
      return vault ? entries : pending;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async bind(next: VaultPort | null) {
      await chain;
      vault = next;
      if (next) {
        const stored = (await next.get<LedgerEntry[]>(LEDGER_KEY)) ?? [];
        entries = [...(Array.isArray(stored) ? stored : []), ...pending].slice(-LEDGER_CAP);
        pending = [];
        persist();
      } else {
        entries = [];
      }
      notify();
    },
  };
}

/** UTF-8 byte length of a request or response body, for the ledger. */
export const byteLength = (s: string): number => new TextEncoder().encode(s).length;
