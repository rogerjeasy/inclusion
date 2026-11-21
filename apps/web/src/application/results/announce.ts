// Door announcements (RBC-07): "Your ANC is back to 1.8. 4 trials' blood-count rules now pass."
// Pure: built from a delivery's door changes and the patient's own history; the words come from the
// catalogs. Only trial rules are named, never a verdict about the person.
import { PUBLIC_TESTS, trendOf, type LabValue, type TestCategory } from '../../domain';
import type { Delivery } from './state';

export interface DoorAnnouncement {
  readonly category: TestCategory;
  /** The new value that leads the sentence (the first test of the group in table order). */
  readonly lab: LabValue;
  /** "is back to" (it came back into the lab's range) or "is … now". */
  readonly back: boolean;
  readonly nowPass: readonly string[];
  readonly nowFail: readonly string[];
}

const ORDER = new Map(PUBLIC_TESTS.map((t, i) => [t.id, i]));

export function doorAnnouncements(d: Delivery, history: readonly LabValue[]): DoorAnnouncement[] {
  if (!d.doors) return [];
  const out: DoorAnnouncement[] = [];
  for (const r of d.doors.rules) {
    const lab = [...d.labs]
      .filter((l) => PUBLIC_TESTS.find((t) => t.id === l.code)?.category === r.category)
      .filter((l) => PUBLIC_TESTS.find((t) => t.id === l.code)?.fact !== undefined)
      .sort((a, b) => (ORDER.get(a.code) ?? 0) - (ORDER.get(b.code) ?? 0))[0];
    if (!lab) continue;
    const change = trendOf(
      history.filter((h) => h.date <= lab.date),
      lab.code,
    ).change;
    out.push({
      category: r.category,
      lab,
      back: change?.range === 'BACK_IN_RANGE',
      nowPass: r.nowPass,
      nowFail: r.nowFail,
    });
  }
  return out;
}
