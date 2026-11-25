// Results Before the Call: after added results moved trial doors, the Doors tab says how many
// trials changed (in words for screen readers, a number on screen) until the Doors section opens.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Delivery } from '../../../application';
import { renderPatient } from '../../../test/renderPatient';

const added: Delivery = {
  id: 'd1',
  at: '2026-11-21T22:00:00.000Z',
  source: 'DEMO',
  label: 'Synthetic portal',
  labs: [{ code: 'anc', value: 1.8, unit: '10*3/uL', date: '2026-11-19', low: 1.5, high: 8 }],
  reports: [],
  backfill: 0,
  candidates: [],
  status: 'ADDED',
  addedAt: '2026-11-21T22:05:00.000Z',
  doors: {
    opened: [],
    closed: [],
    shifted: [],
    rules: [
      {
        category: 'BLOOD_COUNT',
        nowPass: ['NCT00000001', 'NCT00000002', 'NCT00000003', 'NCT00000004'],
        nowFail: [],
      },
    ],
  },
};

const tabs = () => screen.getByRole('navigation', { name: 'Main sections' });

describe('Doors tab door news', () => {
  it('shows how many trials changed, then clears once the Doors section is opened', async () => {
    await renderPatient('/new-results', {
      state: { results: { v: 1, calm: 'EXPLAIN', labs: [], reports: [], deliveries: [added] } },
    });
    const doors = await within(tabs()).findByRole('link', {
      name: /Doors.*4 trials changed with your new results/,
    });
    expect(doors).toHaveClass('tabbar__link--news');
    expect(within(doors).getByText('4')).toBeVisible();
    fireEvent.click(doors);
    await waitFor(() =>
      expect(within(tabs()).getByRole('link', { name: 'Doors' })).not.toHaveClass(
        'tabbar__link--news',
      ),
    );
  });

  it('shows nothing when no doors moved', async () => {
    await renderPatient('/new-results', {
      state: {
        results: {
          v: 1,
          calm: 'EXPLAIN',
          labs: [],
          reports: [],
          deliveries: [{ ...added, doors: { opened: [], closed: [], shifted: [], rules: [] } }],
        },
      },
    });
    expect(await within(tabs()).findByRole('link', { name: 'Doors' })).not.toHaveClass(
      'tabbar__link--news',
    );
  });

  it('names the clinician of the next visit above the questions', async () => {
    await renderPatient('/new-results', {
      state: {
        results: { v: 1, calm: 'EXPLAIN', labs: [], reports: [], deliveries: [added] },
        visitLoop: {
          v: 1,
          visits: [
            {
              id: 'v1',
              date: '2999-01-01',
              clinician: 'Dr. Patel',
              place: '',
              createdAt: '2026-11-20T10:00:00Z',
            },
          ],
          afterVisits: [],
          alerts: [],
        },
      },
    });
    expect(await screen.findByRole('heading', { name: 'Questions for Dr. Patel' })).toBeVisible();
  });
});
