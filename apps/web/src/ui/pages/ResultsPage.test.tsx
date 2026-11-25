// Results (MAT-03/04/06): three honest groups with counts and reasons, the published ordering rule,
// the facts that would settle the most trials, and a real next step when nothing is a match yet.
import { fireEvent, screen, within } from '@testing-library/react';
import type { CriteriaProgram } from '../../application';
import { BREAST_FACTS, fact, store } from '../../test/fakeFacts';
import { fakeProgram, FAKE_PROGRAMS } from '../../test/fakePrograms';
import { renderPatient } from '../../test/renderPatient';
import { factsSignature } from '../../application/patient/demoPack';
import { engineFacts } from '../../records/facts';

const BREAST: CriteriaProgram['hard'][number] = {
  id: 'h1',
  kind: 'INCLUSION',
  span: 'Histologically confirmed breast cancer',
  op: 'eq',
  fact: 'primary_cancer',
  value: 'BREAST',
};
const HER2_LOW: CriteriaProgram['hard'][number] = {
  id: 'h3',
  kind: 'INCLUSION',
  span: 'HER2-low disease (IHC 1+ or IHC 2+ with negative ISH)',
  op: 'eq',
  fact: 'her2_status',
  value: 'LOW',
};

const PROGRAMS: readonly CriteriaProgram[] = [
  ...FAKE_PROGRAMS,
  // HER2 is unknown: both need a conversation, and one HER2 result would settle them.
  fakeProgram('NCT90000004', {
    title: 'Study of an antibody for HER2-low disease',
    hard: [BREAST, HER2_LOW],
  }),
  fakeProgram('NCT90000005', {
    title: 'Study of a HER2-low combination',
    hard: [BREAST, HER2_LOW],
  }),
  // Not a match, each for one stated reason.
  fakeProgram('NCT90000006', {
    title: 'Study for people who are fully active',
    hard: [
      BREAST,
      {
        id: 'h4',
        kind: 'INCLUSION',
        span: 'ECOG performance status 0',
        op: 'lte',
        fact: 'ecog',
        value: 0,
      },
    ],
  }),
  fakeProgram('NCT90000007', {
    title: 'Study for people with lung cancer too',
    hard: [
      BREAST,
      {
        id: 'h5',
        kind: 'EXCLUSION',
        span: 'Performance status of 1 or more',
        op: 'gte',
        fact: 'ecog',
        value: 1,
      },
    ],
  }),
];

const group = (name: RegExp) => screen.findByRole('region', { name });

