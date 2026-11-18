import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { TrialsSync } from '../../application';
import { fakeAuth } from '../../test/fakeAuth';
import { fakePreferences } from '../../test/fakePreferences';
import { fakeShowcase } from '../../test/fakeShowcase';
import { READY, fakeTrials } from '../../test/fakeTrials';
import { fakeUpdates } from '../../test/fakeUpdates';
import { fakeConfig } from '../../test/fakeConfig';
import { fakePatient } from '../../test/fakePatient';
import { AppRoutes } from '../App';

function dashboard(result: TrialsSync) {
  const trials = fakeTrials(result);
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <AppRoutes
        services={{
          auth: fakeAuth({ status: 'demo', uid: 'demo-1' }).port,
          updates: fakeUpdates().port,
          config: fakeConfig().port,
          preferences: fakePreferences().port,
          showcase: fakeShowcase().port,
          trials: trials.port,
          patient: fakePatient().port,
        }}
      />
    </MemoryRouter>,
  );
  return trials;
}

describe('trial list status on the dashboard', () => {
  it('syncs the bundle and says how many studies are ready, with the list version', async () => {
    const trials = dashboard(READY);
    expect(
      await screen.findByText('1,142 studies are ready to check on this device.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/List 3, updated .*2026/)).toBeInTheDocument();
    expect(trials.port.sync).toHaveBeenCalledTimes(1);
  });

  it('warns when the list is more than 3 weeks old', async () => {
    dashboard({ ...READY, stale: true });
    expect(await screen.findByText(/more than 3 weeks old/)).toBeInTheDocument();
  });

  it('explains plainly when the list could not be downloaded or checked', async () => {
    dashboard({ status: 'unavailable', reason: 'offline' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your connection');
  });

  it('says the list is not published yet without blaming the connection', async () => {
    dashboard({ status: 'unavailable', reason: 'notPublished' });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('isn’t published yet');
    expect(alert).not.toHaveTextContent('connection');
  });

  it('asks for an app update when the list needs a newer schema', async () => {
    dashboard({ status: 'unavailable', reason: 'schema' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Update the app');
  });
});
