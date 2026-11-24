// The outline of the privacy policy and the terms of use: which catalog keys each section shows, in
// order. The words live in catalogs/enLegal.ts (and its translations); the operator's details come
// from LEGAL_OPERATOR.
import type { MessageKey } from '../../../application';

export interface LegalSection {
  /** The section's anchor id, used by the table of contents. */
  readonly id: string;
  readonly title: MessageKey;
  readonly paragraphs?: readonly MessageKey[];
  readonly items?: readonly MessageKey[];
  /** Shows the operator's details after the text: every detail, or only the governing law. */
  readonly operator?: 'all' | 'law';
}

export const PRIVACY_SECTIONS: readonly LegalSection[] = [
  {
    id: 'summary',
    title: 'legal.privacy.summary.title',
    items: [
      'legal.privacy.summary.li1',
      'legal.privacy.summary.li2',
      'legal.privacy.summary.li3',
      'legal.privacy.summary.li4',
      'legal.privacy.summary.li5',
      'legal.privacy.summary.li6',
    ],
  },
  {
    id: 'on-device',
    title: 'legal.privacy.device.title',
    paragraphs: ['legal.privacy.device.p1'],
    items: [
      'legal.privacy.device.li1',
      'legal.privacy.device.li2',
      'legal.privacy.device.li3',
      'legal.privacy.device.li4',
    ],
  },
  {
    id: 'sent',
    title: 'legal.privacy.sent.title',
    paragraphs: ['legal.privacy.sent.p1'],
    items: [
      'legal.privacy.sent.li1',
      'legal.privacy.sent.li2',
      'legal.privacy.sent.li3',
      'legal.privacy.sent.li4',
      'legal.privacy.sent.li5',
      'legal.privacy.sent.li6',
      'legal.privacy.sent.li7',
      'legal.privacy.sent.li8',
    ],
  },
  {
    id: 'cloud-ai',
    title: 'legal.privacy.cloud.title',
    paragraphs: ['legal.privacy.cloud.p1', 'legal.privacy.cloud.p2', 'legal.privacy.cloud.p3'],
  },
  {
    id: 'brief',
    title: 'legal.privacy.brief.title',
    paragraphs: ['legal.privacy.brief.p1', 'legal.privacy.brief.p2', 'legal.privacy.brief.p3'],
  },
  {
    id: 'family-circle',
    title: 'legal.privacy.hearth.title',
    paragraphs: ['legal.privacy.hearth.p1', 'legal.privacy.hearth.p2', 'legal.privacy.hearth.p3'],
  },
  {
    id: 'notifications',
    title: 'legal.privacy.push.title',
    paragraphs: ['legal.privacy.push.p1', 'legal.privacy.push.p2'],
  },
  {
    id: 'pressure-map',
    title: 'legal.privacy.pressure.title',
    paragraphs: ['legal.privacy.pressure.p1', 'legal.privacy.pressure.p2'],
  },
  {
    id: 'usage-counts',
    title: 'legal.privacy.counts.title',
    paragraphs: ['legal.privacy.counts.p1', 'legal.privacy.counts.p2'],
  },
  {
    id: 'demo',
    title: 'legal.privacy.demo.title',
    paragraphs: ['legal.privacy.demo.p1', 'legal.privacy.demo.p2'],
  },
  {
    id: 'processors',
    title: 'legal.privacy.processors.title',
    paragraphs: ['legal.privacy.processors.p1', 'legal.privacy.processors.p2'],
  },
  { id: 'no-sale', title: 'legal.privacy.sale.title', paragraphs: ['legal.privacy.sale.p1'] },
  {
    id: 'retention',
    title: 'legal.privacy.keep.title',
    items: [
      'legal.privacy.keep.li1',
      'legal.privacy.keep.li2',
      'legal.privacy.keep.li3',
      'legal.privacy.keep.li4',
      'legal.privacy.keep.li5',
      'legal.privacy.keep.li6',
    ],
  },
  {
    id: 'delete',
    title: 'legal.privacy.erase.title',
    items: ['legal.privacy.erase.li1', 'legal.privacy.erase.li2', 'legal.privacy.erase.li3'],
  },
  {
    id: 'rights',
    title: 'legal.privacy.rights.title',
    paragraphs: ['legal.privacy.rights.p1', 'legal.privacy.rights.p2'],
  },
  {
    id: 'children',
    title: 'legal.privacy.children.title',
    paragraphs: ['legal.privacy.children.p1'],
  },
  { id: 'changes', title: 'legal.privacy.changes.title', paragraphs: ['legal.privacy.changes.p1'] },
  {
    id: 'contact',
    title: 'legal.privacy.contact.title',
    paragraphs: ['legal.privacy.contact.p1'],
    operator: 'all',
  },
];

export const TERMS_SECTIONS: readonly LegalSection[] = [
  { id: 'agreement', title: 'legal.terms.accept.title', paragraphs: ['legal.terms.accept.p1'] },
  {
    id: 'not-medical-advice',
    title: 'legal.terms.advice.title',
    paragraphs: ['legal.terms.advice.p1', 'legal.terms.advice.p2'],
  },
  {
    id: 'not-a-medical-device',
    title: 'legal.terms.device.title',
    paragraphs: ['legal.terms.device.p1'],
  },
  {
    id: 'results',
    title: 'legal.terms.results.title',
    paragraphs: ['legal.terms.results.p1', 'legal.terms.results.p2'],
  },
  { id: 'who', title: 'legal.terms.who.title', paragraphs: ['legal.terms.who.p1'] },
  {
    id: 'research',
    title: 'legal.terms.status.title',
    paragraphs: ['legal.terms.status.p1', 'legal.terms.status.p2'],
  },
  { id: 'your-device', title: 'legal.terms.care.title', paragraphs: ['legal.terms.care.p1'] },
  {
    id: 'fair-use',
    title: 'legal.terms.fair.title',
    items: [
      'legal.terms.fair.li1',
      'legal.terms.fair.li2',
      'legal.terms.fair.li3',
      'legal.terms.fair.li4',
    ],
  },
  { id: 'open-source', title: 'legal.terms.code.title', paragraphs: ['legal.terms.code.p1'] },
  {
    id: 'no-warranty',
    title: 'legal.terms.warranty.title',
    paragraphs: ['legal.terms.warranty.p1'],
  },
  {
    id: 'liability',
    title: 'legal.terms.liability.title',
    paragraphs: ['legal.terms.liability.p1'],
  },
  { id: 'changes', title: 'legal.terms.changes.title', paragraphs: ['legal.terms.changes.p1'] },
  {
    id: 'law',
    title: 'legal.terms.law.title',
    paragraphs: ['legal.terms.law.p1'],
    operator: 'law',
  },
  {
    id: 'contact',
    title: 'legal.terms.contact.title',
    paragraphs: ['legal.terms.contact.p1'],
    operator: 'all',
  },
];
