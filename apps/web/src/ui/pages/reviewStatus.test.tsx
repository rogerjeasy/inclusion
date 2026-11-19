// OPS-01/OPS-02: a trial whose compiled rules wait for a reviewer says so on its page.
import { screen } from '@testing-library/react';
import { BREAST_FACTS } from '../../test/fakeFacts';
import { fakeProgram } from '../../test/fakePrograms';
import { renderPatient } from '../../test/renderPatient';

describe('review status on the trial page', () => {
  it('says when a reviewer is still checking the rules', async () => {
    await renderPatient('/trials/NCT90000041', {
      programs: [fakeProgram('NCT90000041', { review: { status: 'NEEDS_REVIEW' } })],
      state: { facts: BREAST_FACTS },
    });
    expect(
      await screen.findByText('A reviewer is checking this study’s rules.'),
    ).toBeInTheDocument();
  });

  it('says nothing for a reviewed or auto-accepted trial', async () => {
    await renderPatient('/trials/NCT90000042', {
      programs: [fakeProgram('NCT90000042', { review: { status: 'REVIEWED' } })],
      state: { facts: BREAST_FACTS },
    });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByText('A reviewer is checking this study’s rules.')).toBeNull();
  });
});
