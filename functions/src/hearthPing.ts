// Hearth content-free push. hearthPing runs on every ping a device writes when it raises a circle
// alert and sends the circle's other devices one generic notification ("Inclusion has an update");
// a ping that comes within the circle's gap waits for it (up to 30 s) and is sent as one coalesced
// push. hearthPushCap keeps each circle's registrations under the cap, newest first. Both log
// counts and an outcome code only: never a circle id, slot or token. Deterministic; no AI.
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { adminApp, db } from './admin.js';
import { capRegistrations, runHearthPing } from './push/run.js';

export const hearthPing = onDocumentCreated(
  {
    document: 'circles/{circleId}/hearthPing/{pingId}',
    memory: '256MiB',
    maxInstances: 5,
    // A deferred push sleeps for the rest of the circle's 30 s gap before it sends.
    timeoutSeconds: 120,
    retry: false,
  },
  async (event) => {
    const r = await runHearthPing(
      { db: db(), messaging: getMessaging(adminApp()) },
      event.params.circleId,
      event.params.pingId,
      event.data?.data(),
    );
    logger.info('hearth_ping', r);
  },
);

export const hearthPushCap = onDocumentWritten(
  { document: 'circles/{circleId}/hearthPush/{slot}', memory: '256MiB', maxInstances: 5, retry: false },
  async (event) => {
    if (!event.data?.after.exists) return;
    const pruned = await capRegistrations(db(), event.params.circleId);
    if (pruned > 0) logger.info('hearth_push_cap', { pruned });
  },
);
