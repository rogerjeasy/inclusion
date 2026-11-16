import { fireEvent, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { PRESSURE_CATEGORIES } from '../../application';
import { setFact } from '../../records/facts';
import { renderPatient } from '../../test/renderPatient';
import { fakeProgram } from '../../test/fakePrograms';

const pressure = (counts: Record<string, number> | null) => ({
  send: vi.fn(async () => 'SENT' as const),
  totals: vi.fn(async () => counts),
});

describe('Criteria Pressure Map page', () => {
  it('shows nothing until there are enough reports', async () => {
    await renderPatient('/pressure', { patient: { pressure: pressure({ BIOMARKER: 3 }) } });
    expect(await screen.findByText(/Not enough reports yet/)).toBeInTheDocument();
    expect(screen.getByText('Reports so far: 3')).toBeInTheDocument();
  });

  it('shows debiased estimates and hides small categories', async () => {
    const counts: Record<string, number> = {};
    for (const c of PRESSURE_CATEGORIES) counts[c] = 100;
    counts.PRIOR_TREATMENT = 700;
    await renderPatient('/pressure', { patient: { pressure: pressure(counts) } });
    expect(await screen.findByText('Treatments already had')).toBeInTheDocument();
    expect(screen.queryByText('Blood counts')).not.toBeInTheDocument();
    expect(screen.getByText(/Hidden because the numbers are too small: 9/)).toBeInTheDocument();
    expect(screen.getByText(/true only about 31% of the time/)).toBeInTheDocument();
  });

  it('says so when the totals cannot be loaded', async () => {
    await renderPatient('/pressure', { patient: { pressure: pressure(null) } });
    expect(await screen.findByText(/can’t be loaded right now/)).toBeInTheDocument();
  });
});

describe('Pressure Map opt-in', () => {
  it('is never offered in the demo', async () => {
    await renderPatient('/privacy');
    expect(await screen.findByText('The demo never shares anything.')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Share one scrambled word/)).not.toBeInTheDocument();
  });

  it('sends one randomized category after a screening, only once opted in', async () => {
    const p = pressure({});
    const at = '2026-11-15T10:00:00Z';
    // ECOG 3 fails "ECOG 0-1" in every fake trial: the top blocker is performance status.
    let facts = setFact({}, 'primary_cancer', { value: 'BREAST' }, 'PATIENT', at);
    facts = setFact(facts, 'ecog', { value: 3, observedAt: '2026-11-10' }, 'PATIENT', at);
    await renderPatient('/privacy', {
      account: true,
      uid: 'u1',
      state: { facts },
      programs: [fakeProgram('NCT90000001')],
      patient: { pressure: p },
    });
    fireEvent.click(await screen.findByLabelText('Share one scrambled word after a check'));
    fireEvent.click(screen.getByRole('link', { name: 'Results' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Check trials now' }));
    // random() is 0 in the fakes: randomized response keeps the true category.
    await waitFor(() => expect(p.send).toHaveBeenCalledWith('PERFORMANCE_STATUS'));
    expect(p.send).toHaveBeenCalledTimes(1);
  });
});
