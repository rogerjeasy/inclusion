// Visit Loop, end to end in the demo: the agenda asks for the LVEF; the synthetic After-Visit
// Summary answers it and plans capecitabine; the patient confirms each item; the trials re-screen
// and the proactive Door Check raises the time-boxed alert, which joins the agenda.
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CriteriaProgram } from '../../application';
import { BREAST_FACTS } from '../../test/fakeFacts';
import { fakeProgram } from '../../test/fakePrograms';
import { renderPatient } from '../../test/renderPatient';

const BREAST: CriteriaProgram['hard'][number] = {
  id: 'h1',
  kind: 'INCLUSION',
  span: 'Histologically confirmed breast cancer',
  op: 'eq',
  fact: 'primary_cancer',
  value: 'BREAST',
};

const PROGRAMS: readonly CriteriaProgram[] = [
  fakeProgram('NCT92000001', {
    title: 'Heart-function study',
    hard: [
      BREAST,
      {
        id: 'h2',
        kind: 'INCLUSION',
        span: 'LVEF at least 50%',
        op: 'gte',
        fact: 'lvef_percent',
        value: 50,
      },
    ],
  }),
  fakeProgram('NCT92000002', {
    title: 'Study before any antimetabolite',
    hard: [
      BREAST,
      {
        id: 'x1',
        kind: 'EXCLUSION',
        span: 'Prior capecitabine or other antimetabolite',
        op: 'exists',
        fact: 'prior_therapy_classes',
        value: ['ANTIMETABOLITE'],
      },
    ],
  }),
];

const open = (account = false) =>
  renderPatient('/visits', {
    programs: PROGRAMS,
    account,
    state: {
      facts: {
        ...BREAST_FACTS,
        prior_therapy_classes: {
          id: 'prior_therapy_classes',
          value: ['TAXANE'],
          complete: true,
          method: 'PATIENT',
          status: 'CONFIRMED',
          source: { document: 'MANUAL', date: '2026-11-01' },
          updatedAt: '2026-11-01T10:00:00.000Z',
        },
      },
      sampleId: 'rosa',
    },
  });

