// Content-free routing telemetry (PRV-13) and anonymous impact counters (ECO-04), contract C5.
// The two callables add to aggregate counters only. Each send goes through the egress module, so
// it is a Privacy Ledger entry (public, carries no patient data) before it leaves. The payloads
// are closed enums and a rounded latency: no prompt, fact, trial ID or timestamp.
import type { FirebaseApp } from 'firebase/app';
import { getFunctions, httpsCallable } from 'firebase/functions';
import type {
  ConnectivityPort,
  CountSendResult,
  CountsPort,
  ImpactEvent,
  RoutingEvent,
} from '../../application';
import { createEgress, type Egress } from '../egress';

const REGION = 'us-central1';
const HOST = `${REGION}-cloudfunctions.net`;

/** The exact routingTelemetry payload (web). Exported for the content-free test. */
export function routingPayload(e: RoutingEvent) {
  return {
    platform: 'web' as const,
    feature: e.feature,
    route: e.route,
    availability: e.availability,
    latencyMs: Math.max(0, Math.min(600_000, Math.round(e.latencyMs))),
    fallback: e.fallback,
  };
}

async function call(
  app: FirebaseApp,
  egress: Egress,
  name: 'routingTelemetry' | 'impactCount',
  payload: object,
): Promise<CountSendResult> {
  try {
    return await egress.send(
      {
        host: HOST,
        purpose: name === 'routingTelemetry' ? 'USAGE_COUNTS' : 'IMPACT_COUNT',
        bytesOut: JSON.stringify(payload).length,
        bytesIn: 0,
        dataClass: 'PUBLIC',
        carriesPatientData: false,
      },
      async () => {
        const fn = httpsCallable(getFunctions(app, REGION), name, {
          limitedUseAppCheckTokens: true,
        });
        await fn(payload);
        return 'SENT' as const;
      },
    );
  } catch (e) {
    const code = (e as { code?: unknown }).code;
    return code === 'functions/resource-exhausted' ? 'TOO_SOON' : 'FAILED';
  }
}

export function createCounts(app: FirebaseApp, egress: Egress): CountsPort {
  return {
    routing: (e) => call(app, egress, 'routingTelemetry', routingPayload(e)),
    impact: (event: ImpactEvent) => call(app, egress, 'impactCount', { event }),
  };
}

/** The Airplane Challenge's view of the connection (PRV-04). */
export function createConnectivity(egress: Egress): ConnectivityPort {
  return {
    online: () => navigator.onLine,
    probe: () => egress.probe(),
    subscribe(listener) {
      window.addEventListener('online', listener);
      window.addEventListener('offline', listener);
      return () => {
        window.removeEventListener('online', listener);
        window.removeEventListener('offline', listener);
      };
    },
  };
}

export { createEgress };
