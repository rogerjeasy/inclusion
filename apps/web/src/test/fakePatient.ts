// PatientServices for UI tests: an in-memory vault and ledger, a judge that answers from a script,
// no on-device model, and a relay that keeps briefs in memory.
import { vi } from 'vitest';
import type { JudgeResult, PatientServices } from '../application';
import { createLedger } from '../infra/ledger';
import { createMemoryVault } from '../infra/vault';
import { createZipIndex } from '../records/geo';

// Columbus OH (43210), Boston (02115) and San Francisco (94143), encoded like the real table.
const enc = (zip: string, lat: number, lon: number) =>
  `${zip}${Math.round(lat * 100 + 9000)
    .toString(36)
    .padStart(3, '0')}${Math.round(lon * 100 + 18000)
    .toString(36)
    .padStart(3, '0')}`;
const ZIPS = [
  enc('02115', 42.34, -71.1),
  enc('43210', 40.0, -83.02),
  enc('94143', 37.76, -122.46),
].join('');

export function fakePatient(overrides: Partial<PatientServices> = {}) {
  const vaults = new Map<string, ReturnType<typeof createMemoryVault>>();
  const shared = new Map<string, { brief: unknown; answers: unknown[] }>();
  const judge = vi.fn(async (): Promise<JudgeResult> => ({
    reply: { kind: 'ERROR', error: 'SDK' },
    source: null,
  }));
  const port: PatientServices = {
    openVault: (owner) => {
      let v = vaults.get(owner);
      if (!v) {
        v = createMemoryVault();
        vaults.set(owner, v);
      }
      return v;
    },
    ledger: createLedger(),
    demoPack: vi.fn(async () => null),
    judge: { judge },
    device: {
      availability: vi.fn(async () => 'unsupported' as const),
      download: vi.fn(async () => 'unsupported' as const),
      readText: vi.fn(async () => {
        throw new Error('no model');
      }),
      readImage: vi.fn(async () => {
        throw new Error('no model');
      }),
    },
    relay: {
      share: vi.fn(async (brief: unknown) => {
        const id = `b${shared.size + 1}`;
        shared.set(id, { brief, answers: [] });
        return { id, key: 'k'.repeat(43), expiresAt: '2026-11-22T00:00:00.000Z' };
      }),
      answers: vi.fn(async ({ id }: { id: string }) => shared.get(id)?.answers ?? []),
      open: vi.fn(async (id: string) => {
        const b = shared.get(id);
        return b
          ? { brief: b.brief, expiresAt: '2026-11-22T00:00:00.000Z' }
          : { error: 'NOT_FOUND' as const };
      }),
      reply: vi.fn(async (id: string, _key: string, reply: unknown) => {
        shared.get(id)?.answers.push(reply);
      }),
    },
    portal: {
      connect: vi.fn(async () => undefined),
      isReturning: () => false,
      complete: vi.fn(async () => '[]'),
    },
    reports: { send: vi.fn(async () => undefined) },
    pressure: {
      send: vi.fn(async () => 'SENT' as const),
      totals: vi.fn(async () => ({})),
    },
    counts: {
      routing: vi.fn(async () => 'SENT' as const),
      impact: vi.fn(async () => 'SENT' as const),
    },
    textLocator: { read: vi.fn(async () => null) },
    lock: {
      support: vi.fn(async () => 'available' as const),
      enroll: vi.fn(async () => ({
        credentialId: 'cred-1',
        publicKey: 'pk',
        alg: -7 as const,
        createdAt: '2026-11-15T10:00:00.000Z',
      })),
      verify: vi.fn(async () => true),
    },
    notifier: {
      permission: vi.fn(() => 'default' as const),
      request: vi.fn(async () => 'granted' as const),
      show: vi.fn(() => true),
    },
    connectivity: {
      online: () => true,
      probe: vi.fn(async () => true),
      subscribe: () => () => undefined,
    },
    random: () => 0,
    zip: async () => createZipIndex(ZIPS),
    now: () => new Date('2026-11-15T10:00:00Z'),
    ...overrides,
  };
  return { port, judge, vaults, shared };
}
