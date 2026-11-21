// The Oncologist Brief as a PDF (CARE-01), made on the device: nothing is uploaded to make it. The
// document is first laid out as plain blocks (a pure function, tested), then drawn with jsPDF,
// which is loaded only when someone asks for the PDF.
import type { Brief, Language, Translate } from '../../application';
import { briefSourceLabel, enumLabel, factLabel, formatFactValue, tDynamic } from './facts';
import { formatDate, formatNumber, pluralOf } from './format';
import { crossroadsPdfBlocks } from './crossroads';

export type PdfBlock =
  | { readonly kind: 'title' | 'heading' | 'text' | 'small' | 'bullet'; readonly text: string }
  | { readonly kind: 'gap' };

const long = { day: 'numeric', month: 'long', year: 'numeric' } as const;

/** A trial's rules in the brief: "5 of 6 rules met, 1 still open". */
export function criteriaLine(
  t: Translate,
  language: Language,
  c: { readonly met: number; readonly total: number; readonly open: number },
): string {
  const n = (x: number) => formatNumber(language, x);
  return t('briefPlus.criteria', {
    rules: t(
      pluralOf(language, c.total) === 'one'
        ? 'briefPlus.criteriaRulesOne'
        : 'briefPlus.criteriaRulesOther',
      { met: n(c.met), total: n(c.total) },
    ),
    open: t(
      pluralOf(language, c.open) === 'one'
        ? 'briefPlus.criteriaOpenOne'
        : 'briefPlus.criteriaOpenOther',
      { count: n(c.open) },
    ),
  });
}

/** Lays out every section of the brief, in the order a clinician reads it. */
export function briefPdfBlocks(
  brief: Brief,
  t: Translate,
  language: Language,
  options: { readonly synthetic?: boolean } = {},
): PdfBlock[] {
  const n = (x: number) => formatNumber(language, x);
  const d = (iso: string) => formatDate(language, iso, long);
  const out: PdfBlock[] = [
    { kind: 'title', text: t('brief.briefTitle') },
    { kind: 'small', text: t('brief.briefFor', { date: d(brief.createdAt) }) },
  ];
  if (options.synthetic) out.push({ kind: 'small', text: t('pdf.synthetic') });
  out.push({ kind: 'small', text: t('common.onlyTeam') }, { kind: 'gap' });

  out.push({ kind: 'heading', text: t('brief.briefFacts') });
  for (const f of brief.facts) {
    const source = briefSourceLabel(t, f.source);
    out.push({
      kind: 'bullet',
      text: `${factLabel(t, f.id)}: ${formatFactValue(t, language, f.id, f)} (${source})`,
    });
  }

  if (brief.questions.length > 0) {
    out.push({ kind: 'gap' }, { kind: 'heading', text: t('brief.questions') });
    brief.questions.forEach((q, i) => {
      const why = q.disputed
        ? t('briefPlus.questionDisputed')
        : q.settles > 0
          ? t(
              pluralOf(language, q.settles) === 'one'
                ? 'brief.questionSettlesOne'
                : 'brief.questionSettlesOther',
              { count: n(q.settles) },
            )
          : t(
              pluralOf(language, q.openIn ?? 0) === 'one'
                ? 'brief.questionOpenInOne'
                : 'brief.questionOpenInOther',
              { count: n(q.openIn ?? 0) },
            );
      out.push({
        kind: 'text',
        text: `${n(i + 1)}. ${t('brief.question', { fact: factLabel(t, q.fact) })} ${why}`,
      });
    });
  }

  if ((brief.disputes?.length ?? 0) > 0) {
    out.push({ kind: 'gap' }, { kind: 'heading', text: t('briefPlus.disputesTitle') });
    for (const dsp of brief.disputes ?? []) {
      const values = dsp.values
        .map(
          (v) =>
            `${formatFactValue(t, language, dsp.fact, { value: v.value })} (${briefSourceLabel(t, v.source)}${v.date ? `, ${d(v.date)}` : ''})`,
        )
        .join('; ');
      out.push({ kind: 'bullet', text: `${factLabel(t, dsp.fact)}: ${values}` });
    }
  }

  if (brief.trials.length > 0) {
    out.push({ kind: 'gap' }, { kind: 'heading', text: t('brief.briefTrials') });
    for (const tr of brief.trials) {
      const phase = tr.phase.map((p) => tDynamic(t, `phases.${p}`, p)).join('/');
      const km =
        tr.distanceKm !== null ? ` · ${t('common.km', { km: n(Math.round(tr.distanceKm)) })}` : '';
      out.push({
        kind: 'text',
        text: `${tr.nctId} · ${t(`groups.${tr.group}`)}${phase ? ` · ${phase}` : ''}${km}`,
      });
      out.push({ kind: 'small', text: tr.title });
      if (tr.criteria)
        out.push({
          kind: 'small',
          text: criteriaLine(t, language, tr.criteria),
        });
      const sites = tr.nearby ?? (tr.site ? [{ ...tr.site, km: null as number | null }] : []);
      if (sites.length > 0) {
        out.push({ kind: 'small', text: t('briefPlus.nearby') });
        for (const s of sites)
          out.push({
            kind: 'bullet',
            text: `${s.facility}, ${s.city}${s.state ? `, ${s.state}` : ''}${s.km !== null ? ` · ${t('common.km', { km: n(s.km) })}` : ''}${s.phone ? ` · ${s.phone}` : ''}`,
          });
      }
      if (tr.open.length > 0) {
        out.push({ kind: 'small', text: t('brief.briefOpen') });
        for (const o of tr.open) out.push({ kind: 'bullet', text: o });
      }
      out.push({ kind: 'gap' });
    }
  }

  if (brief.calendar.length > 0) {
    out.push({ kind: 'heading', text: t('brief.briefCalendar') });
    for (const c of brief.calendar)
      out.push({ kind: 'bullet', text: `${c.nctId}: ${t('calendar.entry', { date: d(c.date) })}` });
    out.push({ kind: 'gap' });
  }

  if (brief.doorChecks.length > 0) {
    out.push({ kind: 'heading', text: t('brief.briefDoor') });
    for (const dc of brief.doorChecks)
      out.push({
        kind: 'bullet',
        text: t('brief.briefDoorLine', {
          drug: dc.label === dc.therapyClass ? enumLabel(t, dc.label) : dc.label,
          closes: n(dc.closes.length),
          opens: n(dc.opens.length),
        }),
      });
    out.push({ kind: 'gap' });
  }

  if (brief.crossroads) out.push(...crossroadsPdfBlocks(brief.crossroads, t, language));

  out.push({ kind: 'small', text: t('brief.briefDisclaimer') });
  return out;
}

