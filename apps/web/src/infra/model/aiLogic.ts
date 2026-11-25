// Model adapters over Firebase AI Logic hybrid inference (architecture §10, ADR-06).
// Two instances, deliberately:
//   - the device model is constructed with ONLY_ON_DEVICE in exactly one place (deviceModel below)
//     and reads private text and report photos; it can never fall back to the cloud;
//   - the judge gets ONLY_ON_DEVICE or, with the patient's explicit opt-in, PREFER_ON_DEVICE, and
//     its prompt can only be built from the de-identified summary (buildJudgePrompt).
// Every call is written to the privacy ledger with the inference source the SDK reports.
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  InferenceSource as SdkSource,
  type AI,
  type GenerativeModel,
} from 'firebase/ai';
import type { FirebaseApp } from 'firebase/app';
import type {
  DeviceModelPort,
  JudgePromptVersion,
  InferenceSource,
  JudgePort,
  JudgeResult,
  LedgerPort,
  ModelAvailability,
  PrivacyMode,
} from '../../application';
import {
  AUDIT_RESPONSE_SCHEMA,
  buildAuditPrompt,
  buildJudgePrompt,
  JUDGE_RESPONSE_SCHEMA,
  type JudgeBatch,
  type JudgeReply,
} from '../../domain';
import { byteLength } from '../ledger';

export const DEFAULT_JUDGE_CLOUD_MODEL = 'gemini-3.5-flash-lite';
/** Remote Config judge_timeout_ms default (architecture §15) for the cloud path. */
export const JUDGE_CLOUD_TIMEOUT_MS = 8_000;
/** On-device calls can be slow on the first prompt (session warm-up). */
export const DEVICE_TIMEOUT_MS = 60_000;
const CLOUD_HOST = 'firebasevertexai.googleapis.com';

/** The judge's structured output (defined with the prompt in the domain). */
export { JUDGE_RESPONSE_SCHEMA };

/**
 * Judge prompt variants (Remote Config `judge_prompt_version`, staged by a percent condition).
 * Every variant is built only from the de-identified summary and public questions.
 */
export const JUDGE_PROMPTS: Readonly<Record<JudgePromptVersion, typeof buildJudgePrompt>> = {
  'judge-1': buildJudgePrompt,
};

// ---------- Chrome's on-device model (PLT-03) ----------

interface ChromeLanguageModel {
  availability(options?: object): Promise<string>;
}

function chromeModel(): ChromeLanguageModel | undefined {
  const lm = (globalThis as { LanguageModel?: ChromeLanguageModel }).LanguageModel;
  return lm && typeof lm.availability === 'function' ? lm : undefined;
}

const EXPECTED_TEXT = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

