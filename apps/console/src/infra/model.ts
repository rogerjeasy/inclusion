// The compiler's model port: Firebase AI Logic, ONLY_IN_CLOUD, structured JSON output. The console
// only ever sends public registry text (architecture §5, ADR-01).
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type AI } from 'firebase/ai';
import type { FirebaseApp } from 'firebase/app';
import { COMPILER_RESPONSE_SCHEMA } from '@inclusion/trials';
import { ModelError, type ModelErrorCode, type ModelPort } from '../compile/worker';

export const COMPILE_TIMEOUT_MS = 180_000;

let ai: AI | undefined;

/** Maps an SDK error to a code without keeping its message (which can echo the prompt). */
export function modelErrorCode(e: unknown): ModelErrorCode {
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/\b429\b|RESOURCE_EXHAUSTED|quota/i.test(text)) return 'QUOTA';
  if (/timeout|deadline|\b504\b/i.test(text)) return 'TIMEOUT';
  if (/SAFETY|blocked|RECITATION/i.test(text)) return 'BLOCKED';
  return 'SDK';
}

/** Token counts of one call, as the API reports them (for cost metering in operator scripts). */
export interface CallUsage {
  readonly promptTokenCount?: number;
  readonly cachedContentTokenCount?: number;
  readonly candidatesTokenCount?: number;
  readonly thoughtsTokenCount?: number;
}

export function aiLogicCompiler(
  app: FirebaseApp,
  modelName: string,
  onUsage?: (usage: CallUsage | undefined) => void,
): ModelPort {
  ai ??= getAI(app, { backend: new GoogleAIBackend() });
  const model = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: modelName,
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: COMPILER_RESPONSE_SCHEMA as unknown as Record<string, unknown>,
      },
    },
  });
  return {
    async compile(prompt: string): Promise<string> {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const res = await Promise.race([
          model.generateContent(prompt),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new ModelError('TIMEOUT')), COMPILE_TIMEOUT_MS);
          }),
        ]);
        onUsage?.(res.response.usageMetadata as CallUsage | undefined);
        return res.response.text();
      } catch (e) {
        throw e instanceof ModelError ? e : new ModelError(modelErrorCode(e));
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
