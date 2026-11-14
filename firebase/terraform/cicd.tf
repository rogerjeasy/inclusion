# ---- Continuous deployment from GitHub Actions (keyless) ----
# GitHub's OIDC token is exchanged for short-lived credentials of a dedicated deployer service
# account through Workload Identity Federation: no JSON key exists anywhere. Only workflows of
# var.github_repository running on refs/heads/main can use it.
#
# The deployer ships application code only: both Hosting sites and Cloud Functions. Infrastructure
# (rules, Remote Config, IAM, this file) stays a reviewed `terraform apply` from a person. Code it
# deploys runs as functions-runtime (functions.tf), so it cannot reach further than that account.
# `roles/run.admin` is for setting the public invoker on HTTPS/callable services; with actAs limited
# to least-privilege accounts it grants no wider identity.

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

# Deploying a function means acting as the account it runs as (functions-runtime, least
# privilege) and the account Cloud Build builds it with (the default compute account, build-only
# once strip_default_compute_editor is true). Nothing grants actAs on an account with Editor.
resource "google_service_account_iam_member" "deployer_act_as_runtime" {
  service_account_id = google_service_account.functions_runtime.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

# Granted only while the compute account is build-only: actAs on it must never coexist with its
# roles/editor, or a deploy could run code with project-wide Editor. Off => deploys fail closed.
resource "google_service_account_iam_member" "deployer_act_as_build" {
  count              = var.strip_default_compute_editor ? 1 : 0
  service_account_id = "projects/${var.project_id}/serviceAccounts/${local.compute_sa}"
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
  # Grant only after Editor is gone: if the removal fails, this is never created (fail closed).
  depends_on = [google_project_iam_member_remove.compute_editor]
}

# The Firebase CLI checks actAs on the App Engine default account before any functions deploy,
# though nothing runs as it. Same rule: only while that account has no Editor role.
resource "google_service_account_iam_member" "deployer_act_as_appengine" {
  count              = var.strip_default_compute_editor ? 1 : 0
  service_account_id = "projects/${var.project_id}/serviceAccounts/${local.appengine_sa}"
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
  # Grant only after Editor is gone: if the removal fails, this is never created (fail closed).
  depends_on = [google_project_iam_member_remove.appengine_editor]
}

output "github_workload_identity_provider" {
  value = google_iam_workload_identity_pool_provider.github.name
}

output "github_deployer_service_account" {
  value = google_service_account.deployer.email
}
