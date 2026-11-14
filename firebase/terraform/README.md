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
(Gemini Developer API config + its key, telemetry off), App Check enforcement on AI Logic (`firebaseml.googleapis.com`),
the Gemini tooling key, Remote Config (published from `../remoteconfig.template.json`), the trial pipeline's
functions APIs, image cleanup and bundle bucket (`functions.tf`), and keyless GitHub deploys (`cicd.tf`).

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
else), never as the default compute account, which holds `roles/editor` until you remove it:

1. `terraform apply`, then let one deploy run (every function moves to `functions-runtime`).
2. Set `strip_default_compute_editor = true` in `terraform.tfvars` and `terraform apply` again: the
   default compute account keeps only what Cloud Build needs to build the functions.

Nothing to configure in GitHub: the workflow names the provider and the deployer directly (they
are identifiers, not secrets) and fetches the public web config from Firebase at deploy time. After
`terraform apply` has created the pool and the deployer, every green CI run on `main` deploys;
`gh workflow run deploy` redeploys `main` by hand.
