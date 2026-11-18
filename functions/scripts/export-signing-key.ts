// Adds the bundle-manifest signing key's PUBLIC key to packages/conformance/signing/keys.json
// (TRI-11). Reads only the public key from Cloud KMS; the private key never leaves KMS.
//
//   gcloud auth application-default login   # an account with cloudkms.cryptoKeyVersions.viewPublicKey
//   pnpm --filter @inclusion/functions exec tsx scripts/export-signing-key.ts [version] [--write]
//
// Without --write it prints the new keys.json; with --write it updates the file in place. Then
// regenerate the apps' copies the way the other conformance files are, and ship the apps BEFORE
// buildBundle signs with a new version (SIGNING_KEY_VERSION in src/bundle/sign.ts).
// The same with gcloud alone (PEM; drop the BEGIN/END lines and the newlines to get "spki"):
//   gcloud kms keys versions get-public-key 1 --project inclusion-2fd28 --location us-central1 \
//     --keyring inclusion --key bundle-manifest --output-file -
import { readFileSync, writeFileSync } from 'node:fs';
import { applicationDefault } from 'firebase-admin/app';
import {
  keyEntryFromPem,
  keyVersionName,
  mergeKeys,
  SIGNING_KEY_VERSION,
  type PublishedKey,
} from '../src/bundle/sign.ts';

const args = process.argv.slice(2);
const write = args.includes('--write');
const project = process.env.PROJECT ?? 'inclusion-2fd28';
const version = Number(args.find((a) => a !== '--write') ?? SIGNING_KEY_VERSION);
if (!Number.isInteger(version) || version < 1) {
  throw new Error('usage: export-signing-key.ts [version] [--write]');
}
const name = keyVersionName(project, version);

const { access_token } = await applicationDefault().getAccessToken();
const res = await fetch(`https://cloudkms.googleapis.com/v1/${name}/publicKey`, {
  headers: { Authorization: `Bearer ${access_token}` },
});
if (!res.ok) throw new Error(`KMS getPublicKey failed: HTTP ${res.status}`);
const body = (await res.json()) as { pem?: string; algorithm?: string };
if (body.algorithm !== 'EC_SIGN_P256_SHA256' || typeof body.pem !== 'string') {
  throw new Error(`unexpected key algorithm: ${String(body.algorithm)}`);
}

const keysPath = new URL('../../packages/conformance/signing/keys.json', import.meta.url);
const current = JSON.parse(readFileSync(keysPath, 'utf8')) as { keys: PublishedKey[] };
const next = `${JSON.stringify(mergeKeys(current, keyEntryFromPem(name, body.pem)), null, 2)}\n`;
if (write) {
  writeFileSync(keysPath, next);
  console.error(`keys.json now trusts kms-p256-v${version}`);
} else {
  process.stdout.write(next);
}
