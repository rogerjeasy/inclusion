// Runs only against the Firestore emulator (FIRESTORE_EMULATOR_HOST), with an in-memory bucket:
//   pnpm --filter @inclusion/functions test:emulator
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildBundleOnce, type BundleBucket } from '../src/bundle/build.js';
import { verifyManifest } from '../src/bundle/sign.js';
import { localSigner } from './localSigner.js';

const enabled = process.env.FIRESTORE_EMULATOR_HOST !== undefined;
const site = (city: string, status = 'RECRUITING') => ({
  facility: `Synthetic ${city}`,
  city,
  country: 'United States',
  lat: 40,
  lon: -80,
  status,
});

// A valid criteria-program-1 (a synthetic conformance trial), re-identified per test trial.
const template = JSON.parse(
  readFileSync(
    new URL('../../packages/conformance/fixtures/NCT99000001.json', import.meta.url),
    'utf8',
  ),
) as Record<string, unknown>;
const program = (nctId: string, sites: unknown[]) => ({ ...template, nctId, sites });

class MemoryBucket implements BundleBucket {
  files = new Map<
    string,
    { data: Buffer; contentType: string; metadata?: Record<string, unknown> }
  >();
  file(name: string) {
    return {
      exists: async (): Promise<[boolean]> => [this.files.has(name)],
      download: async (): Promise<[Buffer]> => [this.files.get(name)?.data ?? Buffer.alloc(0)],
      save: async (
        data: Buffer | string,
        o: { contentType: string; metadata?: Record<string, unknown> },
      ) => {
        this.files.set(name, {
          data: Buffer.from(data),
          contentType: o.contentType,
          ...(o.metadata ? { metadata: o.metadata } : {}),
        });
      },
    };
  }
}

/** A Firestore bundle is a sequence of length-prefixed JSON elements. */
function elements(raw: Buffer): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const s = raw.toString('utf8');
  let i = 0;
  while (i < s.length) {
    const brace = s.indexOf('{', i);
    const len = Number(s.slice(i, brace));
    const bytes = Buffer.from(s.slice(brace), 'utf8').subarray(0, len).toString('utf8');
    out.push(JSON.parse(bytes));
    i = brace + bytes.length;
  }
  return out;
}

