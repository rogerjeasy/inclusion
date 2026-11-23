// SMART on FHIR patient-portal adapter (REC-03): a standalone patient launch with PKCE, records read
// straight from the provider to this device, and every request written to the privacy ledger.
import { vi } from 'vitest';
import { createLedger } from '../ledger';
import { createSmartPortal, SANDBOX_ISS } from './smart';
import { bindWorkspace } from './workspaceBinding';

/** A sign-in started in workspace u1 (its tag is what connect() leaves in sessionStorage). */
function started(): string {
  bindWorkspace('u1|');
  return 'u1|';
}

const fhir = vi.hoisted(() => ({ authorize: vi.fn(), ready: vi.fn() }));
vi.mock('fhirclient/browser', () => fhir);

const TYPES = [
  'Condition',
  'Observation',
  'MedicationRequest',
  'MedicationStatement',
  'Procedure',
  'AllergyIntolerance',
  'DiagnosticReport',
  'DocumentReference',
];

const PATIENT = { resourceType: 'Patient', id: 'p1' };
const CONDITION = { resourceType: 'Condition', id: 'c1', code: { text: 'Breast cancer' } };
const OBS = [
  { resourceType: 'Observation', id: 'o1' },
  { resourceType: 'Observation', id: 'o2' },
];

function fakeClient(request: (type: string, options?: object) => Promise<unknown[]>) {
  return {
    state: { serverUrl: 'https://fhir.example-hospital.org/r4' },
    patient: { read: vi.fn(async () => PATIENT), request: vi.fn(request) },
  };
}

beforeEach(() => {
  fhir.authorize.mockReset();
  fhir.ready.mockReset();
});
afterEach(() => window.history.replaceState(null, '', '/'));

describe('SMART on FHIR portal', () => {
  it('records the sign-in redirect in the ledger, then starts a standalone PKCE launch', async () => {
    const ledger = createLedger();
    // Recorded before the browser leaves for the portal.
    fhir.authorize.mockImplementation(async () => {
      expect(await ledger.list()).toHaveLength(1);
    });
    await createSmartPortal(ledger).connect('/records', 'u1|');

    expect(fhir.authorize).toHaveBeenCalledTimes(1);
    const options = fhir.authorize.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(options).toMatchObject({
      iss: SANDBOX_ISS,
      clientId: 'inclusion-web',
      redirectUri: `${window.location.origin}/records`,
      pkceMode: 'required',
    });
    // Standalone: no EHR launch token, and read-only patient scopes.
    expect(options).not.toHaveProperty('launch');
    expect(String(options.scope).split(' ')).toEqual(
      expect.arrayContaining(['launch/patient', 'patient/*.read']),
    );
    expect(String(options.scope)).not.toMatch(/\.write|\*\.\*/);

    expect(await ledger.list()).toEqual([
      expect.objectContaining({
        host: 'launch.smarthealthit.org',
        purpose: 'RECORDS_PORTAL',
        bytesOut: 0,
        bytesIn: 0,
        dataClass: 'NONE',
        carriesPatientData: false,
      }),
    ]);
  });

  it('knows the page was opened by the portal redirect only when it has a code and a state', () => {
    const portal = createSmartPortal(createLedger());
    window.history.replaceState(null, '', '/records?code=abc&state=xyz');
    expect(portal.isReturning()).toBe(true);
    window.history.replaceState(null, '', '/records?code=abc');
    expect(portal.isReturning()).toBe(false);
    window.history.replaceState(null, '', '/records?state=xyz');
    expect(portal.isReturning()).toBe(false);
    window.history.replaceState(null, '', '/records');
    expect(portal.isReturning()).toBe(false);
  });

  it('finishes sign-in and returns the patient and their records as one JSON array', async () => {
    const client = fakeClient(async (type) =>
      type === 'Condition' ? [CONDITION] : type === 'Observation' ? OBS : [],
    );
    fhir.ready.mockResolvedValue(client);
    const text = await createSmartPortal(createLedger()).complete(started());

    expect(JSON.parse(text)).toEqual([PATIENT, CONDITION, ...OBS]);
    expect(client.patient.request.mock.calls.map((c) => c[0])).toEqual(TYPES);
    for (const call of client.patient.request.mock.calls)
      expect(call[1]).toEqual({ pageLimit: 5, flat: true });
  });

  it('still returns the other records when the server does not support one type', async () => {
    const client = fakeClient(async (type) => {
      if (type === 'DocumentReference' || type === 'MedicationStatement')
        throw new Error('Not supported');
      return type === 'Condition' ? [CONDITION] : [];
    });
    fhir.ready.mockResolvedValue(client);
    const text = await createSmartPortal(createLedger()).complete(started());
    expect(JSON.parse(text)).toEqual([PATIENT, CONDITION]);
    expect(client.patient.request).toHaveBeenCalledTimes(TYPES.length);
  });

  it('records the download in the ledger with the provider host and the bytes received', async () => {
    const ledger = createLedger();
    fhir.ready.mockResolvedValue(
      fakeClient(async (type) => (type === 'Condition' ? [CONDITION] : [])),
    );
    const text = await createSmartPortal(ledger).complete(started());
    expect(await ledger.list()).toEqual([
      expect.objectContaining({
        host: 'fhir.example-hospital.org',
        purpose: 'RECORDS_PORTAL',
        bytesOut: 0,
        bytesIn: new TextEncoder().encode(text).length,
        dataClass: 'NONE',
        carriesPatientData: false,
      }),
    ]);
  });

  it('removes the sign-in state, so a reload does not try to finish again', async () => {
    window.history.replaceState(null, '', '/records?code=abc&state=xyz');
    sessionStorage.setItem('SMART_KEY', '"xyz"');
    fhir.ready.mockResolvedValue(fakeClient(async () => []));
    const portal = createSmartPortal(createLedger());
    await portal.complete(started());
    expect(window.location.pathname).toBe('/records');
    expect(window.location.search).toBe('');
    expect(portal.isReturning()).toBe(false);
    expect(sessionStorage.getItem('SMART_KEY')).toBeNull();
  });

  it('never finishes a sign-in in another workspace than the one that started it', async () => {
    const portal = createSmartPortal(createLedger());
    await portal.connect('/records', 'u1|');
    window.history.replaceState(null, '', '/records?code=abc&state=xyz');
    sessionStorage.setItem('SMART_KEY', '"xyz"');
    // The person switched to another profile before the portal sent them back.
    await expect(portal.complete('u1|mom')).rejects.toThrow('WORKSPACE_CHANGED');
    // No token was asked for, and the sign-in is forgotten: it can't be finished later either.
    expect(fhir.ready).not.toHaveBeenCalled();
    expect(portal.isReturning()).toBe(false);
    expect(sessionStorage.getItem('SMART_KEY')).toBeNull();
    await expect(portal.complete('u1|')).rejects.toThrow('WORKSPACE_CHANGED');
    // No binding at all (another tab, storage cleared) fails closed too.
    await expect(portal.complete('')).rejects.toThrow('WORKSPACE_CHANGED');
  });
});
