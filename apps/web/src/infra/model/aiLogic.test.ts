import { beforeEach, describe, expect, it, vi } from 'vitest';

const created: { mode: string }[] = [];
vi.mock('firebase/ai', () => ({
  InferenceMode: {
    ONLY_ON_DEVICE: 'only_on_device',
    PREFER_ON_DEVICE: 'prefer_on_device',
    ONLY_IN_CLOUD: 'only_in_cloud',
  },
  InferenceSource: { ON_DEVICE: 'on_device', IN_CLOUD: 'in_cloud' },
  GoogleAIBackend: class {},
  getAI: () => ({}),
  getGenerativeModel: (_ai: unknown, params: { mode: string }) => {
    created.push(params);
    return {
      generateContent: async () => ({
        response: {
          text: () => '[]',
          inferenceSource: params.mode === 'only_on_device' ? 'on_device' : 'in_cloud',
        },
      }),
      initializeDeviceModel: async () => undefined,
    };
  },
}));

const { createAiLogicModels } = await import('./aiLogic');
const { createLedger } = await import('../ledger');
const { summarize } = await import('../../domain');

const batch = { questions: [{ label: 'q1', qhash: 'h', question: 'Q?', facts: ['ecog'] }] };

describe('AI Logic models', () => {
  beforeEach(() => {
    created.length = 0;
    (globalThis as { LanguageModel?: unknown }).LanguageModel = undefined;
  });

  it('never calls a model in Device only mode when the device has none', async () => {
    const ledger = createLedger();
    const { judge } = createAiLogicModels({} as never, ledger);
    const r = await judge.judge(summarize({}, '2026-11-15'), batch, 'DEVICE_ONLY');
    expect(r.reply.kind).toBe('ERROR');
    expect(created).toHaveLength(0);
    expect(await ledger.list()).toHaveLength(0);
  });

  it('uses PREFER_ON_DEVICE only for the cloud backup, and records a de-identified upload', async () => {
    const ledger = createLedger();
    const { judge } = createAiLogicModels({} as never, ledger);
    const r = await judge.judge(summarize({}, '2026-11-15'), batch, 'CLOUD_BACKUP');
    expect(created[0]?.mode).toBe('prefer_on_device');
    expect(r.source).toBe('IN_CLOUD');
    const [e] = await ledger.list();
    expect(e?.dataClass).toBe('DEIDENTIFIED');
    expect(e?.carriesPatientData).toBe(true);
    // The ledger names the rung of the privacy ladder that answered.
    expect(e?.rung).toBe('CLOUD');
  });

  it('records an on-device judge call as rung one, this device', async () => {
    (globalThis as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
    };
    const ledger = createLedger();
    const { judge } = createAiLogicModels({} as never, ledger);
    const r = await judge.judge(summarize({}, '2026-11-15'), batch, 'DEVICE_ONLY');
    expect(r.source).toBe('ON_DEVICE');
    expect(await ledger.list()).toMatchObject([
      { purpose: 'MODEL_ON_DEVICE', rung: 'THIS_DEVICE', bytesOut: 0 },
    ]);
  });

  it('honours the Remote Config kill switch for the cloud backup', async () => {
    const { judge } = createAiLogicModels({} as never, createLedger(), {
      cloudBackupEnabled: () => false,
    });
    const r = await judge.judge(summarize({}, '2026-11-15'), batch, 'CLOUD_BACKUP');
    expect(r.reply.kind).toBe('ERROR');
    expect(created).toHaveLength(0);
  });

  it('retries in the cloud with ONLY_IN_CLOUD, and only with the cloud backup on', async () => {
    const ledger = createLedger();
    const { judge } = createAiLogicModels({} as never, ledger);
    const off = await judge.judge(summarize({}, '2026-11-15'), batch, 'DEVICE_ONLY', {
      cloud: true,
    });
    expect(off.reply.kind).toBe('ERROR');
    expect(created).toHaveLength(0);
    const r = await judge.judge(summarize({}, '2026-11-15'), batch, 'CLOUD_BACKUP', {
      cloud: true,
    });
    expect(created[0]?.mode).toBe('only_in_cloud');
    expect(r.source).toBe('IN_CLOUD');
    expect((await ledger.list())[0]?.purpose).toBe('MODEL_CLOUD_BACKUP');
  });

  it('a retry in the cloud obeys the kill switch too', async () => {
    const { judge } = createAiLogicModels({} as never, createLedger(), {
      cloudBackupEnabled: () => false,
    });
    const r = await judge.judge(summarize({}, '2026-11-15'), batch, 'CLOUD_BACKUP', {
      cloud: true,
    });
    expect(r.reply.kind).toBe('ERROR');
    expect(created).toHaveLength(0);
  });

  it('pins the device model to ONLY_ON_DEVICE', async () => {
    (globalThis as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
    };
    const { device } = createAiLogicModels({} as never, createLedger());
    await device.readText('x', { type: 'object' });
    expect(created.every((c) => c.mode === 'only_on_device')).toBe(true);
  });

  it('audits on the device only, never through the cloud, and not without a device model', async () => {
    const ledger = createLedger();
    const { judge } = createAiLogicModels({} as never, ledger);
    const q = batch.questions[0] as (typeof batch.questions)[number];
    const none = await judge.audit?.(summarize({}, '2026-11-15'), q);
    expect(none?.reply.kind).toBe('ERROR');
    expect(created).toHaveLength(0);
    (globalThis as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
    };
    const r = await judge.audit?.(summarize({}, '2026-11-15'), q);
    expect(r?.source).toBe('ON_DEVICE');
    expect(created.map((c) => c.mode)).toEqual(['only_on_device']);
    const entries = await ledger.list();
    expect(entries.every((e) => e.purpose === 'MODEL_ON_DEVICE' && !e.carriesPatientData)).toBe(
      true,
    );
  });
});
