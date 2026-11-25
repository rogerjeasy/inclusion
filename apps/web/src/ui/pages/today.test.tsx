// Today, the companion's home (/dashboard): the day comes first (Daily Pulse, new results, the next
// visit), then the trial-matching summary; a demo with no patient starts with the patient picker.
import { fireEvent, screen, within } from '@testing-library/react';
import { fact, store } from '../../test/fakeFacts';
import { renderPatient } from '../../test/renderPatient';

const CLINIC = {
  v: 1 as const,
  checkins: [],
  clinic: { name: 'Test Clinic', afterHours: '(555) 010-0142' },
};

/** The page's section headings, in reading order. */
const headings = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

describe('Today', () => {
  it('is named Today and leads with the check-in, new results and the next visit', async () => {
    await renderPatient('/dashboard', {
      account: true,
      state: { facts: store(fact('primary_cancer', 'BREAST')) },
    });
    expect(await screen.findByRole('heading', { name: 'Daily Pulse' })).toBeInTheDocument();
    expect(screen.getByText('Today', { selector: '.topbar__page' })).toBeInTheDocument();
    const order = headings();
    const at = (name: string) => order.findIndex((h) => h?.includes(name));
    expect(at('Daily Pulse')).toBe(0);
    expect(at('New results')).toBe(1);
    expect(at('Next visit')).toBe(2);
    // The trial-matching summary is still here, below the day.
    expect(at('Top possible matches')).toBeGreaterThan(at('Next visit'));
    expect(screen.getByText('You haven’t checked in today.')).toBeInTheDocument();
    expect(screen.getByText('Nothing new since you last looked.')).toBeInTheDocument();
    expect(screen.getByText('No visit planned.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Check in' })).toHaveAttribute('href', '/pulse');
    expect(screen.getByRole('link', { name: 'Open new results' })).toHaveAttribute(
      'href',
      '/new-results',
    );
  });

  it('shows today’s triage once the check-in is saved', async () => {
    await renderPatient('/pulse', { state: { pulse: CLINIC } });
    fireEvent.click(await screen.findByRole('button', { name: 'Save today’s check-in' }));
    const tabs = screen.getByRole('navigation', { name: 'Main sections' });
    fireEvent.click(within(tabs).getByRole('link', { name: 'Today' }));
    expect(
      await screen.findByRole('heading', { name: 'Keep logging. Call if anything changes.' }),
    ).toBeInTheDocument();
    // The card on Today, too, says it does not replace the clinic's own instructions.
    expect(
      within(
        screen.getByRole('status', { name: 'Keep logging. Call if anything changes.' }),
      ).getByText(/does not replace your clinic’s own instructions/),
    ).toBeInTheDocument();
    expect(screen.queryByText('You haven’t checked in today.')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Daily Pulse' })).toHaveAttribute(
      'href',
      '/pulse',
    );
  });

  it('starts a demo with no patient at the patient picker', async () => {
    await renderPatient('/dashboard');
    expect(await screen.findByRole('heading', { name: 'Daily Pulse' })).toBeInTheDocument();
    const order = headings();
    const picker = order.findIndex((h) => h?.includes('synthetic patient'));
    expect(picker).toBeGreaterThanOrEqual(0);
    expect(picker).toBeLessThan(order.indexOf('Daily Pulse'));
  });
});
