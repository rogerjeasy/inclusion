// PRV-09: the app lock as the person sees it: turn it on, the workspace locks and opens only after
// the device checks it is them; where the device can't, a plain explanation instead.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { BREAST_FACTS } from '../../test/fakeFacts';
import { renderPatient } from '../../test/renderPatient';

const CRED = {
  credentialId: 'cred-1',
  publicKey: 'pk',
  alg: -7 as const,
  createdAt: '2026-11-15T10:00:00.000Z',
};

describe('App lock', () => {
  it('turns on with the device’s fingerprint, face or PIN, and locks on demand', async () => {
    const { patient } = await renderPatient('/privacy', { uid: 'u1', account: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on the lock' }));
    expect(await screen.findByText('The lock is on.')).toBeInTheDocument();
    expect(patient.port.lock.enroll).toHaveBeenCalledWith('Inclusion lock on this device');
    expect(await patient.port.openVault('u1').get('lock')).toMatchObject({
      credentialId: 'cred-1',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lock now' }));
    expect(await screen.findByRole('heading', { name: 'Inclusion is locked' })).toBeInTheDocument();
  });

  it('opens locked, and shows nothing until the device confirms it is the owner', async () => {
    const verify = vi.fn(async () => true);
    await renderPatient('/facts', {
      uid: 'u1',
      account: true,
      state: { facts: BREAST_FACTS },
      seed: { lock: CRED },
      patient: { lock: { support: async () => 'available', enroll: async () => CRED, verify } },
    });
    expect(await screen.findByRole('heading', { name: 'Inclusion is locked' })).toBeInTheDocument();
    expect(screen.queryByText('Primary cancer')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    await waitFor(() => expect(verify).toHaveBeenCalledWith(CRED));
    expect(await screen.findByRole('heading', { level: 1, name: /facts/i })).toBeInTheDocument();
  });

  it('explains the fallback where the device has no platform authenticator', async () => {
    await renderPatient('/privacy', {
      patient: {
        lock: {
          support: async () => 'no-platform-authenticator',
          enroll: async () => null,
          verify: async () => false,
        },
      },
    });
    expect(
      await screen.findByText(/This device has no fingerprint, face or screen-lock PIN/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Turn on the lock' })).toBeNull();
  });

  it('unlocks after a failed try, and only when the device check passes', async () => {
    let ok = false;
    const verify = vi.fn(async () => ok);
    const { patient } = await renderPatient('/privacy', {
      uid: 'u3',
      account: true,
      patient: { lock: { support: async () => 'available', enroll: async () => CRED, verify } },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on the lock' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Lock now' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Unlock' }));
    expect(await screen.findByText('That didn’t work. Try again.')).toBeInTheDocument();
    ok = true;
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Inclusion is locked' })).toBeNull(),
    );
    expect(verify).toHaveBeenCalledTimes(2);
    expect(patient).toBeDefined();
  });
});
