// The registry text: the single string the compiler reads and gate G3 checks spans against
// (architecture §7.1). The console and validateCompiled both build it with registryText(), so a
// span the model copied from the prompt is always found by the gate.
import type { RegistryStudy } from './registry.ts';

/**
 * API v2 returns criteria as Markdown, with escapes such as `\>=` and `\<`. They are decoded before
 * the model sees the text, so the model copies `>=` and the span matches.
 */
export function unescapeMarkdown(s: string): string {
  // CommonMark: a backslash before any ASCII punctuation is an escape (seen: < > [ ] * - ^ & .).
  return s.replace(/\\([!-/:-@[-`{-~])/g, '$1');
}

/**
 * Gate G3 normalization: Unicode NFC and whitespace (every run of spaces, tabs, line breaks and
 * Unicode spaces becomes one space), nothing else. Case, punctuation and symbols must match.
 */
export function normalizeText(s: string): string {
  // JavaScript's \s already covers NBSP and the Unicode space separators; add zero-width space.
  return s
    .normalize('NFC')
    .replace(/[\s\u200b]+/g, ' ')
    .trim();
}

function line(label: string, value: string | number | undefined): string | undefined {
  return value === undefined || value === '' ? undefined : `${label}: ${value}`;
}

/** Section headings of the registry text, in order. */
export const SECTIONS = {
  eligibility: 'ELIGIBILITY CRITERIA',
  ageSex: 'AGE AND SEX',
  design: 'STUDY DESIGN',
  arms: 'ARMS AND INTERVENTIONS',
  summary: 'BRIEF SUMMARY',
  details: 'DETAILED DESCRIPTION',
} as const;

export function registryText(s: RegistryStudy): string {
  const e = s.eligibility;
  const parts: (string | undefined)[] = [
    SECTIONS.eligibility,
    unescapeMarkdown(e.criteria),
    '',
    SECTIONS.ageSex,
    line('Minimum age', e.minimumAge ?? 'none stated'),
    line('Maximum age', e.maximumAge ?? 'none stated'),
    line('Sex', e.sex),
    '',
    SECTIONS.design,
    line('Phase', s.phases.join(', ') || undefined),
    line('Allocation', s.design.allocation),
    line('Intervention model', s.design.interventionModel),
    line('Masking', s.design.masking),
    line('Primary purpose', s.design.primaryPurpose),
    line('Enrollment', s.design.enrollment),
  ];
  if (s.arms.length > 0 || s.interventions.length > 0) {
    parts.push('', SECTIONS.arms);
    for (const a of s.arms) {
      parts.push(`Arm: ${a.label}${a.type ? ` (${a.type})` : ''}`);
      if (a.description) parts.push(unescapeMarkdown(a.description));
    }
    for (const i of s.interventions) {
      parts.push(`Intervention: ${i.name}${i.type ? ` (${i.type})` : ''}`);
      if (i.description) parts.push(unescapeMarkdown(i.description));
    }
  }
  if (s.description.brief) parts.push('', SECTIONS.summary, unescapeMarkdown(s.description.brief));
  if (s.description.detailed) {
    parts.push('', SECTIONS.details, unescapeMarkdown(s.description.detailed));
  }
  return parts.filter((p): p is string => p !== undefined).join('\n');
}

/** Gate G3: the span is a non-empty, verbatim substring of the normalized registry text. */
export function isVerbatimSpan(span: string, normalizedRegistryText: string): boolean {
  const n = normalizeText(span);
  return n.length > 0 && normalizedRegistryText.includes(n);
}
