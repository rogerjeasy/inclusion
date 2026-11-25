// The public test explainer (RBC-06, data-class mode map: "public, interactive"). A model instance of
// its own, constructed in exactly one place with PREFER_IN_CLOUD: public medicine reads best on the
// strong cloud model, and the SDK falls back to the on-device model offline. Its prompt type
// (PublicPrompt: a PublicTestPrompt or Visit Loop's PublicDrugPrompt) can only be built from the
// public test table or the RxNorm drug table, so no patient value can reach it.
// When the cloud is not allowed (development builds, cost control) the same prompt runs ONLY_ON_DEVICE.
// Every call is on the privacy ledger with the inference source the SDK reports.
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
import {
  isDrugPrompt,
  type ExplainOptions,
  type Explanation,
  type LedgerPort,
  type PublicPrompt,
  type TestExplainerPort,
} from '../../application';
import { cleanExplanation } from '../../domain';
import { byteLength } from '../ledger';
import { deviceAvailability } from './aiLogic';

export const DEFAULT_EXPLAINER_MODEL = 'gemini-3.5-flash-lite';
export const EXPLAINER_TIMEOUT_MS = 12_000;
const CLOUD_HOST = 'firebasevertexai.googleapis.com';

export interface ExplainerOptions {
  /** Whether this build may call the cloud model at all (cost control, kill switch). */
  readonly cloudAllowed?: () => boolean;
  readonly cloudModel?: () => string;
  /** For tests: the model factory (defaults to Firebase AI Logic). */
  readonly modelFor?: (
    mode: 'PREFER_IN_CLOUD' | 'ONLY_ON_DEVICE',
  ) => Pick<GenerativeModel, 'generateContent'>;
  readonly online?: () => boolean;
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function createTestExplainer(
  app: FirebaseApp | null,
  ledger: LedgerPort,
  options: ExplainerOptions = {},
): TestExplainerPort {
  let ai: AI | undefined;
  const models = new Map<string, Pick<GenerativeModel, 'generateContent'>>();
  // The ONE place the explainer's models are constructed (unit test pins the modes).
  const modelFor =
    options.modelFor ??
    ((mode: 'PREFER_IN_CLOUD' | 'ONLY_ON_DEVICE') => {
      if (!app) throw new Error('no-app');
      ai ??= getAI(app, { backend: new GoogleAIBackend() });
      return getGenerativeModel(ai, {
        mode:
          mode === 'PREFER_IN_CLOUD' ? InferenceMode.PREFER_IN_CLOUD : InferenceMode.ONLY_ON_DEVICE,
        inCloudParams: {
          model: options.cloudModel?.() ?? DEFAULT_EXPLAINER_MODEL,
          generationConfig: { temperature: 0.2, maxOutputTokens: 400 },
        },
      });
    });
  const model = (mode: 'PREFER_IN_CLOUD' | 'ONLY_ON_DEVICE') => {
    let m = models.get(mode);
    if (!m) {
      m = modelFor(mode);
      models.set(mode, m);
    }
    return m;
  };
  const online =
    options.online ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  return {
    async explain(prompt: PublicPrompt, call: ExplainOptions = {}): Promise<Explanation | null> {
      const purpose = isDrugPrompt(prompt)
        ? 'MODEL_PUBLIC_DRUG_EXPLAINER'
        : 'MODEL_PUBLIC_EXPLAINER';
      const device = await deviceAvailability();
      const cloud = call.allowCloud !== false && (options.cloudAllowed?.() ?? false) && online();
      if (!cloud && device !== 'available') return null;
      const mode = cloud ? 'PREFER_IN_CLOUD' : 'ONLY_ON_DEVICE';
      try {
        const res = await withTimeout(
          model(mode).generateContent(prompt.text),
          EXPLAINER_TIMEOUT_MS,
        );
        const raw = res.response.text();
        const source =
          res.response.inferenceSource === SdkSource.IN_CLOUD ? 'IN_CLOUD' : 'ON_DEVICE';
        await ledger.append(
          source === 'IN_CLOUD'
            ? {
                host: CLOUD_HOST,
                purpose,
                bytesOut: byteLength(prompt.text),
                bytesIn: byteLength(raw),
                dataClass: 'PUBLIC',
                carriesPatientData: false,
              }
            : {
                host: 'this device',
                purpose,
                bytesOut: 0,
                bytesIn: 0,
                dataClass: 'NONE',
                carriesPatientData: false,
              },
        );
        const text = cleanExplanation(raw);
        return text ? { text, source } : null;
      } catch {
        if (cloud) {
          // The public question may have left before it failed: it is on the record, as public.
          await ledger.append({
            host: CLOUD_HOST,
            purpose,
            bytesOut: byteLength(prompt.text),
            bytesIn: 0,
            dataClass: 'PUBLIC',
            carriesPatientData: false,
          });
        }
        return null;
      }
    },
  };
}
