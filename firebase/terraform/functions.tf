# ---- Cloud Functions image repository (created by the first functions deploy, adopted here) ----
# Every deploy pushes a container image; without a cleanup policy they accumulate and bill.
# Keeps the two newest versions of each image and deletes anything older than a day.
resource "google_artifact_registry_repository" "gcf_artifacts" {
  project       = var.project_id
  location      = "us-central1"
  repository_id = "gcf-artifacts"
  format        = "DOCKER"
  description   = "This repository is created and used by Cloud Functions for storing function docker images."
  labels        = { "goog-managed-by" = "cloudfunctions" }

  cleanup_policy_dry_run = false
  cleanup_policies {
    id     = "keep-two-newest"
    action = "KEEP"
    most_recent_versions {
      keep_count = 2
    }
  }
  cleanup_policies {
    id     = "delete-older-than-1d"
    action = "DELETE"
    condition {
      tag_state  = "ANY"
      older_than = "86400s"
    }
  }

  depends_on = [google_project_service.apis]
}

# ---- Trial bundles (buildBundle writes, serveBundle reads; architecture §7.1, ADR-03) ----
# Private: clients download through the Hosting rewrite /bundles/** (serveBundle), never directly.
resource "google_storage_bucket" "bundles" {
  name                        = "${var.project_id}-bundles"
  project                     = var.project_id
  location                    = "US"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  versioning {
    enabled = false
  }
  # Bundle versions are immutable; keep 90 days of them for rollback (repoint the manifest).
  lifecycle_rule {
    condition {
      age            = 90
      matches_suffix = [".bundle"]
    }
    action {
      type = "Delete"
    }
  }
  depends_on = [google_project_service.apis]
}

# buildBundle writes bundles; serveBundle reads them. Only the functions' runtime identity.
resource "google_storage_bucket_iam_member" "bundles_functions" {
  bucket = google_storage_bucket.bundles.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.functions_runtime.email}"
}

# ---- Runtime identity of every Cloud Function (functions/src/options.ts) ----
# Least privilege instead of the default compute service account, which holds roles/editor:
# whoever can deploy code that runs as this account gets exactly these permissions, no more.
resource "google_service_account" "functions_runtime" {
  project      = var.project_id
  account_id   = "functions-runtime"
  display_name = "Cloud Functions runtime (trial pipeline)"
}

resource "google_project_iam_member" "functions_runtime" {
  for_each = toset([
    "roles/datastore.user",               # registry, queue, candidates, trials, review queue, bundles
    "roles/firebasecloudmessaging.admin", # content-free bundle ping to the topic
    "roles/logging.logWriter",
    "roles/eventarc.eventReceiver", # Firestore trigger (validateCompiled)
    "roles/run.invoker",            # Scheduler and Eventarc invoke the functions as this account
    # Reads the published template for the gate thresholds and the drift switch (config.ts).
    "roles/cloudconfig.viewer", # Firebase Remote Config Viewer
  ])
  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.functions_runtime.email}"
}

# ---- Default compute service account: builds only ----
# Cloud Build builds 2nd-gen functions as this account. Its project-wide Editor role is removed
# (strip_default_compute_editor, default true); functions run as functions-runtime instead.
locals {
  compute_sa = "${google_project.this.number}-compute@developer.gserviceaccount.com"
}

resource "google_project_iam_member" "compute_build" {
  for_each = toset([
    "roles/cloudbuild.builds.builder",
    "roles/artifactregistry.writer",
    "roles/logging.logWriter",
  ])
  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${local.compute_sa}"
}

resource "google_project_iam_member_remove" "compute_editor" {
  count   = var.strip_default_compute_editor ? 1 : 0
  project = var.project_id
  role    = "roles/editor"
  member  = "serviceAccount:${local.compute_sa}"
}

# ---- App Engine default service account: unused, no roles ----
# Nothing runs as it (functions use functions-runtime), but the Firebase CLI refuses to deploy
# functions unless the deployer can act as it. Removing its Editor role makes that grant harmless.
locals {
  appengine_sa = "${var.project_id}@appspot.gserviceaccount.com"
}

resource "google_project_iam_member_remove" "appengine_editor" {
  count   = var.strip_default_compute_editor ? 1 : 0
  project = var.project_id
  role    = "roles/editor"
  member  = "serviceAccount:${local.appengine_sa}"
  # Project IAM edits are read-modify-write: two at once fail with 409 (concurrent policy changes).
  depends_on = [google_project_iam_member_remove.compute_editor]
}