export async function deviceAvailability(): Promise<ModelAvailability> {
  const lm = chromeModel();
  if (!lm) return 'unsupported';
  try {
    const a = await lm.availability(EXPECTED_TEXT);
    return a === 'available' || a === 'downloadable' || a === 'downloading' ? a : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

// ---------- helpers ----------

type ErrorCode = Extract<JudgeReply, { kind: 'ERROR' }>['error'];

/** Maps an SDK error to a code without keeping its message (which can echo the prompt). */
export function errorCode(e: unknown): ErrorCode {
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (e instanceof TimeoutError || /timeout|deadline|\b504\b/i.test(text)) return 'TIMEOUT';
  if (/\b429\b|RESOURCE_EXHAUSTED|quota/i.test(text)) return 'QUOTA';
  if (/busy|\b503\b|unavailable/i.test(text)) return 'BUSY';
  return 'SDK';
}

class TimeoutError extends Error {
  constructor() {
    super('timeout');
    this.name = 'TimeoutError';
  }
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError()), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const sourceOf = (s: string | undefined): InferenceSource =>
  s === SdkSource.IN_CLOUD ? 'IN_CLOUD' : 'ON_DEVICE';

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// ---------- factories ----------

export interface AiLogicModels {
  readonly judge: JudgePort;
  readonly device: DeviceModelPort;
}

export function createAiLogicModels(
  app: FirebaseApp,
  ledger: LedgerPort,
  options: {
    judgeCloudModel?: () => string;
    judgeTimeoutMs?: () => number;
    judgePromptVersion?: () => JudgePromptVersion;
    cloudBackupEnabled?: () => boolean;
  } = {},
): AiLogicModels {
  let ai: AI | undefined;
  const getAi = () => (ai ??= getAI(app, { backend: new GoogleAIBackend() }));
  const cloudModel = () => options.judgeCloudModel?.() ?? DEFAULT_JUDGE_CLOUD_MODEL;

  /** `judged`: a trial-question call, so the entry names its rung of the privacy ladder. */
  const onDevice = (judged = false): Promise<void> =>
    ledger.append({
      host: 'this device',
      purpose: 'MODEL_ON_DEVICE',
      bytesOut: 0,
      bytesIn: 0,
      dataClass: 'NONE',
      carriesPatientData: false,
      ...(judged && { rung: 'THIS_DEVICE' as const }),
    });

  // The ONE place a device-only model is constructed (unit test pins the mode).
  const deviceModels = new Map<string, GenerativeModel>();
  const deviceModel = (schema: object, withImage: boolean): GenerativeModel => {
    const k = `${withImage ? 'img' : 'txt'}:${JSON.stringify(schema)}`;
    let m = deviceModels.get(k);
    if (!m) {
      m = getGenerativeModel(getAi(), {
        mode: InferenceMode.ONLY_ON_DEVICE,
        onDeviceParams: {
          createOptions: {
            expectedInputs: withImage
              ? [{ type: 'text', languages: ['en'] }, { type: 'image' }]
              : [{ type: 'text', languages: ['en'] }],
            expectedOutputs: [{ type: 'text', languages: ['en'] }],
          },
          promptOptions: { responseConstraint: schema },
        },
      });
      deviceModels.set(k, m);
    }
    return m;
  };

  const judges = new Map<string, GenerativeModel>();
  /** `cloudOnly` is the hybrid retry (ONLY_IN_CLOUD); it exists only for CLOUD_BACKUP. */
  const judgeModel = (mode: PrivacyMode, cloudOnly = false): GenerativeModel => {
    const key = `${mode}:${cloudOnly ? 'cloud' : 'hybrid'}:${cloudModel()}`;
    let m = judges.get(key);
    if (!m) {
      m = getGenerativeModel(getAi(), {
        mode:
          mode !== 'CLOUD_BACKUP'
            ? InferenceMode.ONLY_ON_DEVICE
            : cloudOnly
              ? InferenceMode.ONLY_IN_CLOUD
              : InferenceMode.PREFER_ON_DEVICE,
        onDeviceParams: { promptOptions: { responseConstraint: JUDGE_RESPONSE_SCHEMA } },
        inCloudParams: {
          model: cloudModel(),
          generationConfig: {
            responseMimeType: 'application/json',
            responseJsonSchema: JUDGE_RESPONSE_SCHEMA as unknown as Record<string, unknown>,
            temperature: 0,
          },
        },
      });
      judges.set(key, m);
    }
    return m;
  };

  const judge: JudgePort = {
    async judge(summary, batch: JudgeBatch, requested, opts): Promise<JudgeResult> {
      // Turning the backup off takes effect immediately, and a Remote Config kill switch wins.
      const mode: PrivacyMode =
        requested === 'CLOUD_BACKUP' && (options.cloudBackupEnabled?.() ?? true)
          ? 'CLOUD_BACKUP'
          : 'DEVICE_ONLY';
      const device = await deviceAvailability();
      if (mode === 'DEVICE_ONLY' && device !== 'available') {
        return { reply: { kind: 'ERROR', error: 'SDK' }, source: null };
      }
      // A retry in the cloud is only ever a CLOUD_BACKUP call (the dial and kill switch above).
      const cloudOnly = opts?.cloud === true && mode === 'CLOUD_BACKUP';
      if (opts?.cloud === true && !cloudOnly) {
        return { reply: { kind: 'ERROR', error: 'SDK' }, source: null };
      }
      const variant = options.judgePromptVersion?.() ?? 'judge-1';
      const prompt = (JUDGE_PROMPTS[variant] ?? buildJudgePrompt)(summary, batch);
      const expectCloud = cloudOnly || device !== 'available';
      try {
        const res = await withTimeout(
          judgeModel(mode, cloudOnly).generateContent(prompt),
          expectCloud ? (options.judgeTimeoutMs?.() ?? JUDGE_CLOUD_TIMEOUT_MS) : DEVICE_TIMEOUT_MS,
        );
        const source = sourceOf(res.response.inferenceSource);
        const text = res.response.text();
        if (source === 'IN_CLOUD') {
          await ledger.append({
            host: CLOUD_HOST,
            purpose: 'MODEL_CLOUD_BACKUP',
            bytesOut: byteLength(prompt),
            bytesIn: byteLength(text),
            dataClass: 'DEIDENTIFIED',
            carriesPatientData: true,
            rung: 'CLOUD',
          });
        } else {
          await onDevice(true);
        }
        return { reply: { kind: 'TEXT', text }, source };
      } catch (e) {
        if (expectCloud) {
          // The request may have left before it failed: record it, honestly, as de-identified.
          await ledger.append({
            host: CLOUD_HOST,
            purpose: 'MODEL_CLOUD_BACKUP',
            bytesOut: byteLength(prompt),
            bytesIn: 0,
            dataClass: 'DEIDENTIFIED',
            carriesPatientData: true,
            rung: 'CLOUD',
          });
        }
        return { reply: { kind: 'ERROR', error: errorCode(e) }, source: null };
      }
    },
    // The audit is a second reading by THIS device's model only: the ONLY_ON_DEVICE instance,
    // whatever the dial says, so it can never reach the cloud. Its prompt, like the judge's, is
    // built only from the de-identified summary and a public question.
    async audit(summary, question): Promise<JudgeResult> {
      if ((await deviceAvailability()) !== 'available')
        return { reply: { kind: 'ERROR', error: 'SDK' }, source: null };
      try {
        const res = await withTimeout(
          deviceModel(AUDIT_RESPONSE_SCHEMA, false).generateContent(
            buildAuditPrompt(summary, question),
          ),
          DEVICE_TIMEOUT_MS,
        );
        if (sourceOf(res.response.inferenceSource) !== 'ON_DEVICE')
          return { reply: { kind: 'ERROR', error: 'SDK' }, source: null };
        await onDevice(true);
        return { reply: { kind: 'TEXT', text: res.response.text() }, source: 'ON_DEVICE' };
      } catch (e) {
        return { reply: { kind: 'ERROR', error: errorCode(e) }, source: null };
      }
    },
  };

  const device: DeviceModelPort = {
    availability: deviceAvailability,
    async download(onProgress) {
      if (!chromeModel()) return 'unsupported';
      await ledger.append({
        host: 'Chrome (model download)',
        purpose: 'MODEL_DOWNLOAD',
        bytesOut: 0,
        bytesIn: 0,
        dataClass: 'PUBLIC',
        carriesPatientData: false,
      });
      try {
        await deviceModel({ type: 'object' }, false).initializeDeviceModel(onProgress);
      } catch {
        // Availability below tells the person what happened.
      }
      return deviceAvailability();
    },
    async readText(prompt, schema) {
      if ((await deviceAvailability()) !== 'available') throw new Error('device-model-unavailable');
      const res = await withTimeout(
        deviceModel(schema, false).generateContent(prompt),
        DEVICE_TIMEOUT_MS,
      );
      if (sourceOf(res.response.inferenceSource) !== 'ON_DEVICE') throw new Error('not-on-device');
      await onDevice();
      return res.response.text();
    },
    async readImage(prompt, image, schema) {
      if ((await deviceAvailability()) !== 'available') throw new Error('device-model-unavailable');
      const data = await blobToBase64(image);
      const res = await withTimeout(
        deviceModel(schema, true).generateContent([
          prompt,
          { type: 'inlineData', inlineData: { mimeType: image.type || 'image/jpeg', data } },
        ]),
        DEVICE_TIMEOUT_MS,
      );
      if (sourceOf(res.response.inferenceSource) !== 'ON_DEVICE') throw new Error('not-on-device');
      await onDevice();
      return res.response.text();
    },
  };

  return { judge, device };
}
