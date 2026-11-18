// The Model Report Card shipped with this build (OPS-03, contract C6). The evaluation harness owns
// the file; the app only reads it.
import raw from '../../../../../eval/results/report-card.json';
import { parseReportCard, type ReportCard } from './reportCard';

export * from './reportCard';

/** The bundled report card, or null if the file is malformed. */
export const REPORT_CARD: ReportCard | null = parseReportCard(raw);
