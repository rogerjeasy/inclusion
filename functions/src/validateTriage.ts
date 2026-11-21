// Daily Pulse triage gates: run on every triage-program-1 candidate the console writes. A program
// that passes becomes `triagePrograms/current` and ships in the next bundle. Deterministic; no AI.
import { logger } from 'firebase-functions';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { db } from './admin.js';
import { readTriageCandidate } from './triage/decide.js';
import { validateTriageOne } from './triage/firestore.js';

export const validateTriage = onDocumentWritten(
  { document: 'triageCandidates/{id}', memory: '256MiB', retry: false },
  async (event) => {
    const c = readTriageCandidate(event.params.id, event.data?.after.data());
    if (c === undefined) return;
    const d = await validateTriageOne(db(), c);
    logger.info('triage_gates', {
      revision: c.revision,
      decision: d.kind,
      ...(d.kind === 'REVIEW' ? { failures: d.failures.map((f) => `${f.gate}:${f.code}`) } : {}),
    });
  },
);
