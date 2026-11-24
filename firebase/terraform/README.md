# Infrastructure (Terraform)

All cloud resources for `inclusion-2fd28` are created, changed and deleted here. Nothing is done by hand in a console.
Account: the Google account that is Owner of the project (referred to below as `<owner-account>`).

## One-time auth

```sh
gcloud auth login <owner-account>
gcloud auth application-default login           # sign in as the same account
gcloud config set account <owner-account>
```

## Workflow

```sh
cd firebase/terraform
cp terraform.tfvars.example terraform.tfvars    # set billing_account_id (see: gcloud billing accounts list)
terraform init
terraform plan                                  # review; first run imports existing resources
terraform apply
```

## What is managed

APIs, GCP project + billing link (Blaze) + budget alert, Firebase project, web/Android/iOS apps, Firestore database,
Firestore security rules (from `../firestore.rules`), Hosting sites, reCAPTCHA Enterprise key, App Check, IAM for the
Admin SDK service account, the `briefs.expireAt` TTL, the App Check debug token, the state bucket, Firebase AI Logic
(Gemini Developer API config + its key, telemetry off), App Check enforcement on AI Logic (`firebaseml.googleapis.com`) and Cloud Firestore
(`firestore.googleapis.com`; Functions callables enforce it in code with `enforceAppCheck: true`),
the Gemini tooling key, Remote Config (published from `../remoteconfig.template.json`), the trial pipeline's
functions APIs, image cleanup and bundle bucket (`functions.tf`), keyless GitHub deploys (`cicd.tf`), and the
bundle manifest signing key with buildBundle's own identity (`signing.tf`).

## Signed trial bundle (TRI-11)

`signing.tf` creates the Cloud KMS key `inclusion/bundle-manifest` (ECDSA P-256, SHA-256) and the
`bundle-builder` service account that `buildBundle` runs as; it is the only member of
`roles/cloudkms.signer` on the key. Order matters: apply `signing.tf` before deploying functions
(the deploy needs the account, and `buildBundle` refuses to publish an unsigned manifest). Then put
the public key in the apps:

```sh
pnpm --filter @inclusion/functions exec tsx scripts/export-signing-key.ts --write   # updates keys.json
```

or, with gcloud only, `gcloud kms keys versions get-public-key 1 --location us-central1 --keyring inclusion
--key bundle-manifest --output-file -` and paste the PEM body (no BEGIN/END lines, no newlines) as `spki` with
`keyId` `kms-p256-v1` and `alg` `ECDSA_P256_SHA256` in `packages/conformance/signing/keys.json`.

Pre-existing resources were adopted with one-time `import` blocks, removed after the import (they live in state now).

## State

Remote, in `gs://inclusion-2fd28-tfstate/terraform/state` (versioned, private, keeps 20 old versions; managed by
`google_storage_bucket.tfstate`, `prevent_destroy`). No local state file. Changes always go through
`terraform plan -out=tfplan` then `terraform apply tfplan`.

## Not infrastructure: continuous deployment

App content (both Hosting sites and Cloud Functions code) is deployed by GitHub Actions, not by hand:
`.github/workflows/deploy.yml` runs after `ci` passes on `main`. It authenticates keylessly through
Workload Identity Federation as `github-deployer` (`cicd.tf`): only `refs/heads/main` of
`var.github_repository` can use it, and it can deploy Hosting and Functions but not change rules,
Remote Config or IAM. Those stay a reviewed `terraform apply` from a person.

Deployed functions run as `functions-runtime` (Firestore, the bundle bucket, FCM, logs; nothing
else). The default compute account only builds them: Terraform removes its `roles/editor`
(`strip_default_compute_editor`, default true), and the deployer may act as it only while that
holds, so a deploy can never run code with project-wide Editor.

Nothing to configure in GitHub: the workflow names the provider and the deployer directly (they
are identifiers, not secrets) and fetches the public web config from Firebase at deploy time. After
`terraform apply` has created the pool and the deployer, every green CI run on `main` deploys;
`gh workflow run deploy` redeploys `main` by hand.