/**
 * The built-in PDF fonts cover Windows-1252 only. Characters outside it are replaced with a close
 * equivalent so nothing prints as garbage (the five app languages are covered).
 */
export function pdfText(s: string): string {
  return s
    .replace(/[→⇒]/g, '->')
    .replace(/[≤]/g, '<=')
    .replace(/[≥]/g, '>=')
    .replace(/[−‐‑]/g, '-')
    .replace(/[  ]/g, ' ')
    .replace(/[^\u0000-ÿŒœŠšŸŽžƒˆ˜–—‘’‚“”„†‡•…‰‹›€™]/g, '?');
}

/** Draws the blocks on A4 pages, with page numbers. */
export async function renderBriefPdf(blocks: readonly PdfBlock[], footer: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  doc.setProperties({ title: 'Inclusion: Oncologist Brief', creator: 'Inclusion' });
  const page = { w: doc.internal.pageSize.getWidth(), h: doc.internal.pageSize.getHeight() };
  const margin = 48;
  const width = page.w - margin * 2;
  let y = margin;
  const style: Record<string, { size: number; bold: boolean; lead: number; indent: number }> = {
    title: { size: 18, bold: true, lead: 24, indent: 0 },
    heading: { size: 12.5, bold: true, lead: 18, indent: 0 },
    text: { size: 10.5, bold: false, lead: 14, indent: 0 },
    small: { size: 9, bold: false, lead: 12, indent: 0 },
    bullet: { size: 9.5, bold: false, lead: 12.5, indent: 12 },
  };
  for (const b of blocks) {
    if (b.kind === 'gap') {
      y += 8;
      continue;
    }
    const s = style[b.kind] as (typeof style)[string];
    doc.setFont('helvetica', s.bold ? 'bold' : 'normal');
    doc.setFontSize(s.size);
    const lines = doc.splitTextToSize(
      pdfText(b.text),
      width - s.indent - (b.kind === 'bullet' ? 8 : 0),
    ) as string[];
    for (const [i, line] of lines.entries()) {
      if (y + s.lead > page.h - margin) {
        doc.addPage();
        y = margin;
      }
      if (b.kind === 'bullet' && i === 0) doc.text('•', margin + s.indent - 2, y + s.size);
      doc.text(line, margin + s.indent + (b.kind === 'bullet' ? 8 : 0), y + s.size);
      y += s.lead;
    }
    if (b.kind === 'heading' || b.kind === 'title') y += 2;
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(pdfText(`${footer} · ${i}/${pages}`), margin, page.h - 24);
  }
  return doc.output('blob');
}
