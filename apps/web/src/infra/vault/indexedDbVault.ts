// Vault (PRV-09, architecture §6.3): IndexedDB, each record sealed with AES-GCM (256-bit) under a
// non-extractable CryptoKey that itself lives in IndexedDB. The key can be used by this origin but
// never read out, so a copied database file is ciphertext only. One database per user or demo
// instance, so demo instances never share data (AGENTS.md §2.3).
// Panic Wipe deletes the key first, then the database: a partial wipe leaves nothing readable.
import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import type { VaultPort } from '../../application';

const KEY_ID = 'vault-key';
const RECORDS = 'records';
const KEYS = 'keys';

interface SealedRecord {
  readonly v: 1;
  readonly iv: Uint8Array;
  readonly ct: ArrayBuffer;
}

export const vaultName = (owner: string): string => `inclusion-vault-${owner}`;

export function createIndexedDbVault(owner: string, crypto: Crypto = globalThis.crypto): VaultPort {
  const name = vaultName(owner);
  let dbp: Promise<IDBPDatabase> | null = null;
  let keyp: Promise<CryptoKey> | null = null;

  const db = (): Promise<IDBPDatabase> =>
    (dbp ??= openDB(name, 1, {
      upgrade(d) {
        d.createObjectStore(RECORDS);
        d.createObjectStore(KEYS);
      },
      // Another instance (a wipe, or a profile being removed) wants to delete this database: close
      // this connection at once so the delete isn't blocked forever; the next call reopens.
      blocking(_current, _blocked, event) {
        (event.target as IDBDatabase).close();
        dbp = null;
        keyp = null;
      },
    }));

  const key = (): Promise<CryptoKey> =>
    (keyp ??= (async () => {
      const d = await db();
      const existing = (await d.get(KEYS, KEY_ID)) as CryptoKey | undefined;
      if (existing) return existing;
      const created = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
        'encrypt',
        'decrypt',
      ]);
      await d.put(KEYS, created, KEY_ID);
      return created;
    })());

  const enc = new TextEncoder();
  const dec = new TextDecoder();

  return {
    async get<T>(k: string): Promise<T | undefined> {
      const rec = (await (await db()).get(RECORDS, k)) as SealedRecord | undefined;
      if (!rec) return undefined;
      try {
        const iv = new Uint8Array(rec.iv);
        const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await key(), rec.ct);
        return JSON.parse(dec.decode(pt)) as T;
      } catch {
        // Wrong key (after a wipe) or tampering: treat as absent, never as data.
        return undefined;
      }
    },
    async set(k: string, value: unknown): Promise<void> {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        await key(),
        enc.encode(JSON.stringify(value)),
      );
      const rec: SealedRecord = { v: 1, iv, ct };
      await (await db()).put(RECORDS, rec, k);
    },
    async delete(k: string): Promise<void> {
      await (await db()).delete(RECORDS, k);
    },
    async wipe(): Promise<void> {
      try {
        const d = await db();
        await d.delete(KEYS, KEY_ID);
        await d.clear(RECORDS);
        d.close();
      } finally {
        dbp = null;
        keyp = null;
        await deleteDB(name);
      }
    },
  };
}

/** In-memory vault for tests and for browsers that block IndexedDB (private windows). */
export function createMemoryVault(): VaultPort {
  const m = new Map<string, string>();
  return {
    async get<T>(k: string) {
      const v = m.get(k);
      return v === undefined ? undefined : (JSON.parse(v) as T);
    },
    async set(k, v) {
      m.set(k, JSON.stringify(v));
    },
    async delete(k) {
      m.delete(k);
    },
    async wipe() {
      m.clear();
    },
  };
}
