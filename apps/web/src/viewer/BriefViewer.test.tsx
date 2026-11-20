// The clinician side of the Round-Trip Brief (CARE-02/03): a link /b/:id#key opens the encrypted
// brief with no account, shows what the patient shared, and sends answers back. The key lives only
// in the #fragment and is removed from the address bar once read.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { parseReply, type Brief, type BriefRelayPort } from '../application';
import { fakePatient } from '../test/fakePatient';
import { renderPatient } from '../test/renderPatient';

const BRIEF: Brief = {
  v: 1,
  createdAt: '2026-11-15T10:00:00.000Z',
  facts: [
    {
      id: 'primary_cancer',
      value: 'BREAST',
      source: 'PATHOLOGY_REPORT',
      method: 'DETERMINISTIC',
      quote: 'Invasive ductal carcinoma of the left breast',
    },
    { id: 'ecog', value: 1, observedAt: '2026-11-01', source: 'CLINICAL_NOTE', method: 'PATIENT' },
  ],
  trials: [
    {
      nctId: 'NCT90000001',
      title: 'Study of a new pill for HER2-low breast cancer',
      group: 'POSSIBLE_MATCH',
      phase: ['PHASE2'],
      distanceKm: 12.4,
      site: {
        facility: 'Synthetic Cancer Center',
        city: 'Columbus',
        state: 'Ohio',
        phone: '614-555-0100',
      },
      open: [],
    },
    {
      nctId: 'NCT90000002',
      title: 'Study of an infusion after two prior treatments',
      group: 'NEEDS_CONVERSATION',
      phase: ['PHASE3'],
      distanceKm: null,
      open: ['HER2-low (IHC 1+ or IHC 2+ and ISH negative)'],
    },
  ],
  questions: [
    { fact: 'her2_status', settles: 2 },
    { fact: 'prior_lines_metastatic', settles: 0, openIn: 2 },
    { fact: 'measurable_disease', settles: 0, openIn: 2 },
  ],
  calendar: [],
  doorChecks: [],
  bundleVersion: 3,
};

/** Shares a brief into a fake relay and opens its link the way a clinician would. */
async function openLink(
  brief: unknown = BRIEF,
  relay: (base: BriefRelayPort) => BriefRelayPort = (r) => r,
) {
  const base = fakePatient();
  const ref = await base.port.relay.share(brief, 7);
  const port = relay(base.port.relay);
  window.history.replaceState(null, '', `/b/${ref.id}#${ref.key}`);
  await renderPatient(`/b/${ref.id}`, { guest: true, patient: { relay: port } });
  return { ref, relay: port, shared: base.shared };
}

afterEach(() => window.history.replaceState(null, '', '/'));

