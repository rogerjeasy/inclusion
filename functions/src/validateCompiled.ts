import { onDocumentWritten } from 'firebase-functions/v2/firestore';

/** Firestore trigger: run deterministic gates on `candidates`; route to `trials` or `reviewQueue`. */
export const validateCompiled = onDocumentWritten('candidates/{id}', async () => {
  // TODO: implement
});