describe.runIf(enabled)('buildBundleOnce (emulator)', () => {
  let db: Firestore;

  beforeAll(async () => {
    db = getFirestore(initializeApp({ projectId: 'demo-inclusion' }, 'bundle-test'));
    const batch = db.batch();
    const trial = (id: string, sites: unknown[]) =>
      batch.set(db.doc(`trials/${id}`), {
        nctId: id,
        status: 'PUBLISHED',
        program: program(id, sites),
      });
    trial('NCT99100001', [site('Columbus')]);
    trial('NCT99100002', [site('Boston')]);
    trial('NCT99100003', [site('Austin')]);
    batch.set(db.doc('trials/NCT99100004'), {
      nctId: 'NCT99100004',
      status: 'WITHDRAWN',
      program: {},
    });
    // The same drug class for the same cancer in the same phase: one family (TRI-08).
    const adc = [
      { name: 'Trastuzumab deruxtecan', type: 'DRUG' },
      { name: 'Placebo', type: 'DRUG' },
    ];
    batch.set(db.doc('registry/NCT99100001'), {
      scopeStatus: 'IN_SCOPE',
      study: { sites: [site('Columbus')], lastUpdated: '2026-11-12', interventions: adc },
    });
    batch.set(db.doc('registry/NCT99100002'), {
      scopeStatus: 'IN_SCOPE',
      study: {
        sites: [site('Boston', 'COMPLETED'), site('Cambridge')],
        interventions: [{ name: 'Datopotamab deruxtecan', type: 'DRUG' }],
      },
    });
    batch.set(db.doc('registry/NCT99100003'), { scopeStatus: 'WITHDRAWN', study: { sites: [] } });
    // Published but not a valid program (as if written around the gates): never shipped.
    batch.set(db.doc('trials/NCT99100005'), {
      nctId: 'NCT99100005',
      status: 'PUBLISHED',
      program: { nctId: 'NCT99100005' },
    });
    batch.set(db.doc('registry/NCT99100005'), { scopeStatus: 'IN_SCOPE', study: { sites: [] } });
    batch.set(db.doc('bundles/oncology-us-v4'), { scope: 'oncology-us', version: 4 });
    await batch.commit();
  }, 30_000); // the first emulator write can take a while

  afterAll(async () => {
    await Promise.all(getApps().map((a) => deleteApp(a)));
  });

  it('refreshes sites, drops withdrawn trials and publishes the next version', async () => {
    const bucket = new MemoryBucket();
    const r = await buildBundleOnce(db, bucket, undefined, new Date('2026-11-16T08:00:00Z'));
    expect(r).toMatchObject({
      version: 5,
      trials: 2,
      sitesRefreshed: 1,
      datesRefreshed: 1,
      withdrawn: 1,
      invalid: 1,
      amended: 0,
      families: 1,
      familyMembers: 2,
      openCriteria: 'PUBLISHED',
    });
    // The bundle never waits on the showcase, but the showcase must not crash on a real build.
    expect(r.showcase).not.toBe('FAILED');
    expect((await db.doc('trials/NCT99100005').get()).get('status')).toBe('INVALID');

    expect((await db.doc('trials/NCT99100002').get()).get('program.sites')).toHaveLength(2);
    // TRI-07: the registry's "last updated" date reaches the program without a recompile.
    expect((await db.doc('trials/NCT99100001').get()).get('program.lastUpdated')).toBe(
      '2026-11-12',
    );
    const family = (await db.doc('trials/NCT99100001').get()).get('program.family');
    expect(family).toMatchObject({
      label: 'Antibody–drug conjugate, topoisomerase type (like T-DXd)',
      size: 2,
    });
    expect((await db.doc('trials/NCT99100002').get()).get('program.family')).toEqual(family);
    // What shipped is remembered for the next build's amendments.
    expect((await db.doc('publishedPrograms/NCT99100001').get()).get('shippedIn')).toBe(5);
    // ECO-01: the open dataset and its pointer, next to the bundle.
    const latest = JSON.parse(bucket.files.get('open/latest.json')?.data.toString() ?? '{}');
    expect(latest).toMatchObject({ version: 5, path: '/open/opencriteria-v5.json', count: 2 });
    expect(bucket.files.has('open/opencriteria-v5.json')).toBe(true);
    expect((await db.doc('trials/NCT99100003').get()).get('status')).toBe('WITHDRAWN');
    expect((await db.doc('bundles/oncology-us-v5').get()).data()).toMatchObject({
      status: 'PUBLISHED',
      trials: 2,
      sha256: r.sha256,
    });

    const file = bucket.files.get('oncology-us-v5.bundle');
    expect(file?.metadata).toMatchObject({ contentEncoding: 'gzip' });
    const raw = gunzipSync(file?.data ?? Buffer.alloc(0));
    expect(createHash('sha256').update(raw).digest('hex')).toBe(r.sha256);

    const els = elements(raw);
    expect(els[0]).toHaveProperty('metadata.id', 'oncology-us-v5');
    expect(
      els.some(
        (e) => (e.namedQuery as { name?: string } | undefined)?.name === 'oncology-us-trials',
      ),
    ).toBe(true);
    const docs = els.flatMap((e) =>
      e.document ? [String((e.document as { name: string }).name)] : [],
    );
    expect(docs.map((n) => n.split('/documents/')[1]).sort()).toEqual([
      'bundles/oncology-us-v5',
      'trials/NCT99100001',
      'trials/NCT99100002',
    ]);

    const manifest = JSON.parse(bucket.files.get('oncology-us.json')?.data.toString() ?? '{}');
    expect(manifest).toMatchObject({
      scope: 'oncology-us',
      version: 5,
      path: '/bundles/oncology-us-v5.bundle',
      sha256: r.sha256,
      bytes: raw.length,
      trials: 2,
      namedQuery: 'oncology-us-trials',
    });
  });

  it('signs the manifest the apps verify (TRI-11)', async () => {
    const bucket = new MemoryBucket();
    const key = localSigner('kms-p256-v1');
    const r = await buildBundleOnce(
      db,
      bucket,
      undefined,
      new Date('2026-11-17T08:00:00Z'),
      key.signer,
      [key.published],
    );
    expect(r.signature).toBe('VERIFIED');
    const manifest = JSON.parse(bucket.files.get('oncology-us.json')?.data.toString() ?? '{}');
    expect(manifest.keyId).toBe('kms-p256-v1');
    expect(verifyManifest(manifest, manifest.signature, key.spki)).toBe(true);
    expect((await db.doc(`bundles/oncology-us-v${r.version}`).get()).get('keyId')).toBe(
      'kms-p256-v1',
    );
  });

  it('never repoints the manifest when the signature does not match the key the apps trust', async () => {
    const bucket = new MemoryBucket();
    const kms = localSigner('kms-p256-v1');
    const appsTrust = localSigner('kms-p256-v1').published;
    await expect(
      buildBundleOnce(db, bucket, undefined, new Date(), kms.signer, [appsTrust]),
    ).rejects.toThrow('KMS_INTEGRITY');
    expect(bucket.files.has('oncology-us.json')).toBe(false);
  });

  it('ships a rule-by-rule amendment, then keeps it until the trial changes again (TRI-06)', async () => {
    const before = (await db.doc('trials/NCT99100001').get()).get('program') as {
      hard: { id: string; span: string; value?: unknown }[];
    };
    const [first, ...rest] = before.hard;
    if (first === undefined) throw new Error('fixture has no hard rule');
    const lastShipped = (await db.doc('publishedPrograms/NCT99100001').get()).get('shippedIn');
    await db.doc('trials/NCT99100001').update({
      'program.hard': [{ ...first, value: 99 }, ...rest],
    });
    await db.doc('registry/NCT99100001').update({
      'study.sites': [site('Columbus'), site('Dayton')],
      'study.lastUpdated': '2026-12-09',
    });

    const bucket = new MemoryBucket();
    const r = await buildBundleOnce(db, bucket, undefined, new Date('2026-12-10T08:00:00Z'));
    expect(r.amended).toBe(1);
    const diff = (await db.doc('trials/NCT99100001').get()).get('program.diff');
    expect(diff).toEqual({
      fromVersion: lastShipped,
      changed: [first.id],
      changes: [
        {
          criterionId: first.id,
          kind: 'CHANGED',
          rule: 'HARD',
          before: first.span,
          after: first.span,
        },
      ],
      sitesChanged: 1,
      changedOn: '2026-12-09',
    });
    // The bundle itself carries the diff.
    const raw = gunzipSync(
      bucket.files.get(`oncology-us-v${r.version}.bundle`)?.data ?? Buffer.alloc(0),
    );
    expect(raw.toString('utf8')).toContain('"sitesChanged"');

    const again = await buildBundleOnce(db, new MemoryBucket(), undefined, new Date());
    expect(again.amended).toBe(0);
    expect((await db.doc('trials/NCT99100001').get()).get('program.diff')).toEqual(diff);
    expect((await db.doc('trials/NCT99100002').get()).get('program.diff')).toBeUndefined();
  });
});
