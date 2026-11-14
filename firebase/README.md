Firebase configuration: Firestore rules and indexes, Remote Config template, Storage rules.
The CLI requires `firebase.json` (Hosting sites, rewrites, emulators) at the repo root; it points here.

## Ownership

Terraform (`firebase/terraform`) deploys the Firestore rules (`firestore.rules`) and the `briefs.expireAt` TTL.
Do **not** run `firebase deploy --only firestore`: it would race Terraform. `firebase.json` keeps the rules path
only so the emulator can load them. `firestore.indexes.json` is a placeholder; composite indexes, when needed,
are added as `google_firestore_index` resources.
