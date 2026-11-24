// Trial detail (MAT-05, TRI-04): the checklist of rules with the outcome in words, the Evidence
// Trail behind each line, saving the trial, private notes and a warning for an old listing.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { PATIENT_KEY, type CriteriaProgram, type PatientState } from '../../application';
import { fact, store } from '../../test/fakeFacts';
import { fakeProgram } from '../../test/fakePrograms';
import { renderPatient } from '../../test/renderPatient';

const TRIAL = fakeProgram('NCT90000010', {
  title: 'Study of a new pill for HER2-low breast cancer',
  hard: [
    {
      id: 'h1',
      kind: 'INCLUSION',
      span: 'Histologically confirmed breast cancer',
      op: 'eq',
      fact: 'primary_cancer',
      value: 'BREAST',
    },
    {
      id: 'h2',
      kind: 'INCLUSION',
      span: 'ECOG performance status 0-1',
      op: 'lte',
      fact: 'ecog',
      value: 1,
    },
    {
      id: 'h3',
      kind: 'EXCLUSION',
      span: 'Active brain metastases',
      op: 'eq',
      fact: 'brain_mets_status',
      value: 'ACTIVE',
    },
  ],
});

const FACTS = store(
  fact('primary_cancer', 'BREAST', {
    method: 'DETERMINISTIC',
    source: {
      document: 'PATHOLOGY_REPORT',
      date: '2026-10-20',
      quote: 'Invasive ductal carcinoma of the left breast',
    },
  }),
  fact('ecog', 1, {
    observedAt: '2026-11-01',
    source: { document: 'CLINICAL_NOTE', date: '2026-11-01', quote: 'ECOG PS 1, works part time' },
  }),
);

const open = (programs: readonly CriteriaProgram[] = [TRIAL], state: Partial<PatientState> = {}) =>
  renderPatient('/trials/NCT90000010', { programs, state: { facts: FACTS, ...state } });

const saved = async (p: Awaited<ReturnType<typeof renderPatient>>['patient']) =>
  (await p.port.openVault('demo-1').get<PatientState>(PATIENT_KEY)) as PatientState;

const checklist = () => screen.findByRole('region', { name: 'How your facts compare' });
const rule = (text: RegExp) => screen.getByRole('button', { name: text });

