import { onSchedule } from 'firebase-functions/v2/scheduler';

/** Nightly: pull trial records from the registry into Firestore `registry` and enqueue `compileQueue`. */
export const ingestRegistry = onSchedule('every day 02:00', async () => {
  // TODO: implement
});
