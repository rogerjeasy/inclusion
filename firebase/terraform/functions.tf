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

# Cloud Functions (2nd gen) run as the default compute service account.
resource "google_storage_bucket_iam_member" "bundles_functions" {
  bucket = google_storage_bucket.bundles.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_project.this.number}-compute@developer.gserviceaccount.com"
}
