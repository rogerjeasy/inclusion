// Results Before the Call (RBC-02): re-pulling the patient portal for new results. SMART on FHIR
// standalone launch with PKCE and `offline_access`, so the portal can give a refresh token; the token
// state is handed to the application, which keeps it sealed in the vault. Every request goes through
// the egress module and is on the privacy ledger first. When the portal gives no refresh token (or it
// expired) the pull says RECONNECT and the patient signs in again. The demo target is the public SMART
// Health IT sandbox (synthetic patients).
import type { ResultsPortalPort } from '../../application';
import type { Egress } from '../egress';
import { SANDBOX_ISS } from './smart';
import { bindWorkspace, forgetSignIn, startedIn, WorkspaceChangedError } from './workspaceBinding';

const CLIENT_ID = 'inclusion-web';
const SCOPE = 'launch/patient patient/*.read openid fhirUser offline_access';
/** Only what can hold a new result: labs and reports. */
const TYPES = ['Observation', 'DiagnosticReport', 'DocumentReference'] as const;

type Client = Awaited<ReturnType<(typeof import('fhirclient/browser'))['ready']>>;

const entry = (host: string, bytesIn = 0) => ({
  host,
  purpose: 'RECORDS_PORTAL' as const,
  bytesOut: 0,
  bytesIn,
  dataClass: 'NONE' as const,
  carriesPatientData: false,
});

const hostOf = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return 'patient portal';
  }
};

async function fetchAll(client: Client): Promise<unknown[]> {
  const out: unknown[] = [];
  for (const type of TYPES) {
    try {
      const pages = (await client.patient.request(`${type}?_sort=-date`, {
        pageLimit: 3,
        flat: true,
      })) as unknown[];
      out.push(...pages);
    } catch {
      // A server may not support every type (or the sort); the others still count.
    }
  }
  return out;
}

export function createResultsPortal(egress: Egress): ResultsPortalPort {
  const load = () => import('fhirclient/browser');
  return {
    async connect(returnPath, workspace) {
      const FHIR = await load();
      bindWorkspace(workspace);
      await egress.send(entry(hostOf(SANDBOX_ISS)), () =>
        FHIR.authorize({
          iss: SANDBOX_ISS,
          clientId: CLIENT_ID,
          scope: SCOPE,
          redirectUri: `${location.origin}${returnPath}`,
          pkceMode: 'required',
        }),
      );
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
      const client = await egress.send(entry(hostOf(SANDBOX_ISS)), () => FHIR.ready());
      const host = hostOf(client.state.serverUrl);
      const resources = await egress.send(entry(host), () => fetchAll(client));
      history.replaceState(null, '', location.pathname);
      try {
        sessionStorage.removeItem('SMART_KEY');
      } catch {
        // ignore
      }
      return { resources: JSON.stringify(resources), session: client.state };
    },
    async pull(session) {
      if (typeof session !== 'object' || session === null) return 'RECONNECT';
      const FHIR = await load();
      let client: Client;
      try {
        client = FHIR.createSmartClient(session as Client['state']);
      } catch {
        return 'RECONNECT';
      }
      const host = hostOf(client.state.serverUrl);
      try {
        // Refreshes the access token with the refresh token when it has expired (one request).
        await egress.send(entry(host), () => client.refreshIfNeeded());
      } catch {
        return 'RECONNECT';
      }
      if (!client.state.tokenResponse?.access_token) return 'RECONNECT';
      const resources = await egress.send(entry(host), () => fetchAll(client));
      return { resources: JSON.stringify(resources), session: client.state };
    },
  };
}
