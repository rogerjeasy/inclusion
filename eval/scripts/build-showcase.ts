// Showcase: the public site's real content, built from the published trial list by the same code
// the buildBundle Cloud Function runs after every bundle build (functions/src/bundle/showcase.ts).
// Normally automatic; run it by hand only to rebuild without a new bundle:
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> pnpm --filter @inclusion/eval exec tsx \
//     scripts/build-showcase.ts [--dry-run]
// --dry-run prints the file instead of uploading it. No model is called; only synthetic patients
// and public trial text are involved.
import type { CriteriaProgram } from '../../apps/web/src/domain';
import { publishShowcase, type ShowcaseBucket } from '../../functions/src/bundle/showcase.ts';

import { bundleBucket, db } from './lib/operator.ts';

const DRY_RUN = process.argv.includes('--dry-run');
const bucket = bundleBucket();

const manifest = JSON.parse(
  (await bucket.file('oncology-us.json').download())[0].toString('utf8'),
) as { version: number; trials: number; gzipBytes: number; builtAt: string };
const programs = (await db.collection('trials').where('status', '==', 'PUBLISHED').get()).docs
  .map((d) => d.data().program as CriteriaProgram)
  .filter((p) => p && Array.isArray(p.soft));
console.log(`bundle v${manifest.version}: ${programs.length} published trials`);

// A dry run reads the real bucket (manifest, demo pack) but prints instead of uploading.
const target: ShowcaseBucket = DRY_RUN
  ? {
      file: (name) => {
        const f = bucket.file(name);
        return {
          exists: () => f.exists(),
          download: () => f.download(),
          save: async (data) => console.log(JSON.stringify(JSON.parse(data), null, 2)),
        };
      },
    }
  : bucket;
const outcome = await publishShowcase(target, manifest, programs, new Date());
console.log(`showcase: ${outcome}${DRY_RUN ? ' (dry run, nothing uploaded)' : ''}`);
process.exit(outcome === 'PUBLISHED' ? 0 : 1);
