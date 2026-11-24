// How many soft questions the rules settler answers without a model, for each synthetic demo
// patient (facts built exactly as build-demo-pack.ts builds them). Reads a survey of soft questions:
// a JSON array of { h: qhash, q: question, facts: string[], n: trials using it }.
//   pnpm --filter @inclusion/eval exec tsx scripts/settle-coverage.ts <softqs.json> [samples]
// Offline: no Firebase, no model, only synthetic patients and public trial text.
import { readFileSync } from 'node:fs';
import { settleSoftQuestion } from '../../apps/web/src/domain';
import { confirmAll, engineFacts, forge } from '../../apps/web/src/records/facts.ts';
import { mapFhir, parseFhirText } from '../../apps/web/src/records/fhir.ts';
import { SAMPLE_PATIENTS } from '../../apps/web/src/records/samples.ts';

interface SurveyItem {
  readonly h: string;
  readonly q: string;
  readonly facts: readonly string[];
  readonly n: number;
}

const path = process.argv[2];
if (!path) throw new Error('usage: settle-coverage.ts <softqs.json> [samples per patient]');
const showN = Number(process.argv[3] ?? 10);
const survey = JSON.parse(readFileSync(path, 'utf8')) as SurveyItem[];
const total = survey.length;
const weighted = survey.reduce((n, x) => n + x.n, 0);
const pct = (a: number, b: number) => `${((100 * a) / b).toFixed(1)}%`;

const now = new Date();
const today = now.toISOString().slice(0, 10);
console.log(`${total} distinct soft questions (${weighted} trial uses), as of ${today}`);
for (const s of SAMPLE_PATIENTS) {
  const imp = mapFhir(parseFhirText(JSON.stringify(s.bundle)), today);
  const at = now.toISOString();
  const facts = engineFacts(confirmAll(forge({}, [...imp.candidates, ...s.intake], at), at));
  const settled = survey
    .map((x) => ({ ...x, v: settleSoftQuestion(x.q, x.facts, facts, today) }))
    .filter((x) => x.v !== null);
  const uses = settled.reduce((n, x) => n + x.n, 0);
  const applies = settled.filter((x) => x.v === 'APPLIES').length;
  console.log(
    `\n${s.id}: ${settled.length} settled (${pct(settled.length, total)}), ${uses} uses (${pct(uses, weighted)}); ` +
      `${applies} APPLIES, ${settled.length - applies} DOES_NOT_APPLY`,
  );
  const shown = [...settled].sort((a, b) => b.n - a.n || a.q.localeCompare(b.q)).slice(0, showN);
  for (const x of shown) console.log(`  ${x.v} ×${x.n} ${x.q}`);
}
