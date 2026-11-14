// Content hashes. Web Crypto works the same in Node 22 (Functions) and the browser (console).
import type { RegistryStudy } from './registry.ts';

type Json = null | boolean | number | string | readonly Json[] | { readonly [k: string]: Json };

/** JSON with object keys sorted at every level, so equal content always hashes equally. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
}

export async function sha256Hex(s: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * `sourceHash`: what the compiler reads (eligibility, design, arms and interventions, description,
 * phases). A change to sites, status or dates does not change it, so it never triggers a
 * recompilation; those reach patients with the next bundle (architecture §7.1, G13).
 */
export async function sourceHash(s: RegistryStudy): Promise<string> {
  const compiled: { readonly [k: string]: Json } = {
    eligibility: s.eligibility as unknown as Json,
    design: s.design as unknown as Json,
    phases: s.phases,
    arms: s.arms as unknown as Json,
    interventions: s.interventions as unknown as Json,
    description: s.description as unknown as Json,
  };
  return `sha256:${await sha256Hex(canonicalJson(compiled))}`;
}

/** Hash of the whole record: when it is unchanged, ingestion skips the write. */
export async function recordHash(s: RegistryStudy): Promise<string> {
  return `sha256:${await sha256Hex(canonicalJson(s))}`;
}

/** The normalized form of a soft question: identical questions in different trials share a qhash. */
export function normalizeQuestion(q: string): string {
  return q
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s\u200b]+/g, ' ')
    .trim()
    .replace(/[.?!]+$/, '');
}

/** `qhash` (architecture §10.4): the judge answers each distinct question once per screening. */
export async function questionHash(q: string): Promise<string> {
  return `sha256:${await sha256Hex(normalizeQuestion(q))}`;
}
