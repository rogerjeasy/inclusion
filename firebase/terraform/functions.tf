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
