// The showcase for the published trial list, from the three synthetic demo patients loaded exactly
// as a demo loads them (FHIR mapper, intake answers, "Confirm all"). Shared by the buildBundle
// Cloud Function and the operator scripts; the web app itself never imports this file (it carries
// the ZIP table and the sample records), so it is not exported from the application index.
import type { CriteriaProgram } from '../../domain';
import { confirmAll, engineFacts, forge } from '../../records/facts';
import { mapFhir, parseFhirText } from '../../records/fhir';
import { createZipIndex } from '../../records/geo/zip';
import { ZIP_CENTROIDS } from '../../records/geo/zipCentroids.data';
import { SAMPLE_PATIENTS } from '../../records/samples';
import { packVerdicts, type DemoPack } from '../patient/demoPack';
import { buildShowcase, pickShowcase, type ShowcaseManifest } from './build';
import { parseShowcase } from './parse';
import type { Showcase } from './types';

export interface SampleSummary {
  readonly id: string;
  /** Answers the demo pack prepared for this patient (0 without a pack). */
  readonly prepared: number;
  readonly groups: Showcase['patient']['groups'];
}

export interface ShowcaseRun {
  /** Null when there is nothing worth showing (no trials, or no preview trial). */
  readonly showcase: Showcase | null;
  readonly samples: readonly SampleSummary[];
}

/**
 * Screens every synthetic patient against `programs` (with the demo pack's answers when it is for
 * this bundle) and keeps the one whose result shows the most. The result is passed through the
 * app's own parser, so what is published is exactly what the app accepts.
 */
export function showcaseFromSamples(
  manifest: ShowcaseManifest,
  programs: readonly CriteriaProgram[],
  pack: DemoPack | null,
  now: Date,
): ShowcaseRun {
  const zip = createZipIndex(ZIP_CENTROIDS);
  const at = now.toISOString();
  const today = at.slice(0, 10);
  const samples: SampleSummary[] = [];
  const built = SAMPLE_PATIENTS.map((s) => {
    const imported = mapFhir(parseFhirText(JSON.stringify(s.bundle)), today);
    const store = confirmAll(forge({}, [...imported.candidates, ...s.intake], at), at);
    const facts = engineFacts(store);
    const quotes: Record<string, string> = {};
    for (const [id, f] of Object.entries(store))
      if (f.status === 'CONFIRMED' && f.source.quote) quotes[id] = f.source.quote;
    const point = zip.lookup(s.zip);
    const verdicts = packVerdicts(pack, s.id, facts, manifest.version, now, today) ?? {};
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
    samples.push({
      id: s.id,
      prepared: Object.keys(verdicts).length,
      groups: showcase.patient.groups,
    });
    return showcase;
  });
  const best = pickShowcase(built);
  const parsed = best && parseShowcase(JSON.parse(JSON.stringify(best)));
  const showcase = parsed && parsed.trials.length > 0 && parsed.screening !== null ? parsed : null;
  return { showcase, samples };
}
