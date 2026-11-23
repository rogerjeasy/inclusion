// The Symptom Story in the shared brief JSON (Daily Pulse on Android and iOS). The web is the source
// of truth: this test writes packages/conformance/pulse/story-brief-rosa.json from Rosa's demo
// check-ins, and the Kotlin and Swift brief builders must produce exactly the same JSON, so the web
// viewer of an encrypted share link reads a native brief's story. Regenerate with:
//   UPDATE_FIXTURES=1 pnpm --filter @inclusion/web exec vitest run src/application/pulse/storyFixture.test.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { symptomStory } from '../../domain';
import { buildBrief, parseBrief } from '../patient/brief';
import { SHIPPED_TRIAGE_PROGRAM } from './PulseProvider';
import { samplePulse } from './samples';

const FILE = join(
  import.meta.dirname,
  '../../../../../packages/conformance/pulse/story-brief-rosa.json',
);
const TODAY = '2026-11-21';

describe('shared Symptom Story fixture', () => {
  const rosa = samplePulse('rosa', TODAY, SHIPPED_TRIAGE_PROGRAM);
  const story = JSON.parse(JSON.stringify(symptomStory(rosa.checkins, TODAY))) as unknown;
  const fixture = { sample: 'rosa', today: TODAY, symptomStory: story };

  it('matches the file the native ports test against', () => {
    if (process.env.UPDATE_FIXTURES === '1' || !existsSync(FILE))
      writeFileSync(FILE, `${JSON.stringify(fixture, null, 2)}\n`);
    expect(JSON.parse(readFileSync(FILE, 'utf8'))).toEqual(fixture);
  });

  it('is read back by the share-link viewer from a native brief', () => {
    const brief = buildBrief({
      facts: {},
      results: { trials: [], ranking: [], excluded: [] } as unknown as Parameters<
        typeof buildBrief
      >[0]['results'],
      programs: [],
      impacts: [],
      calendar: [],
      doorChecks: [],
      createdAt: `${TODAY}T10:00:00.000Z`,
      bundleVersion: 1,
    });
    const native = { ...(JSON.parse(JSON.stringify(brief)) as object), symptomStory: story };
    expect(parseBrief(native)?.symptomStory).toEqual(story);
  });
});
