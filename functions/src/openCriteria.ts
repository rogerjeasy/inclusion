// OpenCriteria read-only API (ECO-01), behind the Hosting rewrite /api/opencriteria/**. Public
// trial data only, open CORS, CDN-cacheable, rate-limited per client. Nothing about the caller is
// logged or stored: the rate limit keys on a salted hash held in memory.
import { createHash, randomBytes } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import { onRequest } from 'firebase-functions/v2/https';
import { adminApp } from './admin.js';
import { bundleBucketName } from './buildBundle.js';
import { CORS, datasetLoader, RateLimiter, route } from './open/api.js';
import { OPEN_LATEST_FILE } from './open/dataset.js';

/** Requests per minute per client. Bulk users should download the dataset file instead. */
const PER_MINUTE = 60;
const limiter = new RateLimiter(PER_MINUTE);
const salt = randomBytes(16);

const load = datasetLoader(async (name) => {
  const file = getStorage(adminApp()).bucket(bundleBucketName()).file(name);
  const [exists] = await file.exists();
  if (!exists) return undefined;
  const [bytes] = await file.download();
  return bytes.toString('utf8');
}, OPEN_LATEST_FILE);

function clientKey(forwardedFor: string | undefined, ip: string | undefined): string {
  const client = forwardedFor?.split(',')[0]?.trim() || ip || 'unknown';
  return createHash('sha256').update(salt).update(client).digest('hex').slice(0, 32);
}

export const openCriteria = onRequest(
  { memory: '512MiB', concurrency: 80, maxInstances: 5 },
  async (req, res) => {
    res.set(CORS);
    res.set('X-Content-Type-Options', 'nosniff');
    if (req.method === 'OPTIONS') {
      res.status(204).send('');
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).set('Allow', 'GET, HEAD, OPTIONS').send('');
      return;
    }
    const wait = limiter.take(clientKey(req.get('x-forwarded-for'), req.ip));
    if (wait > 0) {
      res.status(429).set('Retry-After', String(wait)).set('Cache-Control', 'no-store');
      res.json({ error: 'RATE_LIMITED' });
      return;
    }
    const r = route(req.path, await load());
    res.status(r.status).set(r.headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.json(r.body);
  },
);
