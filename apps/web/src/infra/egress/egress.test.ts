import { describe, expect, it, vi } from 'vitest';
import { createLedger } from '../ledger';
import { routingPayload } from '../counts';
import type { Sealed } from '../../domain';
import { createEgress, type EncryptedPayload } from '.';

describe('egress module (PRV-05)', () => {
  it('records the request in the ledger before it is sent', async () => {
    const ledger = createLedger();
    const egress = createEgress(ledger);
    const seen: number[] = [];
    await egress.send(
      {
        host: 'example.test',
        purpose: 'USAGE_COUNTS',
        bytesOut: 10,
        bytesIn: 0,
        dataClass: 'PUBLIC',
        carriesPatientData: false,
      },
      async () => {
        seen.push((await ledger.list()).length);
      },
    );
    expect(seen).toEqual([1]);
  });

  it('a failing request is still on the record', async () => {
    const ledger = createLedger();
    const egress = createEgress(ledger);
    await expect(
      egress.send(
        {
          host: 'example.test',
          purpose: 'IMPACT_COUNT',
          bytesOut: 1,
          bytesIn: 0,
          dataClass: 'PUBLIC',
          carriesPatientData: false,
        },
        async () => {
          throw new Error('offline');
        },
      ),
    ).rejects.toThrow('offline');
    expect((await ledger.list()).map((e) => e.purpose)).toEqual(['IMPACT_COUNT']);
  });
});

describe('encrypted payloads (Hearth, PRV-14)', () => {
  it('ledgers the real ciphertext size as ENCRYPTED, with the rung, before sending', async () => {
    const ledger = createLedger();
    const egress = createEgress(ledger);
    const ct = new Uint8Array(100) as Sealed<Uint8Array>;
    const sent = await egress.sendEncrypted(
      {
        kind: 'CIRCLE',
        host: 'firestore.googleapis.com',
        purpose: 'HEARTH_RELAY_REQUEST',
        ct,
        iv: new Uint8Array(12),
        carriesPatientData: true,
        rung: 'FAMILY_DEVICE',
      },
      async (p) => {
        expect((await ledger.list()).length).toBe(1);
        return p.ct.byteLength;
      },
    );
    expect(sent).toBe(100);
    expect(await ledger.list()).toMatchObject([
      {
        purpose: 'HEARTH_RELAY_REQUEST',
        bytesOut: 112,
        dataClass: 'ENCRYPTED',
        rung: 'FAMILY_DEVICE',
      },
    ]);
  });

  it('accepts only sealed bytes (compile-time)', () => {
    const payload: EncryptedPayload = {
      kind: 'CIRCLE',
      host: 'h',
      purpose: 'HEARTH_SYNC',
      // @ts-expect-error plain bytes are not Sealed: only the device's sealing makes them
      ct: new Uint8Array(1),
      iv: new Uint8Array(12),
      carriesPatientData: false,
    };
    expect(payload.kind).toBe('CIRCLE');
  });
});

describe('connectivity probe (PRV-04)', () => {
  it('asks nothing of the network when the browser says it is offline', async () => {
    const ledger = createLedger();
    const fetch = vi.fn();
    const egress = createEgress(ledger, { fetch, online: () => false });
    expect(await egress.probe()).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect(await ledger.list()).toEqual([]);
  });

  it('is a public, content-free HEAD request on the ledger', async () => {
    const ledger = createLedger();
    const fetch = vi.fn(async () => new Response(null, { status: 200 }));
    const egress = createEgress(ledger, { fetch, online: () => true, host: 'app.test' });
    expect(await egress.probe()).toBe(true);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/^\/bundles\/oncology-us\.json\?probe=/);
    expect(init).toMatchObject({ method: 'HEAD', cache: 'no-store', credentials: 'omit' });
    expect(await ledger.list()).toMatchObject([
      { purpose: 'CONNECTIVITY_PROBE', dataClass: 'PUBLIC', carriesPatientData: false },
    ]);
  });

  it('reports offline when the request fails', async () => {
    const egress = createEgress(createLedger(), {
      fetch: vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
      online: () => true,
    });
    expect(await egress.probe()).toBe(false);
  });
});

describe('routing payload (C5)', () => {
  it('names the platform and carries only the agreed fields', () => {
    const p = routingPayload({
      feature: 'judge',
      route: 'IN_CLOUD',
      availability: 'unavailable',
      latencyMs: 812.4,
      fallback: 'none',
    });
    expect(p).toEqual({
      platform: 'web',
      feature: 'judge',
      route: 'IN_CLOUD',
      availability: 'unavailable',
      latencyMs: 812,
      fallback: 'none',
    });
  });
});
