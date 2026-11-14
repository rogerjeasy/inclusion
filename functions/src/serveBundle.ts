import { onRequest } from 'firebase-functions/v2/https';

/** Hosting rewrite target for /bundles/**; serves bundle bytes with an immutable cache policy. */
export const serveBundle = onRequest(async (_req, res) => {
  res.status(501).send('not implemented');
});
