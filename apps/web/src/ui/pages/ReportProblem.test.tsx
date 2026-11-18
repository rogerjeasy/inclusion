// Report a problem (OPS-02) on the trial page: the trial ID, a category and an optional comment go
// to the review queue, and nothing about the person.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import type { ProblemReport, ReportsPort } from '../../application';
import { fact, store } from '../../test/fakeFacts';
import { renderPatient } from '../../test/renderPatient';

const FACTS = store(
  fact('primary_cancer', 'BREAST', {
    source: {
      document: 'PATHOLOGY_REPORT',
      date: '2026-10-20',
      quote: 'Invasive ductal carcinoma, left breast',
    },
  }),
  fact('her2_status', 'LOW', { qualifier: 'IHC 1+' }),
  fact('ecog', 1, { observedAt: '2026-11-01' }),
);
const TRAVEL = { zip: '43210', radiusKm: 200, lat: 40, lon: -83.02 };

async function openReport(send?: ReportsPort['send']) {
  const r = await renderPatient('/trials/NCT90000001', {
    state: { facts: FACTS, travel: TRAVEL, trialNotes: { NCT90000001: 'Call Dr. Rivera' } },
    ...(send && { patient: { reports: { send } } }),
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Report a problem with this trial' }));
  await screen.findByRole('heading', { name: 'Report a problem with this trial' });
  return r;
}

const sent = (send: ReportsPort['send']) => vi.mocked(send).mock.calls.map((c) => c[0]);

describe('Report a problem', () => {
  it('sends the trial, the category and the comment, then says thank you', async () => {
    const { patient } = await openReport();
    fireEvent.change(screen.getByLabelText('What looks wrong?'), { target: { value: 'SITE' } });
    fireEvent.change(
      screen.getByLabelText('Details (optional, don’t include anything about yourself)'),
      { target: { value: 'The Columbus site closed last month.' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));

    expect(await screen.findByText('Thank you. A reviewer will look at it.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send report' })).toBeNull();
    expect(sent(patient.port.reports.send)).toEqual([
      { nctId: 'NCT90000001', category: 'SITE', comment: 'The Columbus site closed last month.' },
    ]);
  });

  it('starts on “A rule is wrong” and offers the three categories', async () => {
    await openReport();
    const select = screen.getByLabelText('What looks wrong?');
    expect(select).toHaveValue('RULE');
    expect([...(select as HTMLSelectElement).options].map((o) => [o.value, o.textContent])).toEqual(
      [
        ['RULE', 'A rule is wrong'],
        ['SITE', 'A site is out of date'],
        ['OTHER', 'Something else'],
      ],
    );
  });

  it('leaves an empty comment out of the report', async () => {
    const { patient } = await openReport();
    fireEvent.change(
      screen.getByLabelText('Details (optional, don’t include anything about yourself)'),
      { target: { value: '   ' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    await screen.findByText('Thank you. A reviewer will look at it.');
    const [report] = sent(patient.port.reports.send);
    expect(report).toEqual({ nctId: 'NCT90000001', category: 'RULE' });
    expect(report).not.toHaveProperty('comment');
  });

  it('carries no patient fact, note or location', async () => {
    const { patient } = await openReport();
    fireEvent.change(screen.getByLabelText('What looks wrong?'), { target: { value: 'OTHER' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    await screen.findByText('Thank you. A reviewer will look at it.');
    const [report] = sent(patient.port.reports.send) as [ProblemReport];
    expect(Object.keys(report).sort()).toEqual(['category', 'nctId']);
    const text = JSON.stringify(report);
    for (const secret of [
      'BREAST',
      'LOW',
      'IHC 1+',
      'Invasive ductal',
      '43210',
      'Rivera',
      'primary_cancer',
      'her2',
      'ecog',
    ])
      expect(text).not.toContain(secret);
  });

  it('says when the report did not send, and lets the person try again', async () => {
    const send = vi
      .fn<ReportsPort['send']>()
      .mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValueOnce(undefined);
    await openReport(send);
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText('The report didn’t send. Try again later.')).toBeInTheDocument();
    expect(screen.queryByText('Thank you. A reviewer will look at it.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText('Thank you. A reviewer will look at it.')).toBeInTheDocument();
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('The report didn’t send. Try again later.')).toBeNull();
  });
});
