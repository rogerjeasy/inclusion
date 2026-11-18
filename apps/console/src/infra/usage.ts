// Firestore reads for the usage page: the daily telemetry counters (staff only by rule) and the
// impact counters. Written only by the routingTelemetry and impactCount callables.
import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  query,
  where,
  type Firestore,
} from 'firebase/firestore';
import type { UsagePort } from '../ui/UsagePage';
import { summarizeImpact, summarizeTelemetry } from '../usage/summary';

/** `daily-YYYY-MM-DD` of the day `days` before now (UTC, as the server writes them). */
export function sinceDoc(now: Date, days: number): string {
  return `daily-${new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10)}`;
}

const DAYS = 30;

export function firestoreUsage(db: Firestore, now: () => Date = () => new Date()): UsagePort {
  const recent = async (name: string) =>
    (
      await getDocs(query(collection(db, name), where(documentId(), '>=', sinceDoc(now(), DAYS))))
    ).docs
      .filter((d) => d.id.startsWith('daily-'))
      .map((d) => d.data());
  return {
    async telemetry() {
      return summarizeTelemetry(await recent('telemetry'));
    },
    async impact() {
      const [totals, daily] = await Promise.all([
        getDoc(doc(db, 'impact', 'totals')),
        recent('impact'),
      ]);
      return summarizeImpact(totals.data(), daily);
    },
  };
}
