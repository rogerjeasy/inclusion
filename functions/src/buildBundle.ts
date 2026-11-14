import { onSchedule } from 'firebase-functions/v2/scheduler';

/** Weekly (and admin-triggered): build the Firestore bundle, upload to Storage, update Remote Config + FCM ping. */
export const buildBundle = onSchedule('every monday 03:00', async () => {
  // TODO: implement
});