describe('Visit Loop', () => {
  it('plays the whole loop in the demo with the synthetic summary', async () => {
    const { patient } = await open();
    const agenda = await screen.findByRole('region', { name: 'Questions for your visit' });
    expect(within(agenda).getByText(/It decides 1 trial\./)).toBeInTheDocument();

    // A visit today, from the demo's synthetic visit.
    fireEvent.click(screen.getByRole('button', { name: 'Add a synthetic visit for today' }));
    expect(await screen.findByText('Your visit is today')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Use the synthetic After-Visit Summary' }));
    const review = await screen.findByRole('region', { name: 'Check what was found' });
    expect(within(review).getByText('LVEF 58%')).toBeInTheDocument();
    expect(within(review).getByText('Answers a question on your list')).toBeInTheDocument();
    const items = within(review).getAllByRole('listitem');
    const lvef = items.find((li) => within(li).queryByText('LVEF 58%'));
    const cape = items.find((li) => /capecitabine \(/.test(li.textContent ?? ''));
    if (!lvef || !cape) throw new Error('missing items');
    // Nothing is saved without a confirmation.
    fireEvent.click(within(review).getByRole('button', { name: 'Save confirmed items' }));
    expect(
      await within(review).findByText('Confirm at least one item to save.'),
    ).toBeInTheDocument();
    fireEvent.click(within(lvef).getByRole('button', { name: 'Confirm' }));
    fireEvent.click(within(cape).getByRole('button', { name: 'Confirm' }));
    fireEvent.click(within(review).getByRole('button', { name: 'Save confirmed items' }));

    expect(
      await screen.findByText(/Saved\. Trials re-screened: \d+\. Now a possible match: 1\./),
    ).toBeInTheDocument();
    const alert = await screen.findByRole('alert');
    expect(
      within(alert).getByText(
        'Starting capecitabine would close 1 trial that is open to you today.',
      ),
    ).toBeInTheDocument();
    expect(
      within(alert).getByRole('link', { name: 'Study before any antimetabolite' }),
    ).toBeInTheDocument();
    // The question joins the agenda among the most urgent items: only Daily Pulse symptoms at the
    // same or a higher urgency rank above it (Rosa's synthetic week has a fever and five tiring
    // days; at equal urgency symptoms come before doors). The LVEF question is answered.
    const items2 = within(
      screen.getByRole('region', { name: 'Questions for your visit' }),
    ).getAllByRole('listitem');
    const texts = items2.map((li) => li.textContent ?? '');
    const door = texts.findIndex((x) => /Starting capecitabine would close 1 trial/.test(x));
    expect(door).toBeGreaterThanOrEqual(0);
    const urgentLabel = /^(Call now|Raise at this visit)/;
    expect(texts.slice(0, door + 1).every((x) => urgentLabel.test(x))).toBe(true);
    expect(texts.some((x) => x.startsWith('Call now') && /fever/i.test(x))).toBe(true);
    expect(screen.queryByText(/It decides 1 trial\./)).toBeNull();

    // The agenda goes to the care team through the encrypted Round-Trip link.
    fireEvent.click(screen.getByRole('button', { name: 'Share with my care team' }));
    expect(await screen.findByText(/Encrypted link ready/)).toBeInTheDocument();
    const shared = [...patient.shared.values()][0]?.brief as { agenda?: { id: string }[] };
    expect(shared.agenda?.map((a) => a.id)).toContain('door:alert:ANTIMETABOLITE');
  });

  it('refuses anything but the synthetic summary in the demo', async () => {
    await open();
    expect(await screen.findByText('Use the synthetic After-Visit Summary')).toBeInTheDocument();
    expect(screen.queryByLabelText('Or type your notes')).toBeNull();
    expect(screen.queryByLabelText('Photo of the summary')).toBeNull();
  });

  it('adds, changes and deletes a visit', async () => {
    await open(true);
    const list = await screen.findByRole('region', { name: 'Upcoming visits' });
    const form = within(list).getByRole('form', { name: 'Add a visit' });
    fireEvent.change(within(form).getByLabelText('Date'), { target: { value: '2026-12-01' } });
    fireEvent.change(within(form).getByLabelText('Who you will see (optional)'), {
      target: { value: 'Dr. Lee' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Save visit' }));
    expect(await within(list).findByText(/Dr\. Lee/)).toBeInTheDocument();
    fireEvent.click(within(list).getByRole('button', { name: 'Change' }));
    const edit = within(list).getByRole('form', { name: 'Change this visit' });
    fireEvent.change(within(edit).getByLabelText('Who you will see (optional)'), {
      target: { value: 'Dr. Patel' },
    });
    fireEvent.click(within(edit).getByRole('button', { name: 'Save visit' }));
    expect(await within(list).findByText(/Dr\. Patel/)).toBeInTheDocument();
    fireEvent.click(within(list).getByRole('button', { name: 'Delete' }));
    expect(await within(list).findByText(/No visit planned yet/)).toBeInTheDocument();
  });

  it('reads typed notes in an account, with the rules when no on-device model is there', async () => {
    await open(true);
    fireEvent.change(await screen.findByLabelText('Or type your notes'), {
      target: { value: 'Echo: LVEF 61%. Plan: start Xeloda.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read on this device' }));
    const review = await screen.findByRole('region', { name: 'Check what was found' });
    expect(within(review).getByText('LVEF 61%')).toBeInTheDocument();
    expect(within(review).getByText(/capecitabine \(/)).toBeInTheDocument();
    // The public "what is this drug" question sits next to the private reading.
    expect(
      within(review).getByRole('button', { name: 'What is capecitabine?' }),
    ).toBeInTheDocument();
  });

  it('says a photo needs the on-device model', async () => {
    await open(true);
    const input = await screen.findByLabelText('Photo of the summary');
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'avs.png', { type: 'image/png' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read on this device' }));
    expect(
      await screen.findByText(/Reading a photo needs the on-device model/),
    ).toBeInTheDocument();
  });
});