describe('Trial page', () => {
  it('lists the rules that must and must not be true, each with its outcome in words', async () => {
    await open();
    const list = await checklist();
    const c = within(list);
    expect(c.getByRole('heading', { name: 'Must be true' })).toBeInTheDocument();
    expect(c.getByRole('heading', { name: 'Must not be true' })).toBeInTheDocument();
    // Status is never colour alone: each line says it.
    expect(rule(/Histologically confirmed breast cancer/)).toHaveTextContent(/^Fits/);
    expect(rule(/ECOG performance status 0-1/)).toHaveTextContent(/^Fits/);
    expect(rule(/Active brain metastases/)).toHaveTextContent(/^Unknown/);
    expect(screen.getByText('Needs a conversation')).toBeInTheDocument();
  });

  it('says “Doesn’t fit” for a rule the facts break', async () => {
    await open([TRIAL], {
      facts: { ...FACTS, ecog: fact('ecog', 2, { observedAt: '2026-11-01' }) },
    });
    await checklist();
    expect(rule(/ECOG performance status 0-1/)).toHaveTextContent(/^Doesn’t fit/);
    expect(screen.getByText('Not a match')).toBeInTheDocument();
  });

  it('opens the Evidence Trail: the rule as written, the fact it used, its source and quote', async () => {
    await open();
    await checklist();
    const toggle = rule(/ECOG performance status 0-1/);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(panel).not.toBeNull();
    const p = within(panel as HTMLElement);
    expect(p.getByText('The rule, as written:')).toBeInTheDocument();
    expect(panel?.querySelector('blockquote')?.textContent).toBe('ECOG performance status 0-1');
    expect(p.getByText('Facts it used:')).toBeInTheDocument();
    expect(p.getByText('Daily activity level (ECOG)')).toBeInTheDocument();
    expect(p.getByText('1 ECOG')).toBeInTheDocument();
    expect(p.getByText('Clinic note, Nov 1, 2026')).toBeInTheDocument();
    expect(p.getByText('ECOG PS 1, works part time')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(screen.queryByText('ECOG PS 1, works part time')).toBeNull();
  });

  it('says why a line is unknown and which fact is missing', async () => {
    await open();
    await checklist();
    const toggle = rule(/Active brain metastases/);
    fireEvent.click(toggle);
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    const p = within(panel as HTMLElement);
    expect(p.getByText('Cancer in the brain')).toBeInTheDocument();
    expect(p.getByText('Not known yet')).toBeInTheDocument();
    expect(p.getByText('We don’t know this fact yet.')).toBeInTheDocument();
  });

  it('saves and unsaves the trial', async () => {
    const { patient } = await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Save trial' }));
    expect(await screen.findByRole('button', { name: 'Remove from saved' })).toBeInTheDocument();
    await waitFor(async () => expect((await saved(patient)).saved).toEqual(['NCT90000010']));
    fireEvent.click(screen.getByRole('button', { name: 'Remove from saved' }));
    expect(await screen.findByRole('button', { name: 'Save trial' })).toBeInTheDocument();
    await waitFor(async () => expect((await saved(patient)).saved).toEqual([]));
  });

  it('keeps private notes on this device when the field loses focus', async () => {
    const { patient } = await open();
    const notes = await screen.findByLabelText('Saved only on this device.');
    fireEvent.change(notes, { target: { value: 'Ask about parking and the biopsy.' } });
    // Nothing is stored while typing.
    expect((await saved(patient)).trialNotes).toEqual({});
    fireEvent.blur(notes);
    await waitFor(async () =>
      expect((await saved(patient)).trialNotes).toEqual({
        NCT90000010: 'Ask about parking and the biopsy.',
      }),
    );
    // Clearing the note removes it.
    fireEvent.change(notes, { target: { value: '   ' } });
    fireEvent.blur(notes);
    await waitFor(async () => expect((await saved(patient)).trialNotes).toEqual({}));
  });

  it('warns when the listing was last updated more than a year ago', async () => {
    await open([{ ...TRIAL, lastUpdated: '2025-06-01' }]);
    expect(
      await screen.findByText('This listing was last updated June 2025. Call before you travel.'),
    ).toBeInTheDocument();
  });

  it('shows no warning for a recently updated listing', async () => {
    await open();
    await checklist();
    expect(screen.queryByText(/This listing was last updated/)).toBeNull();
  });

  it('says so plainly for a trial that is not in the list on this device', async () => {
    await renderPatient('/trials/NCT99999999', { programs: [TRIAL], state: { facts: FACTS } });
    expect(
      await screen.findByText('This trial isn’t in the trial list on this device.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to results' })).toHaveAttribute(
      'href',
      '/results',
    );
  });

  it('renders without React key warnings (the Q&A and the note each reset per trial)', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      open();
      await checklist();
      const keyWarnings = errors.mock.calls.filter((args) =>
        args.some((a) => typeof a === 'string' && a.includes('same key')),
      );
      expect(keyWarnings).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });

  it('labels each AI-checked rule with where its answer came from', async () => {
    const soft = (id: string, qhash: string, span: string) => ({
      id,
      kind: 'INCLUSION' as const,
      span,
      question: `The patient has ${span}.`,
      plainQuestion: `Do you have ${span}?`,
      facts: ['ecog'],
      qhash,
    });
    const trial = fakeProgram('NCT90000010', {
      title: 'Study with questions',
      hard: [],
      soft: [soft('s1', 'qa', 'good kidney function'), soft('s2', 'qb', 'good liver function')],
    });
    await open([trial], {
      verdicts: { qa: 'APPLIES', qb: 'APPLIES' },
      verdictBy: { qa: 'IN_CLOUD', qb: 'PREPARED' },
      preparedBy: 'Gemini Nano (Chrome 157)',
    });
    fireEvent.click(await screen.findByRole('button', { name: /good kidney function/ }));
    expect(
      screen.getByText('Answered by the AI in the cloud, from the de-identified summary only'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /good liver function/ }));
    expect(
      screen.getByText(
        'Answered in advance by Gemini Nano (Chrome 157) for this synthetic patient',
      ),
    ).toBeInTheDocument();
  });
});
