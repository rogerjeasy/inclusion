// Showcase: the public site's real content. Screens each synthetic demo patient against the
// published trial list with the app's own engine (rules, ranking, One Fact Away, calendar), keeps
// the patient whose result shows the most, and publishes it as public data next to the bundle:
//   /bundles/oncology-us.showcase.json
// No model is called. When the demo pack for this bundle is published, its prepared answers are
// used, exactly as a demo would use them. Run it after each bundle build (and after the demo pack):
//   GOOGLE_APPLICATION_CREDENTIALS=<key.json> pnpm --filter @inclusion/eval exec tsx \
//     scripts/build-showcase.ts [--dry-run]
// Only synthetic patients and public trial text are involved; nothing about a real person.
import { isDeepStrictEqual } from 'node:util';
import type { CriteriaProgram } from '../../apps/web/src/domain';
import {
  factsSignature,
  packVerdicts,
  parseDemoPack,
} from '../../apps/web/src/application/patient/demoPack.ts';
import {
  buildShowcase,
  pickShowcase,
  type ShowcaseManifest,
} from '../../apps/web/src/application/showcase/build.ts';
import { parseShowcase } from '../../apps/web/src/application/showcase/parse.ts';
import { confirmAll, engineFacts, forge } from '../../apps/web/src/records/facts.ts';
import { mapFhir, parseFhirText } from '../../apps/web/src/records/fhir.ts';
import { createZipIndex } from '../../apps/web/src/records/geo/zip.ts';
import { ZIP_CENTROIDS } from '../../apps/web/src/records/geo/zipCentroids.data.ts';
import { SAMPLE_PATIENTS } from '../../apps/web/src/records/samples.ts';

import { bundleBucket, db } from './lib/operator.ts';

const DRY_RUN = process.argv.includes('--dry-run');
/** The production web app (it serves the published manifest the showcase must match). */
const ORIGIN = process.env.ORIGIN ?? 'https://inclusion-2fd28-app.web.app';
const FILE = 'oncology-us.showcase.json';

const manifest = (await (
  await fetch(`${ORIGIN}/bundles/oncology-us.json`)
).json()) as ShowcaseManifest;
const programs = (await db.collection('trials').where('status', '==', 'PUBLISHED').get()).docs
  .map((d) => d.data().program as CriteriaProgram)
  .filter((p) => p && Array.isArray(p.soft));
console.log(`bundle v${manifest.version}: ${programs.length} published trials`);

const packRes = await fetch(`${ORIGIN}/bundles/oncology-us-v${manifest.version}.demo.json`);
const pack = packRes.ok ? parseDemoPack(await packRes.json()) : null;
console.log(
  pack ? `demo pack: built ${pack.builtAt}` : 'demo pack: none for this bundle (rules only)',
);

// ---- each synthetic patient, exactly as a demo loads it and taps "Confirm all" ----
const zip = createZipIndex(ZIP_CENTROIDS);
const now = new Date();
const today = now.toISOString().slice(0, 10);
const built = SAMPLE_PATIENTS.map((s) => {
  const imp = mapFhir(parseFhirText(JSON.stringify(s.bundle)), today);
  const at = now.toISOString();
  const store = confirmAll(forge({}, [...imp.candidates, ...s.intake], at), at);
  const facts = engineFacts(store);
  const quotes: Record<string, string> = {};
  for (const [id, f] of Object.entries(store))
    if (f.status === 'CONFIRMED' && f.source.quote) quotes[id] = f.source.quote;
  const point = zip.lookup(s.zip);
  const verdicts = packVerdicts(pack, s.id, facts, manifest.version, now) ?? {};
  const showcase = buildShowcase(
    manifest,
    {
      id: s.id,
      name: s.name,
      quotes,
      input: {
        facts,
        trials: programs,
        profile: point ? { lat: point.lat, lon: point.lon, radiusKm: s.radiusKm } : null,
        verdicts,
        now: today,
      },
    },
    now,
  );
  console.log(
    `${s.id}: ${Object.keys(verdicts).length} prepared answers · ${JSON.stringify(showcase.patient.groups)} · ${showcase.trials.length} trials shown · signature ${factsSignature(facts).length} chars`,
  );
  return showcase;
});

const showcase = pickShowcase(built);
// The app reads the file through the same parser; publish only what it would accept unchanged.
if (
  !showcase ||
  !isDeepStrictEqual(parseShowcase(JSON.parse(JSON.stringify(showcase))), showcase)
) {
  console.log('not published: the showcase does not round-trip through parseShowcase');
  process.exit(1);
}
if (showcase.trials.length === 0 || showcase.screening === null) {
  console.log('not published: no trials to show');
  process.exit(1);
}
console.log(
  `showcase: ${showcase.patient.name} · ${showcase.trials.map((t) => `${t.id} ${t.status}`).join(', ')}`,
);
console.log(
  `screening: ${showcase.screening.nctId} (${showcase.screening.criteria.length} criteria)`,
);
if (DRY_RUN) {
  console.log(JSON.stringify(showcase, null, 2));
} else {
  await bundleBucket()
    .file(FILE)
    .save(JSON.stringify(showcase), {
      contentType: 'application/json',
      metadata: { cacheControl: 'public, max-age=3600' },
      resumable: false,
    });
  console.log(`published ${ORIGIN}/bundles/${FILE}`);
}
process.exit(0);
