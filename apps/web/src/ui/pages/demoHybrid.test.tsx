// A demo is a synthetic patient, so it starts with the private cloud backup on (device first, then
// the de-identified cloud) to show hybrid inference; the person can switch it off.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { PATIENT_KEY, type PatientState } from '../../application';
import { renderPatient } from '../../test/renderPatient';

describe('demo hybrid inference', () => {
  it('turns the cloud backup on when a demo loads its first synthetic patient', async () => {
    const { patient } = await renderPatient('/dashboard');
    fireEvent.click(await screen.findByRole('button', { name: 'Use Rosa' }));
    await waitFor(async () => {
      const s = (await patient.port.openVault('demo-1').get<PatientState>(PATIENT_KEY)) as
        | PatientState
        | undefined;
      expect(s?.sampleId).toBe('rosa');
      expect(s?.privacy).toBe('CLOUD_BACKUP');
      expect(s?.cloudConsentAt).toBeDefined();
    });
  });

  it('keeps the person’s choice when they pick another synthetic patient', async () => {
    const { patient } = await renderPatient('/dashboard', {
      state: { sampleId: 'rosa', privacy: 'DEVICE_ONLY' },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Use Mei' }));
    await waitFor(async () => {
      const s = (await patient.port.openVault('demo-1').get<PatientState>(PATIENT_KEY)) as
        | PatientState
        | undefined;
      expect(s?.sampleId).toBe('mei');
      expect(s?.privacy).toBe('DEVICE_ONLY');
    });
  });
});
