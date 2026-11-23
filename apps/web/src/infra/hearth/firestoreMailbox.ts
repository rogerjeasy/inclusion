// Hearth capability mailboxes over Firestore (PRV-14), the same pattern as the brief relay:
// circles/{128-bit id}/{box}/{doc} = { ct, iv, v, updatedAt, expireAt, rk? }. Knowing the circle id
// is the capability; the server sees ciphertext and an opaque recipient id, nothing else. Every
// write is an EncryptedPayload through the egress module (on the ledger before it leaves); every
// snapshot that brings new ciphertext is recorded at this call site.
import type { FirebaseApp } from 'firebase/app';
import {
  Bytes,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  type DocumentData,
} from 'firebase/firestore';
import type { CircleMailboxPort, LedgerPort, MailItem, SealedBox } from '../../application';
import { BOX_TTL_HOURS, type CircleBox, type Sealed } from '../../domain';
import { firestore } from '../bundle/firestoreTrials';
import type { Egress } from '../egress';

const HOST = 'firestore.googleapis.com';

const PURPOSE: Readonly<
  Record<CircleBox, 'HEARTH_SYNC' | 'HEARTH_PAIRING' | 'HEARTH_RELAY_REQUEST'>
> = {
  hearthDocs: 'HEARTH_SYNC',
  hearthKeys: 'HEARTH_SYNC',
  hearthPair: 'HEARTH_PAIRING',
  hearthInbox: 'HEARTH_RELAY_REQUEST',
};

function item(id: string, d: DocumentData): MailItem | null {
  const { ct, iv, v, rk, updatedAt } = d as {
    ct?: unknown;
    iv?: unknown;
    v?: unknown;
    rk?: unknown;
    updatedAt?: unknown;
  };
  if (!(ct instanceof Bytes) || !(iv instanceof Bytes) || typeof v !== 'number') return null;
  const box: SealedBox = { ct: ct.toUint8Array() as Sealed<Uint8Array>, iv: iv.toUint8Array() };
  return {
    id,
    box,
    v,
    ...(typeof rk === 'string' && { rk }),
    updatedAt: updatedAt instanceof Timestamp ? updatedAt.toMillis() : null,
  };
}

export function createFirestoreMailbox(
  app: FirebaseApp,
  egress: Egress,
  ledger: LedgerPort,
): CircleMailboxPort {
  const db = () => firestore(app);
  return {
    host: HOST,
    async put(circle, box, id, sealed, options) {
      // Inbox messages are judge batches (requests) or verdicts; both are derived from the patient.
      // Pairing messages carry only public keys and names.
      const purpose = options.purpose ?? PURPOSE[box];
      await egress.sendEncrypted(
        {
          kind: 'CIRCLE',
          host: HOST,
          purpose,
          ct: sealed.ct,
          iv: sealed.iv,
          // Direct-link signals carry keys, an SDP and addresses: nothing about the patient.
          carriesPatientData: box !== 'hearthPair' && purpose !== 'HEARTH_DIRECT',
          ...(options.rung !== undefined && { rung: options.rung }),
        },
        async (p) => {
          await setDoc(doc(db(), 'circles', circle, box, id), {
            ct: Bytes.fromUint8Array(p.ct),
            iv: Bytes.fromUint8Array(p.iv),
            v: options.v,
            updatedAt: serverTimestamp(),
            expireAt: Timestamp.fromMillis(Date.now() + BOX_TTL_HOURS[box] * 3_600_000 - 60_000),
            ...(options.rk !== undefined && { rk: options.rk }),
          });
        },
      );
    },
    async get(circle, box, id) {
      try {
        const snap = await getDoc(doc(db(), 'circles', circle, box, id));
        return snap.exists() ? item(snap.id, snap.data()) : null;
      } catch {
        return null;
      }
    },
    async remove(circle, box, id) {
      await deleteDoc(doc(db(), 'circles', circle, box, id)).catch(() => undefined);
    },
    watch(circle, box, rk, onItems) {
      const col = collection(db(), 'circles', circle, box);
      const q = rk === null ? col : query(col, where('rk', '==', rk));
      return onSnapshot(
        q,
        (snap) => {
          let bytes = 0;
          for (const c of snap.docChanges()) {
            if (c.type === 'removed' || c.doc.metadata.hasPendingWrites) continue;
            const ct = (c.doc.data() as { ct?: unknown }).ct;
            if (ct instanceof Bytes) bytes += ct.toUint8Array().byteLength;
          }
          if (bytes > 0 && !snap.metadata.fromCache) {
            void ledger.append({
              host: HOST,
              purpose:
                box === 'hearthInbox'
                  ? 'HEARTH_RELAY_VERDICTS'
                  : box === 'hearthPair'
                    ? 'HEARTH_PAIRING'
                    : 'HEARTH_SYNC',
              bytesOut: 0,
              bytesIn: bytes,
              dataClass: 'ENCRYPTED',
              carriesPatientData: false,
            });
          }
          onItems(
            snap.docs.map((d) => item(d.id, d.data())).filter((i): i is MailItem => i !== null),
          );
        },
        () => onItems([]),
      );
    },
  };
}
