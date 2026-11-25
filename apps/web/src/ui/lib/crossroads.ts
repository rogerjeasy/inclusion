// Crossroads in words, in the active language. Shared by the screen, the brief and its PDF.
import type {
  CrossroadsPathKind,
  KeepDoorsOpenBrief,
  KeepDoorsOpenPath,
  MessageKey,
  Language,
  TemplateSentence,
  Translate,
} from '../../application';
import { enumLabel } from './facts';
import type { PdfBlock } from './briefPdf';
import { formatDate, formatNumber, pluralOf } from './format';

/**
 * A travel time in the active language's units: "45 min", "2 hr", "9 hr 20 min" (Intl, short
 * unit names). Whole minutes in; a negative or non-finite value reads as zero.
 */
export function durationText(language: Language, minutes: number): string {
  const total = Number.isFinite(minutes) ? Math.max(0, Math.round(minutes)) : 0;
  const unit = (u: 'hour' | 'minute', v: number) =>
    new Intl.NumberFormat(language, { style: 'unit', unit: u, unitDisplay: 'short' }).format(v);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return unit('minute', m);
  return m === 0 ? unit('hour', h) : `${unit('hour', h)} ${unit('minute', m)}`;
}

/** The element ID of one table cell, so a summary sentence links to the very cell it cites. */
export const cellAnchor = (tableId: string, cellId: string): string =>
  `${tableId}-${cellId.replace('.', '-')}`;

/** "6 months" / "1 month". */
export function monthsText(t: Translate, language: Language, n: number): string {
  return t(pluralOf(language, n) === 'one' ? 'crossroads.monthsOne' : 'crossroads.monthsOther', {
    n: formatNumber(language, n),
  });
}

export const KIND_KEY = {
  THERAPY: 'crossroads.kindTHERAPY',
  TRIAL: 'crossroads.kindTRIAL',
  TRIAL_ON_DATE: 'crossroads.kindTRIAL_ON_DATE',
  WATCH: 'crossroads.kindWATCH',
} as const satisfies Record<CrossroadsPathKind, MessageKey>;

/** What a path is, in a few words: the drug or class, the trial, or waiting. */
export function pathName(
  t: Translate,
  p: {
    readonly kind: CrossroadsPathKind;
    readonly label: string | null;
    readonly therapyClass: string | null;
    readonly nctId: string | null;
  },
): string {
  if (p.kind === 'WATCH') return t('crossroads.kindWATCH');
  if (p.kind === 'THERAPY') {
    const cls = p.therapyClass ? enumLabel(t, p.therapyClass) : '';
    if (p.label && p.label !== p.therapyClass) return cls ? `${p.label} (${cls})` : p.label;
    return cls || t('crossroads.kindTHERAPY');
  }
  return `${t(KIND_KEY[p.kind])}: ${p.nctId ?? ''}`;
}

/** One template sentence, filled in. */
export function templateText(t: Translate, language: Language, s: TemplateSentence): string {
  const n = (x: number | string) => (typeof x === 'number' ? formatNumber(language, x) : x);
  const params: Record<string, string> = { letter: s.letter };
  for (const [k, v] of Object.entries(s.params)) params[k] = n(v);
  return t(s.key, params);
}

/** The headline line of a brief path. */
export function briefPathLine(
  t: Translate,
  language: Language,
  p: KeepDoorsOpenPath,
  months: number,
): string {
  const n = (x: number) => formatNumber(language, x);
  return t('crossroads.briefLine', {
    closed: n(p.closed.length),
    open: n(p.openNow),
    months: monthsText(t, language, months),
    after: n(p.stillOpen.length + p.opened.length),
    dates: n(p.opensOn.length),
  });
}

/** The Keep-doors-open section as PDF blocks, for the brief's PDF. */
export function crossroadsPdfBlocks(
  section: KeepDoorsOpenBrief,
  t: Translate,
  language: Language,
): PdfBlock[] {
  const n = (x: number) => formatNumber(language, x);
  const d = (iso: string) =>
    formatDate(language, iso, { day: 'numeric', month: 'long', year: 'numeric' });
  const out: PdfBlock[] = [
    { kind: 'heading', text: t('crossroads.briefTitle') },
    { kind: 'small', text: t('crossroads.briefIntro') },
  ];
  for (const p of section.paths) {
    out.push({
      kind: 'text',
      text: `${t('crossroads.pathLabel', { letter: p.letter })}: ${pathName(t, p)}`,
    });
    out.push({ kind: 'small', text: briefPathLine(t, language, p, section.stopAfterMonths) });
    if (p.km !== null)
      out.push({
        kind: 'small',
        text:
          p.monthlyMinutes === null
            ? t('crossroads.travelKmOnly', { km: n(p.km) })
            : t('crossroads.travelLine', {
                km: n(p.km),
                duration: durationText(language, p.monthlyMinutes),
              }),
      });
    if (p.closed.length > 0) {
      out.push({ kind: 'small', text: t('crossroads.briefClosed') });
      for (const c of p.closed)
        out.push({
          kind: 'bullet',
          text: `${c.nctId}${c.spans.length > 0 ? `: ${c.spans.join('; ')}` : ''}`,
        });
    }
    if (p.opensOn.length > 0) {
      out.push({ kind: 'small', text: t('crossroads.briefDates') });
      for (const o of p.opensOn) out.push({ kind: 'bullet', text: `${o.nctId}: ${d(o.date)}` });
    }
  }
  out.push({ kind: 'small', text: t('crossroads.notAdvice') }, { kind: 'gap' });
  return out;
}
