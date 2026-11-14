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
the Gemini tooling key, and Remote Config (published from `../remoteconfig.template.json`).

Pre-existing resources were adopted with one-time `import` blocks, removed after the import (they live in state now).

## State

Remote, in `gs://inclusion-2fd28-tfstate/terraform/state` (versioned, private, keeps 20 old versions; managed by
`google_storage_bucket.tfstate`, `prevent_destroy`). No local state file. Changes always go through
`terraform plan -out=tfplan` then `terraform apply tfplan`.

## Not infrastructure (still the Firebase CLI)

Deploying app content: Hosting files and Cloud Functions code.
