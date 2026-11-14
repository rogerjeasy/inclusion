# ---- Continuous deployment from GitHub Actions (keyless) ----
# GitHub's OIDC token is exchanged for short-lived credentials of a dedicated deployer service
# account through Workload Identity Federation: no JSON key exists anywhere. Only workflows of
# var.github_repository running on refs/heads/main can use it.
#
# The deployer ships application code only: both Hosting sites and Cloud Functions. Infrastructure
# (rules, Remote Config, IAM, this file) stays a reviewed `terraform apply` from a person.

resource "google_iam_workload_identity_pool" "github" {
  project                   = var.project_id
  workload_identity_pool_id = "github"
  display_name              = "GitHub Actions"
  depends_on                = [google_project_service.apis]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-actions"
  display_name                       = "GitHub Actions OIDC"
  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
    "attribute.ref"        = "assertion.ref"
  }
  # Rejects tokens from any other repository, and from branches other than main (forks, PRs).
  attribute_condition = "assertion.repository == '${var.github_repository}' && assertion.ref == 'refs/heads/main'"
  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account" "deployer" {
  project      = var.project_id
  account_id   = "github-deployer"
  display_name = "GitHub Actions deployer (Hosting + Functions)"
}

resource "google_service_account_iam_member" "deployer_wif" {
  service_account_id = google_service_account.deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository/${var.github_repository}"
}

# What `firebase deploy --only hosting,functions` needs for 2nd-gen functions with schedules,
# Firestore triggers and public HTTPS/callable endpoints.
resource "google_project_iam_member" "deployer" {
  for_each = toset([
    "roles/firebasehosting.admin",
    "roles/cloudfunctions.admin",
    "roles/run.admin", # sets the public invoker on HTTPS and callable functions
    "roles/cloudscheduler.admin",
    "roles/eventarc.developer",
    "roles/artifactregistry.reader",
    "roles/firebase.viewer",
    "roles/firebaseextensions.viewer",
    "roles/serviceusage.serviceUsageConsumer",
    "roles/serviceusage.serviceUsageViewer",
  ])
  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.deployer.email}"
}

# Functions run as the default compute service account; deploying them means acting as it.
resource "google_service_account_iam_member" "deployer_act_as_runtime" {
  service_account_id = "projects/${var.project_id}/serviceAccounts/${google_project.this.number}-compute@developer.gserviceaccount.com"
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

output "github_workload_identity_provider" {
  value = google_iam_workload_identity_pool_provider.github.name
}

output "github_deployer_service_account" {
  value = google_service_account.deployer.email
}
