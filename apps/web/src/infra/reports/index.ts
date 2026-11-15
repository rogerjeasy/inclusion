// Report a problem (OPS-02): public trial data only. The report names a trial and a category; the
// security rules accept nothing else (problemReports), so nothing about the patient can be sent.
import type { FirebaseApp } from 'firebase/app';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import type { LedgerPort, ReportsPort } from '../../application';
import { firestore } from '../bundle/firestoreTrials';

export function createFirestoreReports(app: FirebaseApp, ledger: LedgerPort): ReportsPort {
  return {
    async send(r) {
      const doc = {
        nctId: r.nctId,
        category: r.category,
        ...(r.comment && r.comment.trim() !== '' && { comment: r.comment.trim().slice(0, 500) }),
        createdAt: serverTimestamp(),
      };
      await ledger.append({
        host: 'firestore.googleapis.com',
        purpose: 'PROBLEM_REPORT',
        bytesOut: JSON.stringify(doc).length,
        bytesIn: 0,
        dataClass: 'PUBLIC',
        carriesPatientData: false,
      });
      await addDoc(collection(firestore(app), 'problemReports'), doc);
    },
  };
}
