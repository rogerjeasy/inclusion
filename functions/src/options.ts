// Options for every function, set before any is defined (index.ts imports this first).
// Every function runs as the least-privilege functions-runtime account (firebase/terraform/
// functions.tf), never the default compute account. The full address, not the CLI's "name@"
// shorthand: firebase-tools expands the shorthand for functions but passes it unexpanded to Cloud
// Scheduler as the jobs' OIDC identity, which rejects it (400 invalid argument).
import { setGlobalOptions } from 'firebase-functions/v2';

export const RUNTIME_SERVICE_ACCOUNT = 'functions-runtime@inclusion-2fd28.iam.gserviceaccount.com';
/**
 * buildBundle's own identity: the only account allowed to sign with the bundle-manifest KMS key
 * (firebase/terraform/signing.tf). No other function runs as it.
 */
export const BUNDLE_BUILDER_SERVICE_ACCOUNT =
  'bundle-builder@inclusion-2fd28.iam.gserviceaccount.com';

setGlobalOptions({ serviceAccount: RUNTIME_SERVICE_ACCOUNT, region: 'us-central1' });
