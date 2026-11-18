// The cloud backend: Firebase AI Logic (Gemini Developer API backend, App Check enforced), the same
// path as select-models.ts and build-demo-pack.ts, with each task's own response schema and the
// app's settings (judge: temperature 0 and the 8 s judge timeout; compiler: the console's config).
// Synthetic data only. The lens normally runs on the device only; a cloud lens run is a proxy for
// the model's reading quality on synthetic notes, never something the app does with real notes.
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';
import type { ModelAnswer, ModelBackend, ModelTask, ReplyError, TaskKind } from '../model';

export interface CloudModels {
  readonly judge: string;
  readonly lens: string;
  readonly compile: string;
}

export const DEFAULT_CLOUD_MODELS: CloudModels = {
  // eval/RESULTS.md model selection (2026-11-14): judge_cloud_model and compiler_model.
  judge: 'gemini-3.5-flash-lite',
  lens: 'gemini-3.5-flash-lite',
  compile: 'gemini-4-argon',
};

/** judge_timeout_ms (Remote Config default): a slower answer is a timeout in the app too. */
const TIMEOUT_MS: Readonly<Record<TaskKind, number>> = {
  judge: 8_000,
  lens: 60_000,
  compile: 180_000,
};

/** Maps an SDK error to a code without keeping its message (it can echo the prompt). */
export function cloudErrorCode(e: unknown): ReplyError {
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/timeout|deadline|\b504\b/i.test(text)) return 'TIMEOUT';
  if (/\b429\b|RESOURCE_EXHAUSTED|quota|spend/i.test(text)) return 'QUOTA';
  if (/busy|\b503\b|unavailable/i.test(text)) return 'BUSY';
  return 'SDK';
}

export interface Usage {
  add(u: unknown): void;
}

/** Builds the backend. Loads the Firebase client app only now, so other backends need no .env. */
export async function cloudBackend(models: CloudModels, usage?: Usage): Promise<ModelBackend> {
  const { clientApp } = await import('../../scripts/lib/client.ts');
  const ai = getAI(clientApp, { backend: new GoogleAIBackend() });
  const modelFor = (task: ModelTask) =>
    getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: models[task.kind],
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: task.schema as Record<string, unknown>,
          ...(task.kind === 'judge' && { temperature: 0 }),
        },
      },
    });
  return {
    id: 'cloud-judge',
    model: models.judge,
    async call(task: ModelTask): Promise<ModelAnswer> {
      const t0 = performance.now();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const res = await Promise.race([
          modelFor(task).generateContent(task.prompt),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS[task.kind]);
          }),
        ]);
        usage?.add(res.response.usageMetadata);
        return {
          reply: { kind: 'TEXT', text: res.response.text() },
          source: 'IN_CLOUD',
          ms: performance.now() - t0,
        };
      } catch (e) {
        return {
          reply: { kind: 'ERROR', error: cloudErrorCode(e) },
          source: null,
          ms: performance.now() - t0,
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
