import { beforeEach, describe, expect, it, vi } from 'vitest';

const created: { mode: string }[] = [];
let source = 'in_cloud';
let fail = false;
vi.mock('firebase/ai', () => ({
  InferenceMode: {
    ONLY_ON_DEVICE: 'only_on_device',
    PREFER_ON_DEVICE: 'prefer_on_device',
    PREFER_IN_CLOUD: 'prefer_in_cloud',
    ONLY_IN_CLOUD: 'only_in_cloud',
  },
  InferenceSource: { ON_DEVICE: 'on_device', IN_CLOUD: 'in_cloud' },
  GoogleAIBackend: class {},
  getAI: () => ({}),
  getGenerativeModel: (_ai: unknown, params: { mode: string }) => {
    created.push(params);
    return {
      generateContent: async (prompt: string) => {
        if (fail) throw new Error('503 unavailable');
        return {
          response: {
            text: () => `CEA is a protein that some cancers make. (${prompt.length})`,
            inferenceSource: source,
          },
        };
      },
    };
  },
}));

const { createTestExplainer } = await import('./explainer');
const { createLedger } = await import('../ledger');
const { publicTestPrompt } = await import('../../domain');
const { publicDrugPrompt } = await import('../../records/drugExplainer');

const prompt = () => {
  const p = publicTestPrompt('cea', 'en');
  if (!p) throw new Error('no prompt');
  return p;
};

describe('public test explainer', () => {
  beforeEach(() => {
    created.length = 0;
    source = 'in_cloud';
    fail = false;
    (globalThis as { LanguageModel?: unknown }).LanguageModel = undefined;
  });

  it('is its own PREFER_IN_CLOUD instance and records a public, patient-free request', async () => {
    const ledger = createLedger();
    const ex = createTestExplainer({} as never, ledger, {
      cloudAllowed: () => true,
      online: () => true,
    });
    const r = await ex.explain(prompt());
    expect(created[0]?.mode).toBe('prefer_in_cloud');
    expect(r?.source).toBe('IN_CLOUD');
    const [e] = await ledger.list();
    expect(e).toMatchObject({
      purpose: 'MODEL_PUBLIC_EXPLAINER',
      dataClass: 'PUBLIC',
      carriesPatientData: false,
    });
    expect(e?.bytesOut).toBeGreaterThan(0);
  });

  it('records the on-device fallback the SDK reports', async () => {
    source = 'on_device';
    const ledger = createLedger();
    const ex = createTestExplainer({} as never, ledger, {
      cloudAllowed: () => true,
      online: () => true,
    });
    expect((await ex.explain(prompt()))?.source).toBe('ON_DEVICE');
    expect((await ledger.list())[0]).toMatchObject({ host: 'this device', bytesOut: 0 });
  });

  it('asks no model when the cloud is not allowed and the device has none (glossary instead)', async () => {
    const ledger = createLedger();
    const ex = createTestExplainer({} as never, ledger, { cloudAllowed: () => false });
    expect(await ex.explain(prompt())).toBeNull();
    expect(created).toHaveLength(0);
    expect(await ledger.list()).toHaveLength(0);
  });

  it('never calls the cloud for a demo, even when the build allows it', async () => {
    const ledger = createLedger();
    const ex = createTestExplainer({} as never, ledger, {
      cloudAllowed: () => true,
      online: () => true,
    });
    expect(await ex.explain(prompt(), { allowCloud: false })).toBeNull();
    expect(created).toHaveLength(0);
    expect(await ledger.list()).toHaveLength(0);
  });

  it('fails closed to the glossary, and a cloud attempt stays on the ledger', async () => {
    fail = true;
    const ledger = createLedger();
    const ex = createTestExplainer({} as never, ledger, {
      cloudAllowed: () => true,
      online: () => true,
    });
    expect(await ex.explain(prompt())).toBeNull();
    expect((await ledger.list())[0]).toMatchObject({
      dataClass: 'PUBLIC',
      carriesPatientData: false,
    });
  });

  it('serves the Visit Loop drug explainer on the same instance, ledgered as its own public purpose', async () => {
    const ledger = createLedger();
    const ex = createTestExplainer({} as never, ledger, {
      cloudAllowed: () => true,
      online: () => true,
    });
    const drug = publicDrugPrompt('capecitabine', 'en');
    if (!drug) throw new Error('no prompt');
    expect((await ex.explain(drug))?.source).toBe('IN_CLOUD');
    expect(created[0]?.mode).toBe('prefer_in_cloud');
    expect((await ledger.list())[0]).toMatchObject({
      purpose: 'MODEL_PUBLIC_DRUG_EXPLAINER',
      dataClass: 'PUBLIC',
      carriesPatientData: false,
    });
  });
});
