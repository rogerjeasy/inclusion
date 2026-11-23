// Hearth content-free push: runs on every ping a device writes when it raises a circle alert, and
// sends the circle's other devices one generic notification ("Inclusion has an update"). It logs
// counts and an outcome code only: never a circle id, slot or token. Deterministic; no AI.
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { adminApp, db } from './admin.js';
import { runHearthPing } from './push/run.js';

export const hearthPing = onDocumentCreated(
  {
    document: 'circles/{circleId}/hearthPing/{pingId}',
    memory: '256MiB',
    maxInstances: 5,
    retry: false,
  },
  async (event) => {
    const r = await runHearthPing(
      db(),
      getMessaging(adminApp()),
      event.params.circleId,
      event.params.pingId,
      event.data?.data(),
    );
    logger.info('hearth_ping', r);
  },
);