describe('Results', () => {
  it('groups trials into Possible match and Needs a conversation, with counts', async () => {
    await renderPatient('/results', { state: { facts: BREAST_FACTS }, programs: PROGRAMS });
    const possible = await group(/^Possible match/);
    expect(within(possible).getByRole('heading', { level: 2 })).toHaveTextContent('(2)');
    expect(
      within(possible).getByText(
        'Every key rule we could check fits. Only the study team can confirm.',
      ),
    ).toBeInTheDocument();
    expect(
      within(possible)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(
      expect.arrayContaining([
        'Study of a new pill for HER2-low breast cancer',
        'Study of an infusion after two prior treatments',
      ]),
    );

    const needs = await group(/^Needs a conversation/);
    expect(within(needs).getByRole('heading', { level: 2 })).toHaveTextContent('(2)');
    expect(
      within(needs).getByRole('link', { name: 'Study of an antibody for HER2-low disease' }),
    ).toHaveAttribute('href', '/trials/NCT90000004');
    expect(within(needs).getAllByText(/^1 open question/)).toHaveLength(2);
    // The lung study is out of scope for this person: it is in no group at all.
    expect(screen.queryByText('Study NCT90000003')).toBeNull();
    // Never "eligible" (invariant I7).
    expect(screen.getAllByText('Possible match: only the study team can confirm.').length).toBe(1);
    expect(document.body.textContent).not.toMatch(/eligible/i);
  });

  it('keeps Not a match collapsed until asked, then shows each trial with its reasons', async () => {
    await renderPatient('/results', { state: { facts: BREAST_FACTS }, programs: PROGRAMS });
    const toggle = await screen.findByRole('button', {
      name: 'Show 2 trials that are not a match',
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('link', { name: 'Study for people who are fully active' }),
    ).toBeNull();

    fireEvent.click(toggle);
    const hide = screen.getByRole('button', { name: 'Hide trials that are not a match' });
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    const not = screen.getByRole('region', { name: 'Not a match' });
    const card = (title: string) =>
      within(not).getByRole('link', { name: title }).closest('li') as HTMLElement;
    const fully = card('Study for people who are fully active');
    expect(within(fully).getByText('NCT90000006')).toBeInTheDocument();
    expect(within(fully).getByText('Why not:')).toBeInTheDocument();
    // Glossary terms inside the wording are buttons, so read each quote's text as a whole.
    const quotes = (el: HTMLElement) =>
      [...el.querySelectorAll('blockquote')].map((q) => q.textContent);
    expect(quotes(fully)).toEqual(['ECOG performance status 0']);
    expect(quotes(card('Study for people with lung cancer too'))).toEqual([
      'Performance status of 1 or more',
    ]);

    fireEvent.click(hide);
    expect(
      screen.queryByRole('link', { name: 'Study for people who are fully active' }),
    ).toBeNull();
  });

  it('explains the published order on request', async () => {
    await renderPatient('/results', { state: { facts: BREAST_FACTS }, programs: PROGRAMS });
    const why = await screen.findByRole('button', { name: 'Why this order?' });
    expect(why).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/Nobody can pay for a higher place/)).toBeNull();
    fireEvent.click(why);
    expect(why).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Nobody can pay for a higher place/)).toBeInTheDocument();
    fireEvent.click(why);
    expect(screen.queryByText(/Nobody can pay for a higher place/)).toBeNull();
  });

  it('lists the unknown facts that would settle the most trials (One Fact Away)', async () => {
    await renderPatient('/results', { state: { facts: BREAST_FACTS }, programs: PROGRAMS });
    const section = await screen.findByRole('region', { name: 'One fact away' });
    const items = within(section).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('HER2 would settle 2 trials');
    expect(within(section).getByRole('link', { name: 'Ask your care team' })).toHaveAttribute(
      'href',
      '/brief',
    );
  });

  it('shows real next steps, not a dead end, when nothing is a possible match', async () => {
    // ECOG 3: every study here asks for 0 or 1, so nothing is a possible match today.
    await renderPatient('/results', {
      state: {
        facts: store(
          fact('primary_cancer', 'BREAST'),
          fact('ecog', 3, { observedAt: '2026-11-01' }),
        ),
      },
      programs: FAKE_PROGRAMS,
    });
    const empty = await screen.findByRole('region', { name: 'No trial is a possible match yet' });
    const e = within(empty);
    expect(
      e.getByText('Your closest trials are listed above. These steps can open more doors:'),
    ).toBeInTheDocument();
    expect(e.getByRole('link', { name: 'Widen how far you can travel.' })).toHaveAttribute(
      'href',
      '/facts#travel',
    );
    expect(
      e.getByRole('link', {
        name: 'Take the questions that settle the most trials to your care team.',
      }),
    ).toHaveAttribute('href', '/brief#q-title');
    expect(e.getByRole('link', { name: 'Check the trials that may open soon.' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/(results#(cal|near)-title|browse)$/),
    );
    expect(
      e.getByRole('link', { name: 'Talk with your care team about other options.' }),
    ).toHaveAttribute('href', '/brief#share-title');
    expect(screen.queryByRole('region', { name: /^Possible match/ })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Show 2 trials that are not a match' }),
    ).toBeInTheDocument();
  });

  it('asks for facts first instead of showing groups when nothing is confirmed', async () => {
    await renderPatient('/results', {
      state: { facts: store(fact('primary_cancer', 'BREAST', { status: 'EXTRACTED' })) },
    });
    expect(await screen.findByText('Confirm your facts to check trials')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check trials now' })).toBeDisabled();
    expect(screen.queryByRole('region', { name: /^Possible match/ })).toBeNull();
  });

  it('says only the open questions stay open, not "only rules", when a demo used prepared answers', async () => {
    const withQuestion = fakeProgram('NCT90000008', {
      title: 'Study with one question for the care team',
      hard: [BREAST],
      soft: [
        {
          id: 's1',
          kind: 'EXCLUSION',
          span: 'No uncontrolled infection',
          question: 'Does the patient have an uncontrolled infection?',
          plainQuestion: 'Do you have an infection that is not under control?',
          facts: ['ecog'],
          qhash: 'q-1',
        },
      ],
    });
    const pack = {
      v: 1,
      bundleVersion: 3,
      builtAt: '2026-11-14T10:00:00Z',
      model: 'Gemini Nano (Chrome 157)',
      samples: {
        rosa: {
          signature: factsSignature(engineFacts(BREAST_FACTS)),
          verdicts: { 'NCT90000001:s9': 'DOES_NOT_APPLY' },
        },
      },
    };
    await renderPatient('/results', {
      programs: [...PROGRAMS, withQuestion],
      state: { facts: BREAST_FACTS, sampleId: 'rosa' },
      patient: { demoPack: async () => pack },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Check trials now' }));
    expect(
      await screen.findByText(/questions that weren’t answered in advance stay open/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/so only rules were used/)).not.toBeInTheDocument();
    // Hybrid routing, made visible: each rung with its count.
    expect(
      screen.getByRole('heading', { name: 'How each answer was reached' }),
    ).toBeInTheDocument();
    const prepared = screen
      .getByText('Answered in advance for this synthetic patient')
      .closest('li');
    expect(prepared).toHaveTextContent('1');
    expect(screen.getByText('Cloud AI (de-identified summary)')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'See every request in the Privacy ledger' }),
    ).toBeInTheDocument();
  });
});

describe('the on-device audit, made visible', () => {
  it('says how many device answers were checked a second time and how many were not used', async () => {
    const withQuestion = fakeProgram('NCT90000011', {
      soft: [
        {
          id: 's1',
          kind: 'INCLUSION',
          span: 'ECOG 0-1 with no recent decline',
          question: 'The patient has ECOG 0 or 1 with no recent decline.',
          plainQuestion: 'Can you do your usual activities?',
          facts: ['ecog'],
          qhash: 'q-audit',
        },
      ],
    });
    const deviceAnswer = async (
      summary: { lines: readonly { factId: string; label: string; unknown: boolean }[] },
      batch: { questions: readonly { label: string; facts: readonly string[] }[] },
    ) => {
      const known = new Map(
        summary.lines.filter((l) => !l.unknown).map((l) => [l.factId, l.label]),
      );
      const items = batch.questions.map((q) => {
        const cite = q.facts.map((f) => known.get(f)).filter(Boolean);
        return { id: q.label, verdict: cite.length > 0 ? 'APPLIES' : 'UNKNOWN', facts: cite };
      });
      return {
        reply: { kind: 'TEXT' as const, text: JSON.stringify(items) },
        source: 'ON_DEVICE' as const,
      };
    };
    await renderPatient('/results', {
      account: true,
      programs: [...PROGRAMS, withQuestion],
      state: { facts: BREAST_FACTS },
      patient: {
        judge: {
          judge: deviceAnswer as never,
          audit: async () => ({
            reply: { kind: 'TEXT', text: '{"value":"1","check":"not shown","verdict":"UNKNOWN"}' },
            source: 'ON_DEVICE',
          }),
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Check trials now' }));
    expect(
      await screen.findByText(
        /Answers this device checked a second time, comparing the numbers: 1\. Not confirmed, so not used: 1\./,
      ),
    ).toBeInTheDocument();
  });
});
