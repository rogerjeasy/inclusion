// Oncologist Brief and the Round-Trip (CARE-01/02/03/04): the questions that settle the most trials,
// the printable brief, a private encrypted link that expires, and care-team answers that become
// facts only after the patient approves each one.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import {
  parseBrief,
  PATIENT_KEY,
  type BriefRelayPort,
  type CriteriaProgram,
  type PatientServices,
  type PatientState,
} from '../../application';
import { BREAST_FACTS } from '../../test/fakeFacts';
import { fakePatient } from '../../test/fakePatient';
import { fakeProgram, FAKE_PROGRAMS } from '../../test/fakePrograms';
import { renderPatient } from '../../test/renderPatient';

const HER2_LOW: CriteriaProgram['hard'][number] = {
  id: 'h3',
  kind: 'INCLUSION',
  span: 'HER2-low disease (IHC 1+ or IHC 2+ with negative ISH)',
  op: 'eq',
  fact: 'her2_status',
  value: 'LOW',
};
const BREAST = (FAKE_PROGRAMS[0] as CriteriaProgram).hard[0] as CriteriaProgram['hard'][number];

const PROGRAMS: readonly CriteriaProgram[] = [
  ...FAKE_PROGRAMS,
  fakeProgram('NCT90000004', {
    title: 'Study of an antibody for HER2-low disease',
    hard: [BREAST, HER2_LOW],
  }),
  fakeProgram('NCT90000005', {
    title: 'Study of a HER2-low combination',
    hard: [BREAST, HER2_LOW],
  }),
];

type Patient = Awaited<ReturnType<typeof renderPatient>>['patient'];
const saved = async (p: Patient) =>
  (await p.port.openVault('demo-1').get<PatientState>(PATIENT_KEY)) as PatientState;

const open = (patient?: Partial<PatientServices>) =>
  renderPatient('/brief', {
    programs: PROGRAMS,
    state: { facts: BREAST_FACTS },
    ...(patient && { patient }),
  });

async function share() {
  fireEvent.click(await screen.findByRole('button', { name: 'Create private link' }));
  return screen.findByText(/^Private link created\./);
}

