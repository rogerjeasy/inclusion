#!/usr/bin/env node
// Grants or revokes the console's staff claims (`admin`, `reviewer`). Runs with your gcloud
// application-default credentials (gcloud auth application-default login); never a key file.
//
//   node functions/scripts/staff.mjs grant admin|reviewer <email>
//   node functions/scripts/staff.mjs revoke admin|reviewer <email>
//   node functions/scripts/staff.mjs show <email>
//
// The person must have signed in to the console once, so their account exists. Claims apply on
// their next token refresh (the console refreshes on load).
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const ROLES = ['admin', 'reviewer'];
const [action, roleOrEmail, maybeEmail] = process.argv.slice(2);
const email = action === 'show' ? roleOrEmail : maybeEmail;
const role = action === 'show' ? undefined : roleOrEmail;

if (
  !['grant', 'revoke', 'show'].includes(action ?? '') ||
  !email ||
  (role !== undefined && !ROLES.includes(role))
) {
  console.error('usage: staff.mjs grant|revoke admin|reviewer <email>  |  staff.mjs show <email>');
  process.exit(2);
}

initializeApp({
  credential: applicationDefault(),
  projectId: process.env.GCLOUD_PROJECT ?? 'inclusion-2fd28',
});
const auth = getAuth();
const user = await auth.getUserByEmail(email);
const claims = { ...(user.customClaims ?? {}) };
if (action !== 'show') {
  if (action === 'grant') claims[role] = true;
  else delete claims[role];
  await auth.setCustomUserClaims(user.uid, claims);
}
console.log(`${email}: ${ROLES.filter((r) => claims[r] === true).join(', ') || 'no staff claims'}`);
