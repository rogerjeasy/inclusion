// Synthetic Daily Pulse history for the demo patients (no real person's data). Days are relative
// to the demo's own "today", so the trends always end now. Rosa's story is the feature's moment:
// five tiring days, mouth sores that make eating hard, and last night's fever of 38.4 °C (RED).
import {
  lastDays,
  mergeItems,
  triage,
  type CheckIn,
  type IsoDate,
  type PulseItem,
  type Ratings,
  type TriageProgram,
} from '../../domain';
import type { SampleId } from '../../records/samples';
import { EMPTY_PULSE, type ClinicContact, type PulseState } from './state';

interface SeedDay {
  /** Days before today (1 = yesterday). */
  readonly ago: number;
  readonly ratings: Ratings;
  readonly temperatureC?: number;
  readonly note?: string;
  readonly items?: readonly PulseItem[];
}

/** Rosa's words on the night of the fever (also offered as a demo entry for today). */
export const ROSA_DEMO_TEXT = "mouth sores, can't eat much, felt hot last night 38.4";

const ROSA: readonly SeedDay[] = [
  { ago: 6, ratings: { fatigue: { severity: 1, interference: 1 } }, temperatureC: 36.8 },
  { ago: 5, ratings: { fatigue: { severity: 2, interference: 3 } }, temperatureC: 37.0 },
  {
    ago: 4,
    ratings: { fatigue: { severity: 2, interference: 3 }, nausea: { frequency: 1, severity: 1 } },
  },
  {
    ago: 3,
    ratings: {
      fatigue: { severity: 3, interference: 3 },
      decreased_appetite: { severity: 1, interference: 1 },
    },
    temperatureC: 37.3,
  },
  {
    ago: 2,
    ratings: {
      fatigue: { severity: 3, interference: 3 },
      decreased_appetite: { severity: 2, interference: 1 },
      mouth_sores: { severity: 1 },
    },
  },
  {
    ago: 1,
    ratings: { fatigue: { severity: 3, interference: 3 } },
    temperatureC: 38.4,
    note: ROSA_DEMO_TEXT,
    items: [
      { symptom: 'mouth_sores', attribute: 'severity', value: 2, quote: 'mouth sores' },
      { symptom: 'mouth_sores', attribute: 'interference', value: 2, quote: "can't eat much" },
      {
        symptom: 'decreased_appetite',
        attribute: 'interference',
        value: 2,
        quote: "can't eat much",
      },
    ],
  },
];

const DANIEL: readonly SeedDay[] = [
  { ago: 4, ratings: { numbness_tingling: { severity: 1, interference: 1 } } },
  { ago: 3, ratings: { numbness_tingling: { severity: 1, interference: 1 } }, temperatureC: 36.9 },
  {
    ago: 2,
    ratings: {
      numbness_tingling: { severity: 2, interference: 1 },
      fatigue: { severity: 1, interference: 1 },
    },
  },
  { ago: 1, ratings: { numbness_tingling: { severity: 2, interference: 1 } }, temperatureC: 37.1 },
];

const MEI: readonly SeedDay[] = [
  { ago: 3, ratings: { fatigue: { severity: 1 } } },
  { ago: 2, ratings: { diarrhea: { frequency: 1 }, fatigue: { severity: 1 } } },
  {
    ago: 1,
    ratings: { diarrhea: { frequency: 2 }, fatigue: { severity: 1 } },
    temperatureC: 37.4,
  },
];

const SEEDS: Readonly<Record<SampleId, readonly SeedDay[]>> = {
  rosa: ROSA,
  daniel: DANIEL,
  mei: MEI,
};

/** A clearly synthetic clinic (555-01xx numbers are reserved for fiction). */
export const DEMO_CLINIC: ClinicContact = {
  name: 'Synthetic Cancer Center (demo)',
  afterHours: '(555) 010-0142',
  daytime: '(555) 010-0100',
};

/** The demo history for one synthetic patient, triaged by the same engine as a real day. */
export function samplePulse(id: SampleId, today: IsoDate, program: TriageProgram): PulseState {
  const days = lastDays(today, 8);
  const checkins: CheckIn[] = [];
  for (const d of SEEDS[id]) {
    const date = days[days.length - 1 - d.ago];
    if (!date) continue;
    const base: CheckIn = {
      date,
      at: `${date}T19:05:00.000Z`,
      ratings: mergeItems(d.ratings, d.items ?? []),
      ...(d.temperatureC !== undefined && { temperatureC: d.temperatureC }),
      ...(d.note !== undefined && { note: d.note }),
      ...(d.items !== undefined && { items: d.items }),
    };
    const r = triage(program, [...checkins, base], date);
    checkins.push({
      ...base,
      triage: { level: r.level, rules: r.fired.map((f) => f.id), revision: r.revision },
    });
  }
  return {
    ...EMPTY_PULSE,
    checkins,
    clinic: DEMO_CLINIC,
    reminder: { enabled: false, time: '19:00' },
    seededFrom: id,
  };
}
