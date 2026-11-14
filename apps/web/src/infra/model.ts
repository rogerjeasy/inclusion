// Model ports (ADR-06). Two ports, deliberately: the note reader is pinned to
// ONLY_ON_DEVICE and can never be handed to a cloud-capable model instance.
import type { DeidentifiedSummary } from '../domain';

export type PhiPrompt = { readonly kind: 'phi'; readonly text: string };
export type JudgePrompt = {
  readonly kind: 'judge';
  readonly summary: DeidentifiedSummary;
  readonly questions: readonly string[];
};
export type ModelReply = { readonly raw: string };

export interface DeviceOnlyModel {
  readNotes(prompt: PhiPrompt): Promise<ModelReply>;
  polish(prompt: PhiPrompt): Promise<ModelReply>;
}

export interface JudgeModel {
  judge(prompt: JudgePrompt): Promise<ModelReply & { source: 'ON_DEVICE' | 'IN_CLOUD' }>;
}