describe('Clinician brief viewer', () => {
  it('opens the brief with the key from the link, then removes the key from the address bar', async () => {
    const { ref, relay } = await openLink();
    const doc = await screen.findByRole('article', { name: 'Oncologist Brief' });
    expect(relay.open).toHaveBeenCalledWith(ref.id, ref.key);
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe(`/b/${ref.id}`);
    expect(screen.getByText('This link works until November 22, 2026.')).toBeInTheDocument();

    const d = within(doc);
    // Confirmed facts, with where each came from.
    const cancer = d.getByRole('row', { name: /Cancer type/ });
    expect(within(cancer).getByText('Breast cancer')).toBeInTheDocument();
    expect(within(cancer).getByText('Pathology report')).toBeInTheDocument();
    expect(d.getByRole('row', { name: /Daily activity level/ })).toHaveTextContent('Clinic note');
    // Trials by NCT ID, with the nearest site and what is still open.
    expect(d.getByText('NCT90000001')).toBeInTheDocument();
    expect(d.getByText('Study of a new pill for HER2-low breast cancer')).toBeInTheDocument();
    expect(
      d.getByText('Synthetic Cancer Center, Columbus, Ohio · 614-555-0100'),
    ).toBeInTheDocument();
    expect(d.getByText('NCT90000002')).toBeInTheDocument();
    expect(d.getByText('HER2-low (IHC 1+ or IHC 2+ and ISH negative)')).toBeInTheDocument();
    // The questions for the care team.
    expect(d.getByText(/HER2: what do my records show\?/)).toBeInTheDocument();
    expect(d.getByText('This would settle 2 trials.')).toBeInTheDocument();
    expect(d.getAllByText('This is still open in 2 trials.')).toHaveLength(2);
  });

  it('names sources for the care team in the third person, not as “your” record', async () => {
    await openLink({
      ...BRIEF,
      facts: [
        ...BRIEF.facts,
        { id: 'age_years', value: 47, source: 'DEMOGRAPHICS', method: 'DETERMINISTIC' },
        { id: 'pregnancy_status', value: 'NOT_PREGNANT', source: 'INTAKE', method: 'PATIENT' },
      ],
    });
    const d = within(await screen.findByRole('article', { name: 'Oncologist Brief' }));
    expect(d.getByRole('row', { name: /^Age/ })).toHaveTextContent('Patient’s health record');
    expect(d.getByRole('row', { name: /^Pregnancy/ })).toHaveTextContent('Patient’s answers');
    expect(d.queryByText(/^Your /)).not.toBeInTheDocument();
  });

  it('says plainly when the brief does not exist', async () => {
    window.history.replaceState(null, '', '/b/missing#abc');
    await renderPatient('/b/missing', { guest: true });
    expect(await screen.findByText('This brief doesn’t exist or was removed.')).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Oncologist Brief' })).toBeNull();
  });

  it.each([
    ['EXPIRED', 'This brief has expired. Ask the patient for a new link.'],
    ['BAD_KEY', 'This link is incomplete. Ask the patient to send it again.'],
    ['OFFLINE', 'We couldn’t reach the server. Check your connection and reload.'],
  ] as const)('explains a %s link in plain words', async (error, message) => {
    await openLink(BRIEF, (r) => ({ ...r, open: vi.fn(async () => ({ error })) }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send answers' })).toBeNull();
  });

  it('treats a brief that does not decrypt to a brief as a bad link', async () => {
    await openLink({ hello: 'not a brief' });
    expect(
      await screen.findByText('This link is incomplete. Ask the patient to send it again.'),
    ).toBeInTheDocument();
  });

  it('sends the answers the clinician gave, encrypted with the key from the link', async () => {
    const { ref, relay, shared } = await openLink();
    await screen.findByRole('heading', { name: 'Answer the open questions' });
    fireEvent.change(screen.getByLabelText('HER2'), { target: { value: 'LOW' } });
    fireEvent.change(screen.getByLabelText('Treatments for spread cancer (lines)'), {
      target: { value: '2' },
    });
    fireEvent.change(screen.getByLabelText('Tumor that can be measured on scans'), {
      target: { value: 'true' },
    });
    fireEvent.change(screen.getByLabelText('A note for the patient (optional)'), {
      target: { value: '  IHC 1+ on the October biopsy.  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send answers' }));

    expect(
      await screen.findByText('Answers sent. The patient will review them.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send answers' })).toBeNull();
    expect(relay.reply).toHaveBeenCalledTimes(1);
    const [id, key, reply] = vi.mocked(relay.reply).mock.calls[0] as [string, string, unknown];
    expect([id, key]).toEqual([ref.id, ref.key]);
    expect(reply).toMatchObject({ v: 1, note: 'IHC 1+ on the October biopsy.' });
    const answers = [
      { fact: 'her2_status', value: 'LOW' },
      { fact: 'measurable_disease', value: true },
      { fact: 'prior_lines_metastatic', value: 2 },
    ];
    const byFact = (a: { fact: string }, b: { fact: string }) => a.fact.localeCompare(b.fact);
    expect([...(reply as { answers: { fact: string }[] }).answers].sort(byFact)).toEqual(answers);
    // The patient's device accepts every one of them.
    expect([...(parseReply(reply)?.answers ?? [])].sort(byFact)).toEqual(answers);
    expect(shared.get(ref.id)?.answers).toHaveLength(1);
  });

  it('leaves out an answer that does not fit the fact, and questions left unanswered', async () => {
    const { relay } = await openLink();
    await screen.findByRole('heading', { name: 'Answer the open questions' });
    // 31 lines is above the catalog's maximum; 1.5 is not a whole number of lines.
    const lines = screen.getByLabelText('Treatments for spread cancer (lines)');
    fireEvent.change(lines, { target: { value: '31' } });
    fireEvent.change(screen.getByLabelText('Tumor that can be measured on scans'), {
      target: { value: 'false' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send answers' }));
    await waitFor(() => expect(relay.reply).toHaveBeenCalledTimes(1));
    const reply = vi.mocked(relay.reply).mock.calls[0]?.[2] as { answers: unknown[] };
    expect(reply.answers).toEqual([{ fact: 'measurable_disease', value: false }]);
    expect(reply).not.toHaveProperty('note');
  });

  it('shows an error and lets the clinician try again when sending fails', async () => {
    const reply = vi
      .fn<BriefRelayPort['reply']>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined);
    const { relay } = await openLink(BRIEF, (r) => ({ ...r, reply }));
    await screen.findByRole('heading', { name: 'Answer the open questions' });
    fireEvent.change(screen.getByLabelText('HER2'), { target: { value: 'NEGATIVE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send answers' }));
    expect(await screen.findByText('The answers didn’t send. Try again.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send answers' }));
    expect(
      await screen.findByText('Answers sent. The patient will review them.'),
    ).toBeInTheDocument();
    expect(relay.reply).toHaveBeenCalledTimes(2);
  });

  it('shows no answer form when the brief has no open questions', async () => {
    await openLink({ ...BRIEF, questions: [] });
    await screen.findByRole('article', { name: 'Oncologist Brief' });
    expect(screen.queryByRole('heading', { name: 'Answer the open questions' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send answers' })).toBeNull();
  });
});
