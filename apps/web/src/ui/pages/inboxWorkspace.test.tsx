// Results Before the Call never writes into the wrong workspace: a delivery still being read on the
// device when the person switches to another profile is dropped, not saved into the new vault.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import {
  PATIENT_KEY,
  PROFILES_KEY,
  type DeviceModelPort,
  type PatientState,
} from '../../application';
import { renderPatient } from '../../test/renderPatient';

const b64 = (s: string) => btoa(s);

const FILE = JSON.stringify({
  resourceType: 'Bundle',
  type: 'collection',
  entry: [
    {
      resource: {
        resourceType: 'DiagnosticReport',
        id: 'ct-1',
        status: 'final',
        code: { coding: [{ system: 'http://loinc.org', code: '18748-4' }], text: 'CT chest' },
        effectiveDateTime: '2026-11-19',
        // No section headers: the on-device model is asked to read it.
        presentedForm: [
          { contentType: 'text/plain', data: b64('The lungs show a new 4 mm nodule.') },
        ],
      },
    },
  ],
});

describe('results inbox and workspaces', () => {
  it('drops a delivery when the workspace changes while the device model reads it', async () => {
    let release: (reply: string) => void = () => undefined;
    let called = false;
    const device: DeviceModelPort = {
      availability: async () => 'available',
      download: async () => 'available',
      readText: () =>
        new Promise<string>((r) => {
          called = true;
          release = r;
        }),
      readImage: async () => '{}',
    };
    const { patient } = await renderPatient('/new-results', {
      account: true,
      uid: 'u1',
      patient: { device },
      seed: {
        [PROFILES_KEY]: {
          v: 1,
          list: [{ id: 'mom00001', label: 'Mom', createdAt: '2026-11-01T00:00:00Z' }],
          active: null,
        },
      },
    });
    await screen.findByRole('heading', { name: 'Where new results come from' });
    const input = document.querySelector('input[type=file]:not([capture])') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File([FILE], 'records.json', { type: 'application/json' })] },
    });
    // The model is reading the report; the person opens Mom's workspace meanwhile.
    await waitFor(() => expect(called).toBe(true));
    fireEvent.change(await screen.findByLabelText('Whose workspace'), {
      target: { value: 'mom00001' },
    });
    await screen.findByText('You’re looking at Mom’s workspace.');
    release(JSON.stringify({ impression: ['The lungs show a new 4 mm nodule.'], comparison: [] }));
    await new Promise((r) => setTimeout(r, 50));

    const mom = (await patient.port.openVault('u1.p.mom00001').get(PATIENT_KEY)) as
      PatientState | undefined;
    const own = (await patient.port.openVault('u1').get(PATIENT_KEY)) as PatientState | undefined;
    expect(mom?.results?.deliveries ?? []).toEqual([]);
    expect(own?.results?.deliveries ?? []).toEqual([]);
    expect(screen.queryByText('New results arrived. They are below.')).toBeNull();
  });
});
