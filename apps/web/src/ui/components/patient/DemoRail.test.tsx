// The demo rail: three steps, the next action always in reach, and "Confirm all and check trials"
// going straight to a running check.
import { fireEvent, screen, within } from '@testing-library/react';
import type { FactStore } from '../../../application';
import { fact } from '../../../test/fakeFacts';
import { renderPatient } from '../../../test/renderPatient';

const rail = () => screen.findByRole('navigation', { name: 'Demo steps' });

const UNCONFIRMED: FactStore = {
  primary_cancer: fact('primary_cancer', 'BREAST', { status: 'EXTRACTED' }),
  ecog: fact('ecog', 1, { status: 'EXTRACTED', observedAt: '2026-11-01' }),
};

describe('Demo rail', () => {
  it('starts at picking a synthetic patient', async () => {
    await renderPatient('/facts');
    const r = within(await rail());
    expect(r.getByText('Pick a synthetic patient').closest('li')).toHaveAttribute(
      'aria-current',
      'step',
    );
    expect(r.getByRole('link', { name: 'Choose a patient' })).toBeInTheDocument();
  });

  it('confirms the facts and starts the check in one tap', async () => {
    await renderPatient('/facts', { state: { sampleId: 'rosa', facts: UNCONFIRMED } });
    const r = within(await rail());
    expect(r.getByText('Pick a synthetic patient').closest('li')).toHaveTextContent('(done)');
    fireEvent.click(r.getByRole('button', { name: 'Confirm all and check trials' }));
    expect(
      await screen.findByRole('heading', { name: 'How each answer was reached' }),
    ).toBeInTheDocument();
    expect(
      within(await rail()).getByRole('link', { name: 'See what left this device' }),
    ).toBeInTheDocument();
  });

  it('is not shown outside a demo', async () => {
    await renderPatient('/facts', { account: true });
    await screen.findByRole('heading', { name: 'Check your facts' });
    expect(screen.queryByRole('navigation', { name: 'Demo steps' })).toBeNull();
  });
});
