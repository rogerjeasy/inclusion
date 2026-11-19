// Browse without records (TRI-09) with no session at all: the public trial list, filtered on the
// device, each trial's public page, and a way in to check trials against your own facts.
import { fireEvent, screen } from '@testing-library/react';
import { FAKE_PROGRAMS } from '../../test/fakePrograms';
import { renderPatient } from '../../test/renderPatient';

describe('Browse every trial, signed out', () => {
  it('lists and filters every trial without a session', async () => {
    const { auth } = await renderPatient('/explore/trials', { guest: true });
    expect(await screen.findByText('Trials found: 3')).toBeInTheDocument();
    expect(auth.port.startDemo).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Cancer type'), { target: { value: 'NSCLC' } });
    expect(screen.getByText('Trials found: 1')).toBeInTheDocument();
    // No location without the workspace: distance says why, and nothing asks for a ZIP code here.
    expect(screen.getByLabelText('Distance')).toBeDisabled();
    expect(screen.getByText(/Distance needs your ZIP code/)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Check trials against your own facts' }),
    ).toBeInTheDocument();
  });

  it('opens a trial’s public page: summary, burden and sites, no checklist', async () => {
    await renderPatient('/explore/trials', { guest: true });
    fireEvent.click(await screen.findByRole('link', { name: 'Study of a vaccine' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Study of a vaccine' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What the study asks of you' })).toBeInTheDocument();
    expect(screen.getByText('Synthetic Cancer Center')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /checklist/i })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: /All trials/ }));
    expect(await screen.findByText('Trials found: 3')).toBeInTheDocument();
  });

  it('says so for a trial that is not in the list', async () => {
    await renderPatient('/explore/trials/NCT00000000', { guest: true });
    expect(await screen.findByText(/trial isn’t in|not in the/i)).toBeInTheDocument();
  });

  it('links signed-in people to their own trial pages', async () => {
    await renderPatient('/explore/trials');
    expect(await screen.findByRole('link', { name: 'Study of a vaccine' })).toHaveAttribute(
      'href',
      '/trials/NCT90000003',
    );
  });

  it('collapses a family whose members fall on different pages of the list', async () => {
    const base = FAKE_PROGRAMS[0]!;
    const family = { id: 'fam-test', label: 'Antibody–drug conjugate', size: 2 };
    // 30 trials: the two family members sort first and last, more than one page (20) apart.
    const programs = Array.from({ length: 30 }, (_, i) => ({
      ...base,
      nctId: `NCT9${String(i).padStart(7, '0')}`,
      title: `Study ${String(i).padStart(2, '0')}`,
      ...(i === 0 || i === 29 ? { family } : {}),
    }));
    await renderPatient('/explore/trials', { guest: true, programs });
    expect(await screen.findByText('Trials found: 30')).toBeInTheDocument();
    expect(screen.getByText(/Antibody–drug conjugate: 2 similar studies/)).toBeInTheDocument();
  });
});
