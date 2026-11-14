// Options for every function, set before any is defined (index.ts imports this first).
// Every function runs as the least-privilege functions-runtime account (firebase/terraform/
// functions.tf), never the default compute account. "name@" is the Firebase CLI's shorthand for
// name@<project>.iam.gserviceaccount.com.
import { setGlobalOptions } from 'firebase-functions/v2';

export const RUNTIME_SERVICE_ACCOUNT = 'functions-runtime@';

setGlobalOptions({ serviceAccount: RUNTIME_SERVICE_ACCOUNT, region: 'us-central1' });