describe('Brief', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists the questions that would settle the most trials', async () => {
    await open();
    const q = await screen.findByRole('region', { name: 'Questions for your care team' });
    const items = within(q).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent(
      'HER2: what do my records show? This would settle 2 trials.',
    );
  });

  it('shows the printable brief: confirmed facts, the trials and the questions', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    await open();
    const doc = within(await screen.findByRole('article', { name: 'Oncologist Brief' }));
    expect(
      doc.getByText(
        'Prepared on the patient’s device on November 15, 2026. Nothing in it was sent to Inclusion.',
      ),
    ).toBeInTheDocument();
    const cancer = doc.getByRole('row', { name: /Cancer type/ });
    expect(cancer).toHaveTextContent('Breast cancer');
    expect(cancer).toHaveTextContent('Entered by the patient');
    expect(doc.getByRole('row', { name: /Daily activity level/ })).toBeInTheDocument();
    for (const id of ['NCT90000001', 'NCT90000002', 'NCT90000004', 'NCT90000005'])
      expect(doc.getByText(id)).toBeInTheDocument();
    // The lung study is out of scope and never listed.
    expect(doc.queryByText('NCT90000003')).toBeNull();
    expect(doc.getAllByText('HER2-low disease (IHC 1+ or IHC 2+ with negative ISH)')).toHaveLength(
      2,
    );
    expect(doc.getByText(/HER2: what do my records show\?/)).toBeInTheDocument();
    expect(doc.getByText(/Not medical advice\./)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Print the brief' }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('creates a private encrypted link that expires, and remembers it', async () => {
    const { patient } = await open();
    expect(await share()).toHaveTextContent(
      'Private link created. It works until November 22, 2026.',
    );
    expect(patient.port.relay.share).toHaveBeenCalledTimes(1);
    const [payload, ttl] = vi.mocked(patient.port.relay.share).mock.calls[0] as [unknown, number];
    expect(ttl).toBe(7);
    // What is uploaded (encrypted by the relay) is the brief the viewer can read back.
    const brief = parseBrief(payload);
    expect(brief?.facts.map((f) => f.id)).toEqual(['primary_cancer', 'ecog']);
    expect(brief?.questions[0]).toEqual({ fact: 'her2_status', settles: 2 });

    const key = 'k'.repeat(43);
    expect(screen.getByLabelText('Private link')).toHaveValue(
      `${window.location.origin}/b/b1#${key}`,
    );
    expect(
      screen.getByText(/^Shared November 15, 2026 · works until November 22, 2026/),
    ).toBeInTheDocument();
    await waitFor(async () =>
      expect((await saved(patient)).shares).toEqual([
        {
          id: 'b1',
          key,
          createdAt: '2026-11-15T10:00:00.000Z',
          expiresAt: '2026-11-22T00:00:00.000Z',
        },
      ]),
    );
  });

  it('says so when the link could not be created', async () => {
    const base = fakePatient().port.relay;
    const relay: BriefRelayPort = {
      ...base,
      share: vi.fn(async () => {
        throw new Error('offline');
      }),
    };
    const { patient } = await open({ relay });
    fireEvent.click(await screen.findByRole('button', { name: 'Create private link' }));
    expect(
      await screen.findByText('The link couldn’t be created. Check your connection and try again.'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Private link')).toBeNull();
    expect((await saved(patient)).shares).toEqual([]);
  });

  it('offers no link while sharing is turned off', async () => {
    await renderPatient('/brief', {
      programs: PROGRAMS,
      state: { facts: BREAST_FACTS },
      config: { off: ['share_link'] },
    });
    expect(await screen.findByText('This is turned off for now.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create private link' })).toBeNull();
  });

  it('shows the care team’s answers, and Approve saves one as a care-team fact', async () => {
    const { patient } = await open();
    await share();
    await patient.port.relay.reply('b1', 'k'.repeat(43), {
      v: 1,
      answers: [
        { fact: 'her2_status', value: 'LOW' },
        // Not a valid ECOG score: dropped before it is ever offered.
        { fact: 'ecog', value: 9 },
      ],
      answeredAt: '2026-11-16T09:00:00.000Z',
      note: 'IHC 1+ on the October biopsy.',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check for answers' }));

    const answers = await screen.findByRole('region', { name: 'Answers from your care team' });
    const a = within(answers);
    expect(a.getByText('HER2: Low')).toBeInTheDocument();
    expect(a.queryByText(/Daily activity level/)).toBeNull();
    expect(a.getByText('IHC 1+ on the October biopsy.')).toBeInTheDocument();
    // Nothing changes until the patient approves.
    expect((await saved(patient)).facts.her2_status).toBeUndefined();

    fireEvent.click(a.getByRole('button', { name: 'Approve' }));
    expect(a.getByRole('button', { name: 'Approved' })).toBeDisabled();
    expect(a.getByRole('button', { name: 'Check trials again' })).toBeInTheDocument();
    await waitFor(async () =>
      expect((await saved(patient)).facts.her2_status).toMatchObject({
        value: 'LOW',
        status: 'CONFIRMED',
        method: 'CARE_TEAM',
        source: { document: 'CARE_TEAM', date: '2026-11-15', ref: 'brief/b1' },
      }),
    );
  });

  it('says when there are no answers yet', async () => {
    await open();
    await share();
    fireEvent.click(screen.getByRole('button', { name: 'Check for answers' }));
    expect(await screen.findByText('No answers yet.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Answers from your care team' })).toBeNull();
  });

  it('asks for facts first when there is nothing to put in a brief', async () => {
    await renderPatient('/brief', { programs: PROGRAMS });
    expect(await screen.findByText('Your brief starts with your facts')).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Oncologist Brief' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create private link' })).toBeNull();
  });
});
