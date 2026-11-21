// Results Before the Call (RBC-02): reads coded lab values and narrative reports (radiology,
// pathology) out of a patient's FHIR resources, on the device. Labs are matched by LOINC code only
// (the public table in domain/results/tests.ts, the same codes the fact mapper uses), so a value is
// never guessed from a name. Narrative reports keep their text on the device for the reading step.
import type {
  Attachment,
  CodeableConcept,
  DiagnosticReport,
  DocumentReference,
  FhirResource,
  Observation,
} from 'fhir/r4';
import {
  PUBLIC_TESTS,
  testForLoinc,
  type LabValue,
  type NarrativeReport,
  type ReportKind,
} from '../../domain';

const LOINC = /loinc/i;

const date10 = (s: string | undefined): string | undefined =>
  s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : undefined;

const codesOf = (cc: CodeableConcept | undefined): string[] =>
  (cc?.coding ?? [])
    .filter((c) => c.system && LOINC.test(c.system) && c.code)
    .map((c) => c.code as string);

const textOf = (cc: CodeableConcept | undefined): string =>
  cc?.text ?? cc?.coding?.find((c) => c.display)?.display ?? '';

const refOf = (r: FhirResource): string | undefined =>
  r.id ? `${r.resourceType}/${r.id}` : undefined;

export function labOf(o: Observation): LabValue | null {
  if (o.status === 'entered-in-error' || o.status === 'cancelled') return null;
  const test = testForLoinc(codesOf(o.code));
  const q = o.valueQuantity;
  const date = date10(o.effectiveDateTime) ?? date10(o.effectivePeriod?.start) ?? date10(o.issued);
  if (!test || q?.value === undefined || !Number.isFinite(q.value) || !date) return null;
  const range = o.referenceRange?.[0];
  const ref = refOf(o);
  return {
    code: test.id,
    value: q.value,
    unit: q.unit ?? q.code ?? '',
    date,
    ...(range?.low?.value !== undefined && { low: range.low.value }),
    ...(range?.high?.value !== undefined && { high: range.high.value }),
    ...(ref !== undefined && { ref }),
  };
}

function decode(data: string): string | undefined {
  try {
    const bin = atob(data);
    return new TextDecoder('utf-8').decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return undefined;
  }
}

const IMAGING_TITLE = /\b(ct|mri|pet|x-ray|imaging|radiology|scan|mammogra\w*|ultrasound)\b/i;
const PATHOLOGY_TITLE = /patholog|biopsy|surgical specimen|cytology/i;

/** The report kind and its public test id, from its LOINC code first, then its title. */
export function reportKindOf(
  title: string,
  codes: readonly string[],
): { kind: ReportKind; code: string } | null {
  for (const t of PUBLIC_TESTS) {
    if (t.category !== 'IMAGING' && t.category !== 'PATHOLOGY') continue;
    if (t.loinc.some((c) => codes.includes(c)))
      return { kind: t.category === 'IMAGING' ? 'IMAGING' : 'PATHOLOGY', code: t.id };
  }
  if (PATHOLOGY_TITLE.test(title)) return { kind: 'PATHOLOGY', code: 'pathology' };
  if (IMAGING_TITLE.test(title)) {
    const code = /\bmri\b/i.test(title) ? 'mri' : /\bpet\b/i.test(title) ? 'pet' : 'ct';
    return { kind: 'IMAGING', code };
  }
  return null;
}

function attachmentText(list: readonly Attachment[]): string {
  const parts: string[] = [];
  for (const a of list) {
    if (!a.data) continue;
    if (a.contentType && !/^text\//i.test(a.contentType)) continue;
    const raw = decode(a.data);
    if (raw) parts.push(/html/i.test(a.contentType ?? '') ? raw.replace(/<[^>]+>/g, ' ') : raw);
  }
  return parts.join('\n').trim();
}

export function reportOf(r: DiagnosticReport | DocumentReference): NarrativeReport | null {
  if (
    r.status === 'entered-in-error' ||
    (r.resourceType === 'DiagnosticReport' && r.status === 'cancelled')
  )
    return null;
  const isDoc = r.resourceType === 'DocumentReference';
  const cc = isDoc ? r.type : r.code;
  const title = (textOf(cc) || (isDoc ? (r.description ?? '') : '')).trim();
  const kind = reportKindOf(title, codesOf(cc));
  const date = isDoc
    ? (date10(r.date) ?? date10(r.context?.period?.start))
    : (date10(r.effectiveDateTime) ?? date10(r.issued));
  if (!kind || !date) return null;
  const body = isDoc
    ? attachmentText(r.content.map((c) => c.attachment))
    : [attachmentText(r.presentedForm ?? []), r.conclusion ?? ''].filter(Boolean).join('\n');
  if (body.trim() === '') return null;
  const ref = refOf(r);
  return { ...kind, title, date, text: body, ...(ref !== undefined && { ref }) };
}

/** Every coded lab value and narrative report in the resources, in their order. */
export function resultsOf(resources: readonly FhirResource[]): {
  labs: LabValue[];
  reports: NarrativeReport[];
} {
  const labs: LabValue[] = [];
  const reports: NarrativeReport[] = [];
  for (const r of resources) {
    if (r.resourceType === 'Observation') {
      const l = labOf(r);
      if (l) labs.push(l);
    } else if (r.resourceType === 'DiagnosticReport' || r.resourceType === 'DocumentReference') {
      const n = reportOf(r);
      if (n) reports.push(n);
    }
  }
  return { labs, reports };
}
