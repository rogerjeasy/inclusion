// Criteria Pressure Map adapter (ECO-02). Sends one category that the application already
// randomized on the device (local differential privacy), through the pressureReport callable with
// a single-use App Check token; reads the public totals. Both are recorded in the privacy ledger.
import { PRESSURE_METHOD } from '@inclusion/schema/pressure';
import type { FirebaseApp } from 'firebase/app';
import { doc, getDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import type { LedgerPort, PressurePort } from '../../application';
import { firestore } from '../bundle/firestoreTrials';

const REGION = 'us-central1';

export function createPressure(app: FirebaseApp, ledger: LedgerPort): PressurePort {
  return {
    async send(category) {
      const payload = { category, method: PRESSURE_METHOD };
      await ledger.append({
        host: `${REGION}-cloudfunctions.net`,
        purpose: 'PRESSURE_REPORT',
        bytesOut: JSON.stringify(payload).length,
        bytesIn: 0,
        dataClass: 'DEIDENTIFIED',
        carriesPatientData: true,
      });
      try {
        const call = httpsCallable(getFunctions(app, REGION), 'pressureReport', {
          limitedUseAppCheckTokens: true,
        });
        await call(payload);
        return 'SENT';
      } catch (e) {
        const code = (e as { code?: unknown }).code;
        return code === 'functions/resource-exhausted' ? 'TOO_SOON' : 'FAILED';
      }
    },
    async totals() {
      await ledger.append({
        host: 'firestore.googleapis.com',
        purpose: 'PRESSURE_MAP',
        bytesOut: 0,
        bytesIn: 0,
        dataClass: 'PUBLIC',
        carriesPatientData: false,
      });
      try {
        const snap = await getDoc(doc(firestore(app), 'pressure', PRESSURE_METHOD));
        const counts = snap.get('counts') as unknown;
        if (typeof counts !== 'object' || counts === null) return {};
        return Object.fromEntries(
          Object.entries(counts as Record<string, unknown>).filter(
            (e): e is [string, number] => typeof e[1] === 'number',
          ),
        );
      } catch {
        return null;
      }
    },
  };
}

/** Uniform in [0, 1) from the Web Crypto CSPRNG, for randomized response. */
export function secureRandom(): number {
  const [x = 0] = crypto.getRandomValues(new Uint32Array(1));
  return x / 2 ** 32;
}
