# ---- Signed trial bundle (TRI-11, packages/conformance/signing/README.md) ----
# buildBundle signs every manifest with an ECDSA P-256 / SHA-256 key that never leaves Cloud KMS.
# The apps embed the public key (packages/conformance/signing/keys.json, exported with
# functions/scripts/export-signing-key.ts) and refuse a manifest whose signature does not verify.

resource "google_kms_key_ring" "inclusion" {
  project    = var.project_id
  name       = "inclusion"
  location   = "us-central1" # functions/src/bundle/sign.ts KMS_LOCATION
  depends_on = [google_project_service.apis]
}

resource "google_kms_crypto_key" "bundle_manifest" {
  name     = "bundle-manifest" # functions/src/bundle/sign.ts KMS_KEY
  key_ring = google_kms_key_ring.inclusion.id
  purpose  = "ASYMMETRIC_SIGN"
  version_template {
    algorithm        = "EC_SIGN_P256_SHA256"
    protection_level = "SOFTWARE"
  }
  # Every shipped app trusts this key's versions: destroying it would strand them on old bundles.
  lifecycle {
    prevent_destroy = true
  }
}

# buildBundle's own identity (functions/src/options.ts BUNDLE_BUILDER_SERVICE_ACCOUNT), so that the
# signing permission is held by exactly one function, not by every function on functions-runtime.
resource "google_service_account" "bundle_builder" {
  project      = var.project_id
  account_id   = "bundle-builder"
  display_name = "buildBundle (builds and signs the trial bundle)"
}

resource "google_project_iam_member" "bundle_builder" {
  for_each = toset([
    "roles/datastore.user",               # trials, registry, bundles, published snapshots
    "roles/firebasecloudmessaging.admin", # content-free bundle ping to the topic
    "roles/logging.logWriter",
    "roles/run.invoker", # Cloud Scheduler invokes the weekly build as this account
  ])
  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.bundle_builder.email}"
}

resource "google_storage_bucket_iam_member" "bundles_builder" {
  bucket = google_storage_bucket.bundles.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.bundle_builder.email}"
}

# Authoritative for the signer role on this key: bundle-builder is the only member, and an apply
# removes anyone added by hand. (Project Owners can still grant themselves access; nothing else can.)
resource "google_kms_crypto_key_iam_binding" "bundle_signer" {
  crypto_key_id = google_kms_crypto_key.bundle_manifest.id
  role          = "roles/cloudkms.signer"
  members       = ["serviceAccount:${google_service_account.bundle_builder.email}"]
}

# Deploying buildBundle means acting as the account it runs as.
resource "google_service_account_iam_member" "deployer_act_as_bundle_builder" {
  service_account_id = google_service_account.bundle_builder.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

output "bundle_signing_key" {
  value = google_kms_crypto_key.bundle_manifest.id
}
