// Patient-portal connect (REC-03): SMART on FHIR standalone patient launch with PKCE. The records come
// straight from the patient's provider to this device; the only requests are to that provider, with
// the patient's own access token. The demo target is the public SMART Health IT sandbox.
import type { LedgerPort, PortalPort } from '../../application';
import { bindWorkspace, forgetSignIn, startedIn, WorkspaceChangedError } from './workspaceBinding';

export const SANDBOX_ISS = 'https://launch.smarthealthit.org/v/r4/fhir';
const CLIENT_ID = 'inclusion-web';
const SCOPE = 'launch/patient patient/*.read openid fhirUser';
const TYPES = [
  'Condition',
  'Observation',
  'MedicationRequest',
  'MedicationStatement',
  'Procedure',
  'AllergyIntolerance',
  'DiagnosticReport',
  'DocumentReference',
] as const;

export function createSmartPortal(ledger: LedgerPort): PortalPort {
  const load = () => import('fhirclient/browser');
  return {
    async connect(returnPath, workspace) {
      const FHIR = await load();
      bindWorkspace(workspace);
      await ledger.append({
        host: new URL(SANDBOX_ISS).host,
        purpose: 'RECORDS_PORTAL',
        bytesOut: 0,
        bytesIn: 0,
        dataClass: 'NONE',
        carriesPatientData: false,
      });
      await FHIR.authorize({
        iss: SANDBOX_ISS,
        clientId: CLIENT_ID,
        scope: SCOPE,
        redirectUri: `${location.origin}${returnPath}`,
        pkceMode: 'required',
      });
    },
    isReturning() {
      const q = new URLSearchParams(location.search);
      return q.has('code') && q.has('state');
    },
    async complete(workspace) {
      if (!startedIn(workspace)) {
        forgetSignIn();
        throw new WorkspaceChangedError();
      }
      const FHIR = await load();
      let host = new URL(SANDBOX_ISS).host;
      const resources: unknown[] = [];
      try {
        const client = await FHIR.ready();
        host = new URL(client.state.serverUrl).host;
        resources.push(await client.patient.read());
        for (const type of TYPES) {
          try {
            const pages = (await client.patient.request(type, {
              pageLimit: 5,
              flat: true,
            })) as unknown[];
            resources.push(...pages);
          } catch {
            // A server may not support every type; the others still count.
          }
        }
      } finally {
        // Recorded whether or not every request succeeded: a request that left is on the ledger.
        await ledger.append({
          host,
          purpose: 'RECORDS_PORTAL',
          bytesOut: 0,
          bytesIn: new TextEncoder().encode(JSON.stringify(resources)).length,
          dataClass: 'NONE',
          carriesPatientData: false,
        });
      }
      // Drop the OAuth state so a reload doesn't try to finish again.
      history.replaceState(null, '', location.pathname);
      try {
        sessionStorage.removeItem('SMART_KEY');
      } catch {
        // ignore
      }
      return JSON.stringify(resources);
    },
  };
}
