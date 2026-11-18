// Remote Config controls (OPS-05) as the person sees them: a blocking update screen below the
// minimum version, and a calm "turned off" state (never an error) for each disabled feature.
import { act, screen } from '@testing-library/react';
import { renderPatient } from '../test/renderPatient';

describe('Remote Config controls', () => {
  it('blocks the app with a plain update screen below min_app_version_web', async () => {
    await renderPatient('/dashboard', { config: { settings: { minAppVersionWeb: '2.0.0' } } });
    expect(
      await screen.findByRole('heading', { name: 'Please update Inclusion' }),
    ).toBeInTheDocument();
    expect(screen.getByText('This version: 1.0.0. Needed: 2.0.0 or newer.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /welcome/i })).not.toBeInTheDocument();
  });

  it('lifts the block as soon as newer values say this version is fine', async () => {
    const { config } = await renderPatient('/privacy', {
      config: { settings: { minAppVersionWeb: '9.0' } },
    });
    expect(await screen.findByText('Please update Inclusion')).toBeInTheDocument();
    act(() => config.set({ settings: { minAppVersionWeb: '1.0.0' } }));
    expect(await screen.findByRole('heading', { name: 'Proof, not promise' })).toBeInTheDocument();
  });

  it('shows Trial Q&A as turned off, not as an error', async () => {
    await renderPatient('/trials/NCT90000001', { config: { off: ['trial_qa'] } });
    expect(await screen.findByText('This is turned off for now.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('turns off the Pressure Map opt-in', async () => {
    await renderPatient('/privacy', { config: { off: ['pressure_map'] } });
    expect(await screen.findByText('This is turned off for now.')).toBeInTheDocument();
    expect(
      screen.queryByRole('checkbox', { name: /Pressure Map|share one/i }),
    ).not.toBeInTheDocument();
  });
});
