// The part of a program a reviewer may edit, as JSON text, and back. Pure.
import type { CriteriaProgram1 } from '@inclusion/trials';

export const EDITABLE_FIELDS = ['scope', 'plainSummary', 'hard', 'soft', 'burden'] as const;

export function editableJson(p: CriteriaProgram1): string {
  const out: Record<string, unknown> = {};
  for (const k of EDITABLE_FIELDS) out[k] = p[k];
  return JSON.stringify(out, null, 2);
}

export type ParsedEdits =
  { readonly ok: true; readonly edits: Record<string, unknown> } | { readonly ok: false };

/** Accepts only a JSON object with editable keys; the server checks everything else. */
export function parseEdits(text: string): ParsedEdits {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return { ok: false };
  }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return { ok: false };
  const keys = Object.keys(v);
  if (keys.length === 0 || keys.some((k) => !(EDITABLE_FIELDS as readonly string[]).includes(k)))
    return { ok: false };
  return { ok: true, edits: v as Record<string, unknown> };
}

/** "G3 · SPAN_NOT_VERBATIM · h3" */
export const findingLabel = (f: { gate: string; code: string; detail?: string }) =>
  [f.gate, f.code, f.detail].filter(Boolean).join(' · ');
