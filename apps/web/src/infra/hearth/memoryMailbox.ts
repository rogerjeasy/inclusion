// An in-memory circle mailbox: the demo's simulated family laptop (both "devices" live in this tab,
// nothing leaves it) and the tests. Same contract as the Firestore mailbox.
import type { CircleMailboxPort, LedgerPort, MailItem } from '../../application';
import type { CircleBox } from '../../domain';

const PURPOSE = {
  hearthDocs: 'HEARTH_SYNC',
  hearthKeys: 'HEARTH_SYNC',
  hearthPair: 'HEARTH_PAIRING',
  hearthInbox: 'HEARTH_RELAY_REQUEST',
} as const;

/** With a ledger, each write is recorded like a real one (to a host that is this browser). */
export function createMemoryMailbox(
  ledger?: LedgerPort,
  host = 'this browser (demo)',
): CircleMailboxPort {
  const store = new Map<string, Map<string, MailItem>>();
  const watchers = new Set<{
    path: string;
    rk: string | null;
    cb: (items: readonly MailItem[]) => void;
  }>();
  const path = (c: string, b: CircleBox) => `${c}/${b}`;
  const items = (p: string, rk: string | null) =>
    [...(store.get(p)?.values() ?? [])].filter((i) => rk === null || i.rk === rk);
  const notify = (p: string) => {
    for (const w of watchers) if (w.path === p) queueMicrotask(() => w.cb(items(p, w.rk)));
  };
  return {
    host,
    async put(circle, box, id, sealed, options) {
      await ledger?.append({
        host,
        purpose: options.purpose ?? PURPOSE[box],
        bytesOut: sealed.ct.byteLength + sealed.iv.byteLength,
        bytesIn: 0,
        dataClass: 'ENCRYPTED',
        carriesPatientData: box !== 'hearthPair' && options.purpose !== 'HEARTH_DIRECT',
        ...(options.rung !== undefined && { rung: options.rung }),
      });
      const p = path(circle, box);
      const m = store.get(p) ?? new Map<string, MailItem>();
      m.set(id, {
        id,
        box: sealed,
        v: options.v,
        ...(options.rk !== undefined && { rk: options.rk }),
        updatedAt: Date.now(),
      });
      store.set(p, m);
      notify(p);
    },
    async get(circle, box, id) {
      return store.get(path(circle, box))?.get(id) ?? null;
    },
    async remove(circle, box, id) {
      const p = path(circle, box);
      if (store.get(p)?.delete(id)) notify(p);
    },
    watch(circle, box, rk, cb) {
      const w = { path: path(circle, box), rk, cb };
      watchers.add(w);
      queueMicrotask(() => cb(items(w.path, rk)));
      return () => watchers.delete(w);
    },
  };
}
