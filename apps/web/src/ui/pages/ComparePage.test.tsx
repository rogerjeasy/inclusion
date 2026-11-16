import { fireEvent, screen, within } from '@testing-library/react';
import { renderPatient } from '../../test/renderPatient';

describe('Saved and Compare', () => {
  it('explains how to save trials when none are saved', async () => {
    await renderPatient('/saved');
    expect(await screen.findByText(/No saved trials yet/)).toBeInTheDocument();
    expect(screen.getByText(/Pick at least 2 trials/)).toBeInTheDocument();
  });

  it('lists saved trials and removes one', async () => {
    await renderPatient('/saved', { state: { saved: ['NCT90000001', 'NCT90000002'] } });
    const saved = await screen.findByRole('region', { name: 'Saved trials' });
    expect(within(saved).getAllByRole('link')).toHaveLength(2);
    fireEvent.click(within(saved).getByRole('button', { name: 'Remove NCT90000001 from saved' }));
    expect(within(saved).getAllByRole('link')).toHaveLength(1);
  });

  it('puts the picked trials side by side, burden included', async () => {
    await renderPatient('/saved?ids=NCT90000001,NCT90000002', {
      state: { saved: ['NCT90000001', 'NCT90000002'] },
    });
    const table = await screen.findByRole('table', { name: 'Comparing 2 trials' });
    const placebo = within(table).getByRole('row', { name: /Placebo/ });
    expect(within(placebo).getByText('No')).toBeInTheDocument();
    expect(within(placebo).getByText('Yes')).toBeInTheDocument();
    // Not screened yet: the result row says so instead of guessing.
    expect(within(table).getAllByText('Not checked yet').length).toBeGreaterThan(0);
  });

  it('allows at most three trials', async () => {
    const programs = ['1', '2', '3', '4'].map((n) => `NCT9000000${n}`);
    const { fakeProgram } = await import('../../test/fakePrograms');
    await renderPatient('/saved', {
      state: { saved: programs },
      programs: programs.map((id) => fakeProgram(id)),
    });
    const boxes = await screen.findAllByRole('checkbox');
    expect(boxes).toHaveLength(4);
    for (const b of boxes.slice(0, 3)) fireEvent.click(b);
    expect(boxes[3]).toBeDisabled();
    expect(screen.getByText(/You picked 3/)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Comparing 3 trials' })).toBeInTheDocument();
  });
});
