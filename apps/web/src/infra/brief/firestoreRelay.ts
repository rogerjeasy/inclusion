// Brief relay over Firestore (architecture §7.2, CARE-02/03). The patient's device writes
// briefs/{id} = { ct, iv, v, createdAt, expireAt }; the clinician's browser reads it by id and adds
// briefs/{id}/answers/{a} = { ct, iv, createdAt }. The id is 128 random bits (the capability), the
// key is in the #fragment. The id is bound into each ciphertext (AES-GCM associated data), so a
// ciphertext can't be replayed under another brief. The security rules validate shapes and expiry,
// and accept writes only from a signed-in user: the patient is (an account or a demo), and the
// clinician's reply goes through a throwaway anonymous user of the viewer's own app (ViewerSession).
import type { FirebaseApp } from 'firebase/app';
import {
  addDoc,
  Bytes,
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import type { BriefRelayPort, LedgerPort, OpenBriefError } from '../../application';
import { firestore } from '../bundle/firestoreTrials';
import type { ViewerSession } from '../firebase/auth';
import { importKey, newKey, randomId, seal, unseal } from './sealing';

const HOST = 'firestore.googleapis.com';

/** Firestore Bytes → a Uint8Array over a plain ArrayBuffer (what Web Crypto accepts). */
const bytesOf = (b: Bytes): Uint8Array<ArrayBuffer> => new Uint8Array(b.toUint8Array());

export function createFirestoreRelay(
  app: FirebaseApp,
  ledger: LedgerPort,
  viewer: ViewerSession,
): BriefRelayPort {
  // One Firestore instance with the persistent cache (initialized by the bundle manager).
  const db = () => firestore(app);
  return {
    async share(brief, ttlDays) {
      const id = randomId();
      const { key, raw } = await newKey();
      const { ct, iv } = await seal(key, brief, `brief:${id}`);
      const expires = new Date(Date.now() + ttlDays * 86_400_000 - 60_000);
      await ledger.append({
        host: HOST,
        purpose: 'BRIEF_UPLOAD',
        bytesOut: ct.byteLength + 12,
        bytesIn: 0,
        dataClass: 'ENCRYPTED',
        carriesPatientData: true,
      });
      await setDoc(doc(db(), 'briefs', id), {
        ct: Bytes.fromUint8Array(ct),
        iv: Bytes.fromUint8Array(iv),
        v: 1,
        createdAt: serverTimestamp(),
        expireAt: Timestamp.fromDate(expires),
      });
      return { id, key: raw, expiresAt: expires.toISOString() };
    },

    async answers({ id, key }) {
      const k = await importKey(key);
      const snap = await getDocs(collection(db(), 'briefs', id, 'answers'));
      const out: unknown[] = [];
      let bytes = 0;
      for (const d of snap.docs) {
        const data = d.data() as { ct?: Bytes; iv?: Bytes };
        if (!data.ct || !data.iv) continue;
        bytes += data.ct.toUint8Array().byteLength;
        try {
          out.push(await unseal(k, bytesOf(data.ct), bytesOf(data.iv), `answer:${id}`));
        } catch {
          // Not encrypted with this brief's key: ignore.
        }
      }
      await ledger.append({
        host: HOST,
        purpose: 'BRIEF_ANSWERS',
        bytesOut: 0,
        bytesIn: bytes,
        dataClass: 'ENCRYPTED',
        carriesPatientData: false,
      });
      return out;
    },

    async open(id, key) {
      let k: CryptoKey;
      try {
        k = await importKey(key);
      } catch {
        return { error: 'BAD_KEY' as OpenBriefError };
      }
      let snap;
      try {
        snap = await getDoc(doc(db(), 'briefs', id));
      } catch (e) {
        const code = (e as { code?: string }).code;
        return {
          error: (code === 'permission-denied' ? 'NOT_FOUND' : 'OFFLINE') as OpenBriefError,
        };
      }
      if (!snap.exists()) return { error: 'NOT_FOUND' as OpenBriefError };
      const d = snap.data() as { ct?: Bytes; iv?: Bytes; expireAt?: Timestamp };
      if (!d.ct || !d.iv || !d.expireAt) return { error: 'NOT_FOUND' as OpenBriefError };
      // TTL deletion can lag by about a day: readers reject anything past expireAt (§7.2).
      if (d.expireAt.toMillis() <= Date.now()) return { error: 'EXPIRED' as OpenBriefError };
      try {
        const brief = await unseal(k, bytesOf(d.ct), bytesOf(d.iv), `brief:${id}`);
        return { brief, expiresAt: d.expireAt.toDate().toISOString() };
      } catch {
        return { error: 'BAD_KEY' as OpenBriefError };
      }
    },

    async reply(id, key, reply) {
      const k = await importKey(key);
      const { ct, iv } = await seal(k, reply, `answer:${id}`);
      await viewer.run((viewerApp) =>
        addDoc(collection(getFirestore(viewerApp), 'briefs', id, 'answers'), {
          ct: Bytes.fromUint8Array(ct),
          iv: Bytes.fromUint8Array(iv),
          createdAt: serverTimestamp(),
        }),
      );
    },
  };
}
