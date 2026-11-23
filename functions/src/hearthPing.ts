// Hearth content-free push (see push/push.ts for the design). hearthPing runs on every ping a
// member's device writes when it raises a circle alert: it sends the circle's other devices one
// generic notification ("Inclusion has an update") now, or stores it as the circle's pending push
// and returns. hearthPushFlush sends pending pushes once they are due (several pings coalesce into
// one push, none is lost). hearthPushCap deletes unauthenticated registrations and keeps each
// circle's newest ones under the cap. All three log counts and outcome codes only: never a circle
// id, slot or token. Deterministic; no AI.
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { adminApp, db } from './admin.js';
import { capRegistrations, dueCircles, flushPending, runHearthPing } from './push/run.js';

const deps = () => ({ db: db(), messaging: getMessaging(adminApp()) });

export const hearthPing = onDocumentCreated(
  {
    document: 'circles/{circleId}/hearthPing/{pingId}',
    memory: '256MiB',
    maxInstances: 5,
    retry: false,
  },
  async (event) => {
    const r = await runHearthPing(
      deps(),
      event.params.circleId,
      event.params.pingId,
      event.data?.data(),
    );
    logger.info('hearth_ping', r);
  },
);

export const hearthPushFlush = onSchedule(
  { schedule: 'every 1 minutes', retryCount: 0, memory: '256MiB', maxInstances: 1 },
  async () => {
    const d = deps();
    const due = await dueCircles(d.db, Date.now());
    let sent = 0;
    for (const id of due) {
      const r = await flushPending(d, id).catch(() => undefined);
      if (r?.outcome === 'SENT') sent += 1;
    }
    if (due.length > 0) logger.info('hearth_push_flush', { due: due.length, sent });
  },
);

export const hearthPushCap = onDocumentWritten(
  {
    document: 'circles/{circleId}/hearthPush/{slot}',
    memory: '256MiB',
    maxInstances: 5,
    retry: false,
  },
  async (event) => {
    const after = event.data?.after;
    if (!after?.exists) return;
    const pruned = await capRegistrations(
      { db: db() },
      event.params.circleId,
      event.params.slot,
      after.data() ?? {},
    );
    if (pruned > 0) logger.info('hearth_push_cap', { pruned });
  },
);
