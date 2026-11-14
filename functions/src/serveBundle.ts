// Hosting rewrite target for /bundles/** (architecture §7.1, PRV-06): streams the manifest or a
// versioned bundle from the private bucket. Every client gets the same bytes; nothing is logged
// about who asked.
import { getStorage } from 'firebase-admin/storage';
import { onRequest } from 'firebase-functions/v2/https';
import { db } from './admin.js';
import { bundleBucketName } from './buildBundle.js';
import { resolveServePath } from './bundle/paths.js';

export const serveBundle = onRequest({ memory: '256MiB', concurrency: 80 }, async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).set('Allow', 'GET, HEAD').send('');
    return;
  }
  const target = resolveServePath(req.path);
  if (target === undefined) {
    res.status(404).set('Cache-Control', 'public, max-age=60').send('');
    return;
  }
  db(); // initializes the Admin SDK
  const file = getStorage().bucket(bundleBucketName()).file(target.object);
  const [exists] = await file.exists();
  if (!exists) {
    res.status(404).set('Cache-Control', 'public, max-age=60').send('');
    return;
  }
  res.set('Content-Type', target.contentType);
  res.set('Cache-Control', target.cacheControl);
  res.set('X-Content-Type-Options', 'nosniff');
  if (target.gzip) res.set('Content-Encoding', 'gzip');
  if (req.method === 'HEAD') {
    res.status(200).end();
    return;
  }
  file
    .createReadStream({ decompress: false })
    .on('error', () => {
      if (!res.headersSent) res.status(502).send('');
      else res.end();
    })
    .pipe(res);
});
