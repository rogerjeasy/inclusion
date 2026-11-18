// Amendment Watch (TRI-06) on the web: what changed (rule by rule, before and after), whether the
// person's group changed, and a re-check of the trial list whenever the page comes back into view.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { RESYNC_INTERVAL_MS, type WatchChange } from '../../application';
import { BREAST_FACTS } from '../../test/fakeFacts';
import { fakeProgram, FAKE_PROGRAMS } from '../../test/fakePrograms';
import { READY } from '../../test/fakeTrials';
import { renderPatient } from '../../test/renderPatient';

const AMENDED = fakeProgram('NCT90000007', {
  title: 'Study that widened its rules',
  diff: {
    fromVersion: 2,
    changed: ['h2'],
    changedOn: '2026-12-09',
    changes: [
      {
        criterionId: 'h2',
        kind: 'CHANGED',
        rule: 'HARD',
        before: 'ECOG performance status 0',
        after: 'ECOG performance status 0-1',
      },
      { criterionId: 'x9', kind: 'REMOVED', rule: 'HARD', before: 'No prior chemotherapy' },
    ],
    sitesChanged: 3,
  },
});

const CHANGE: WatchChange = {
  nctId: 'NCT90000007',
  from: 'NOT_A_MATCH',
  to: 'POSSIBLE_MATCH',
  bundleVersion: 3,
  at: '2026-12-10T08:00:00.000Z',
  direction: 'OPENED',
  amended: true,
  changedOn: '2026-12-09',
  sitesChanged: 3,
};

describe('Amendment Watch', () => {
  it('shows each changed rule before and after, the sites, and the group change', async () => {
    await renderPatient('/trials/NCT90000007', {
      programs: [AMENDED],
      state: { facts: BREAST_FACTS, changes: [CHANGE] },
    });
    const section = await screen.findByRole('region', { name: 'What changed in this study' });
    const s = within(section);
    expect(s.getByText('This study changed its criteria on December 9, 2026.')).toBeInTheDocument();
    expect(s.getByText('Your group: Not a match → Possible match.')).toBeInTheDocument();
    expect(s.getByText('Rule changed')).toBeInTheDocument();
    // Glossary terms inside the wording are buttons, so read each quote's text as a whole.
    const quotes = [...section.querySelectorAll('blockquote')].map((q) => q.textContent);
    expect(quotes).toEqual([
      'ECOG performance status 0',
      'ECOG performance status 0-1',
      'No prior chemotherapy',
    ]);
    expect(s.getByText('Rule removed')).toBeInTheDocument();
    expect(s.getByText('3 study sites changed.')).toBeInTheDocument();
  });

  it('shows nothing for a study that did not change', async () => {
    await renderPatient('/trials/NCT90000001', { state: { facts: BREAST_FACTS } });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('region', { name: 'What changed in this study' })).toBeNull();
  });

  it('lists the update on the dashboard, with the date and the group change', async () => {
    await renderPatient('/dashboard', {
      programs: [AMENDED],
      state: { facts: BREAST_FACTS, changes: [CHANGE] },
    });
    const card = await screen.findByRole('region', { name: 'A door just opened' });
    expect(
      within(card).getByRole('link', { name: 'Study that widened its rules' }),
    ).toHaveAttribute('href', '/trials/NCT90000007#amendment');
    expect(
      within(card).getByText(/Changed its criteria on December 9, 2026\./),
    ).toBeInTheDocument();
    expect(within(card).getByText(/Not a match → Possible match/)).toBeInTheDocument();
    fireEvent.click(within(card).getByRole('button', { name: 'Dismiss' }));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'A door just opened' })).toBeNull(),
    );
  });

  it('checks the trial list again when the page comes back into view', async () => {
    const { trials } = await renderPatient('/results', {
      programs: FAKE_PROGRAMS,
      state: { facts: BREAST_FACTS },
    });
    await screen.findByRole('heading', { level: 1 });
    expect(trials.port.sync).toHaveBeenCalledTimes(1);
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + RESYNC_INTERVAL_MS + 1;
      trials.port.sync.mockResolvedValueOnce({ ...READY, updated: true });
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await waitFor(() => expect(trials.port.sync).toHaveBeenCalledTimes(2));
    } finally {
      Date.now = realNow;
    }
  });
});
