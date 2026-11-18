// PRV-04: the Airplane Challenge as a real flow. It refuses to start while the network answers,
// runs the screening once the device is offline, and shows the ledger's proof.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { airplaneProof, PATIENT_KEY, type LedgerEntry, type PatientState } from '../../application';
import { BREAST_FACTS } from '../../test/fakeFacts';
import { renderPatient } from '../../test/renderPatient';

const challenge = async () =>
  (await screen.findByRole('heading', { name: 'Airplane Challenge' })).closest(
    'section',
  ) as HTMLElement;

describe('Airplane Challenge', () => {
  it('asks for airplane mode while the network still answers', async () => {
    const probe = vi.fn(async () => true);
    await renderPatient('/privacy', {
      state: { facts: BREAST_FACTS },
      patient: { connectivity: { online: () => true, probe, subscribe: () => () => undefined } },
    });
    const box = await challenge();
    expect(within(box).getByText('This device is online right now.')).toBeInTheDocument();
    fireEvent.click(within(box).getByRole('button', { name: 'Start the challenge' }));
    expect(await within(box).findByText(/You’re still online/)).toBeInTheDocument();
    expect(probe).toHaveBeenCalled();
    expect(within(box).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('offline, screens every trial and shows that no request carried your data', async () => {
    const { patient } = await renderPatient('/privacy', {
      uid: 'u1',
      state: { facts: BREAST_FACTS },
      patient: {
        connectivity: {
          online: () => false,
          probe: vi.fn(async () => false),
          subscribe: () => () => undefined,
        },
      },
    });
    const box = await challenge();
    expect(within(box).getByText('This device is offline.')).toBeInTheDocument();
    fireEvent.click(within(box).getByRole('button', { name: 'Start the challenge' }));
    expect(
      await within(box).findByText('Done with no internet: 3 trials checked on this device.'),
    ).toBeInTheDocument();
    expect(within(box).getByText('0 requests carrying your data')).toBeInTheDocument();
    await waitFor(async () =>
      expect(
        (await patient.port.openVault('u1').get<PatientState>(PATIENT_KEY))?.airplaneOffered,
      ).toBe(true),
    );
  });

  it('is offered from the dashboard the first time', async () => {
    await renderPatient('/dashboard', { state: { facts: BREAST_FACTS } });
    expect(await screen.findByRole('link', { name: 'Start the challenge' })).toHaveAttribute(
      'href',
      '/privacy#air-title',
    );
  });
});

describe('airplane proof', () => {
  const e = (id: string, over: Partial<LedgerEntry>): LedgerEntry => ({
    id,
    at: '2026-11-15T10:00:00Z',
    host: 'this device',
    purpose: 'MODEL_ON_DEVICE',
    bytesOut: 0,
    bytesIn: 0,
    dataClass: 'NONE',
    carriesPatientData: false,
    ...over,
  });

  it('counts only what happened during the challenge', () => {
    const before = [e('a', { carriesPatientData: true, host: 'cloud' })];
    const after = [
      ...before,
      e('b', {}),
      e('c', {}),
      e('d', { host: 'firebaseremoteconfig.googleapis.com', purpose: 'REMOTE_CONFIG' }),
    ];
    expect(airplaneProof(before, after, 12)).toEqual({
      trials: 12,
      onDevice: 2,
      patientData: 0,
      network: 1,
    });
  });
});
