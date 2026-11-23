// The results re-pull's sign-in finishes only in the workspace that started it (a profile switch,
// a new demo or another account in between means nothing is asked for and nothing is read).
import { vi } from 'vitest';
import { createEgress } from '../egress';
import { createLedger } from '../ledger';
import { createResultsPortal } from './resultsPortal';

const fhir = vi.hoisted(() => ({ authorize: vi.fn(), ready: vi.fn(), createSmartClient: vi.fn() }));
vi.mock('fhirclient/browser', () => fhir);

beforeEach(() => {
  fhir.authorize.mockReset();
  fhir.ready.mockReset();
});
afterEach(() => window.history.replaceState(null, '', '/'));

describe('results portal sign-in', () => {
  it('asks for no token when the redirect returns to another workspace', async () => {
    const portal = createResultsPortal(createEgress(createLedger()));
    await portal.connect('/inbox', 'u1|');
    expect(fhir.authorize).toHaveBeenCalledTimes(1);
    window.history.replaceState(null, '', '/inbox?code=abc&state=xyz');
    sessionStorage.setItem('SMART_KEY', '"xyz"');
    await expect(portal.complete('u1|mom')).rejects.toThrow('WORKSPACE_CHANGED');
    expect(fhir.ready).not.toHaveBeenCalled();
    expect(portal.isReturning()).toBe(false);
    expect(sessionStorage.getItem('SMART_KEY')).toBeNull();
  });

  it('finishes in the workspace that started it', async () => {
    const portal = createResultsPortal(createEgress(createLedger()));
    await portal.connect('/inbox', 'u1|');
    fhir.ready.mockResolvedValue({
      state: { serverUrl: 'https://fhir.example-hospital.org/r4' },
      patient: { request: vi.fn(async () => []) },
    });
    const pulled = await portal.complete('u1|');
    expect(JSON.parse(pulled.resources)).toEqual([]);
    expect(fhir.ready).toHaveBeenCalledTimes(1);
  });
});
