locals {
  apis = [
    "serviceusage.googleapis.com",
    "firebase.googleapis.com",
    "firebasehosting.googleapis.com",
    "firebaserules.googleapis.com",
    "firestore.googleapis.com",
    "firebaseappcheck.googleapis.com",
    "recaptchaenterprise.googleapis.com",
    "firebasevertexai.googleapis.com", # Firebase AI Logic
    "generativelanguage.googleapis.com",
    "identitytoolkit.googleapis.com",
    "fcm.googleapis.com",
    # Hearth push: FCM registration tokens for web (VAPID) and the Installations ID behind every token.
    "fcmregistrations.googleapis.com",
    "firebaseinstallations.googleapis.com",
    "firebaseremoteconfig.googleapis.com",
    "billingbudgets.googleapis.com",
    "cloudbilling.googleapis.com",
    "storage.googleapis.com",
    "apikeys.googleapis.com",
    # Cloud Functions (2nd gen) for the trial pipeline: ingestRegistry, validateCompiled,
    # buildBundle, serveBundle. Enabled here so `firebase deploy --only functions` never has to.
    "cloudfunctions.googleapis.com",
    "run.googleapis.com",
    "cloudbuild.googleapis.com",
    "artifactregistry.googleapis.com",
    "cloudscheduler.googleapis.com",
    "eventarc.googleapis.com",
    "pubsub.googleapis.com",
    # Keyless deploys from GitHub Actions (cicd.tf).
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "sts.googleapis.com",
    # The bundle manifest signing key (signing.tf, TRI-11).
    "cloudkms.googleapis.com",
  ]
  billing_managed = var.billing_account_id != ""
}

resource "google_project_service" "apis" {
  for_each           = toset(local.apis)
  service            = each.value
  disable_on_destroy = false
}

# ---- GCP project (imported; owns the billing link) ----
resource "google_project" "this" {
  project_id = var.project_id
  name       = "inclusion"
  # null leaves the project on Spark; setting it links billing (= Blaze)
  billing_account = local.billing_managed ? var.billing_account_id : null
  labels          = { firebase = "enabled" }
  depends_on      = [google_project_service.apis]
  lifecycle {
    prevent_destroy = true
  }
}

resource "google_firebase_project" "this" {
  provider   = google-beta
  project    = var.project_id
  depends_on = [google_project_service.apis]
}

resource "google_billing_budget" "alert" {
  count           = local.billing_managed ? 1 : 0
  billing_account = var.billing_account_id
  display_name    = "inclusion monthly alert"
  budget_filter {
    projects = ["projects/${google_project.this.number}"]
  }
  amount {
    specified_amount {
      units = tostring(var.budget_amount)
    }
  }
  threshold_rules { threshold_percent = 0.5 }
  threshold_rules { threshold_percent = 0.9 }
  threshold_rules { threshold_percent = 1.0 }
  depends_on = [google_project_service.apis, google_project.this]
}

# ---- reCAPTCHA Enterprise key + App Check (web) ----
resource "google_recaptcha_enterprise_key" "web" {
  display_name = "inclusion-web"
  web_settings {
    integration_type  = "SCORE"
    allow_all_domains = false
    allowed_domains   = var.web_domains
  }
  depends_on = [google_project_service.apis, google_project.this]
}

resource "google_firebase_web_app" "web" {
  provider        = google-beta
  project         = var.project_id
  display_name    = "Inclusion Web"
  deletion_policy = "ABANDON"
  depends_on      = [google_firebase_project.this]
}

resource "google_firebase_app_check_recaptcha_enterprise_config" "web" {
  provider   = google-beta
  app_id     = google_firebase_web_app.web.app_id
  site_key   = google_recaptcha_enterprise_key.web.name
  token_ttl  = "3600s"
  depends_on = [google_project_service.apis]
}

# ---- Hosting sites (app + console) ----
resource "google_firebase_hosting_site" "app" {
  provider   = google-beta
  project    = var.project_id
  site_id    = "inclusion-2fd28-app"
  depends_on = [google_project_service.apis]
}

resource "google_firebase_hosting_site" "console" {
  provider   = google-beta
  project    = var.project_id
  site_id    = "inclusion-2fd28-console"
  depends_on = [google_project_service.apis]
}

# ---- Native apps ----
resource "google_firebase_android_app" "android" {
  provider     = google-beta
  project      = var.project_id
  display_name = "Inclusion Android"
  package_name = "app.inclusion"
  # Signing-certificate fingerprints, needed for Google sign-in on Android. Add the Play app-signing
  # key's fingerprints before release.
  sha1_hashes   = var.android_sha1_hashes
  sha256_hashes = var.android_sha256_hashes
  depends_on    = [google_project_service.apis]
}

resource "google_firebase_apple_app" "ios" {
  provider     = google-beta
  project      = var.project_id
  display_name = "Inclusion iOS"
  bundle_id    = "app.inclusion"
  # App Attest (appcheck.tf) needs the team; null leaves the app as it is until it is known.
  team_id    = var.apple_team_id == "" ? null : var.apple_team_id
  depends_on = [google_project_service.apis]
}

# ---- Admin SDK service account: roles needed to deploy rules/indexes ----
resource "google_project_iam_member" "admin_sdk" {
  for_each = toset([
    "roles/serviceusage.serviceUsageConsumer",
    "roles/firebaserules.admin",
    "roles/datastore.indexAdmin",
  ])
  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${var.admin_sdk_service_account}"
}

# ---- Firestore TTL (needs Blaze) ----
resource "google_firestore_field" "briefs_expire" {
  count      = var.enable_ttl ? 1 : 0
  project    = var.project_id
  database   = "(default)"
  collection = "briefs"
  field      = "expireAt"
  ttl_config {}
  index_config {} # disable single-field indexes; TTL only
  depends_on = [google_project_service.apis, google_project.this, google_firestore_database.default]
}

# Per-account daily call counts of routingTelemetry and impactCount (functions/src/counters.ts):
# kept only to enforce today's limit, deleted two days later.
resource "google_firestore_field" "counter_senders_expire" {
  count      = var.enable_ttl ? 1 : 0
  project    = var.project_id
  database   = "(default)"
  collection = "counterSenders"
  field      = "expireAt"
  ttl_config {}
  index_config {}
  depends_on = [google_project_service.apis, google_project.this, google_firestore_database.default]
}

# ---- Firestore database (imported) ----
resource "google_firestore_database" "default" {
  project     = var.project_id
  name        = "(default)"
  location_id = "nam5"
  type        = "FIRESTORE_NATIVE"
  depends_on  = [google_project_service.apis]
  lifecycle {
    prevent_destroy = true
  }
}

# ---- Firestore security rules (source of truth: ../firestore.rules) ----
resource "google_firebaserules_ruleset" "firestore" {
  project = var.project_id
  source {
    files {
      name    = "firestore.rules"
      content = file("${path.module}/../firestore.rules")
    }
  }
  depends_on = [google_firestore_database.default]
  lifecycle {
    create_before_destroy = true
  }
}

resource "google_firebaserules_release" "firestore" {
  project      = var.project_id
  name         = "cloud.firestore"
  ruleset_name = google_firebaserules_ruleset.firestore.name
}

# ---- Native app config files (google-services.json / GoogleService-Info.plist) ----
data "google_firebase_android_app_config" "android" {
  provider = google-beta
  app_id   = google_firebase_android_app.android.app_id
}

data "google_firebase_apple_app_config" "ios" {
  provider = google-beta
  app_id   = google_firebase_apple_app.ios.app_id
}

# ---- App Check debug token (local development only; never ship to production builds) ----
# random_uuid does not set the v4 version/variant bits, which the API validates; build a real UUID4.
resource "random_id" "appcheck_debug" {
  byte_length = 16
}

locals {
  h = random_id.appcheck_debug.hex
  appcheck_debug_token = upper(join("-", [
    substr(local.h, 0, 8),
    substr(local.h, 8, 4),
    "4${substr(local.h, 13, 3)}",
    "${substr("89ab", parseint(substr(local.h, 16, 1), 16) % 4, 1)}${substr(local.h, 17, 3)}",
    substr(local.h, 20, 12),
  ]))
}

resource "google_firebase_app_check_debug_token" "web_dev" {
  provider     = google-beta
  app_id       = google_firebase_web_app.web.app_id
  display_name = "local-dev"
  token        = local.appcheck_debug_token
  depends_on   = [google_project_service.apis]
}

# The same local-development token for the native debug builds (Android reads it from the
# git-ignored apps/web/.env.local at build time, debug builds only; release builds attest with Play
# Integrity / App Attest and never contain it).
resource "google_firebase_app_check_debug_token" "android_dev" {
  provider     = google-beta
  app_id       = google_firebase_android_app.android.app_id
  display_name = "local-dev"
  token        = local.appcheck_debug_token
  depends_on   = [google_project_service.apis]
}

resource "google_firebase_app_check_debug_token" "ios_dev" {
  provider     = google-beta
  app_id       = google_firebase_apple_app.ios.app_id
  display_name = "local-dev"
  token        = local.appcheck_debug_token
  depends_on   = [google_project_service.apis]
}

# ---- Terraform remote state bucket (versioned, private) ----
resource "google_storage_bucket" "tfstate" {
  name                        = "${var.project_id}-tfstate"
  location                    = "US"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  versioning {
    enabled = true
  }
  lifecycle_rule {
    condition {
      num_newer_versions = 20
      with_state         = "ARCHIVED"
    }
    action {
      type = "Delete"
    }
  }
  depends_on = [google_project_service.apis, google_project.this]
  lifecycle {
    prevent_destroy = true
  }
}

# ---- Gemini Developer API key (server-side tooling only: model listing, eval/) ----
# Restricted to the Generative Language API. NEVER put this key in an app: apps call Gemini only
# through Firebase AI Logic (App Check protected).
resource "google_apikeys_key" "gemini_tooling" {
  name         = "gemini-tooling"
  display_name = "Gemini API (tooling only, not for apps)"
  project      = var.project_id
  restrictions {
    api_targets {
      service = "generativelanguage.googleapis.com"
    }
  }
  depends_on = [google_project_service.apis]
}

# ---- Firebase AI Logic: Gemini Developer API backend (the "genai config") ----
# Without this, every AI Logic call fails with "Firebase AI Logic genai config not found".
# Dedicated key used only by Google's AI Logic proxy (never shipped to any client).
resource "google_apikeys_key" "ai_logic" {
  name         = "ai-logic-gemini"
  display_name = "Gemini API for Firebase AI Logic (server-side proxy only)"
  project      = var.project_id
  restrictions {
    api_targets {
      service = "generativelanguage.googleapis.com"
    }
  }
  depends_on = [google_project_service.apis]
}

resource "google_firebase_ai_logic_config" "this" {
  provider = google-beta
  project  = var.project_id
  location = "global"

  generative_language_config {
    api_key_wo         = google_apikeys_key.ai_logic.key_string
    api_key_wo_version = 1
  }

  # AI monitoring off: judge cloud-backup calls carry the de-identified summary, and the
  # architecture keeps cloud logs free of patient-derived data (§16).
  telemetry_config {
    mode = "NONE"
  }

  # The API never returns the write-only key block, which would show a diff on every plan.
  # To rotate the key: terraform apply -replace=google_apikeys_key.ai_logic -replace=google_firebase_ai_logic_config.this
  lifecycle {
    ignore_changes = [generative_language_config]
  }

  depends_on = [google_project_service.apis]
}

# ---- App Check enforcement on Firebase AI Logic (architecture §4, §7.3) ----
# Also required by Google to call Pro-class models through AI Logic
# ("To access this model, you must enforce Firebase App Check").
resource "google_firebase_app_check_service_config" "ai_logic" {
  provider         = google-beta
  project          = var.project_id
  service_id       = "firebaseml.googleapis.com" # App Check service ID that covers AI Logic (verified by rejection test)
  enforcement_mode = "ENFORCED"
  depends_on       = [google_firebase_app_check_recaptcha_enterprise_config.web]
}

# ---- App Check enforcement on Cloud Firestore (AGENTS.md §1.7, architecture §7.3) ----
# Every client that talks to Firestore attests first: the web app and the console (reCAPTCHA
# Enterprise), Android (Play Integrity, appcheck.tf) and iOS (App Attest, appcheck.tf); debug builds
# use the registered debug tokens. The Admin SDK (Cloud Functions, operator scripts) is not
# affected. Cloud Functions callables enforce App Check in code (enforceAppCheck: true).
resource "google_firebase_app_check_service_config" "firestore" {
  provider         = google-beta
  project          = var.project_id
  service_id       = "firestore.googleapis.com"
  enforcement_mode = "ENFORCED"
  depends_on = [
    google_firebase_app_check_recaptcha_enterprise_config.web,
    google_firebase_app_check_play_integrity_config.android,
    google_firebase_app_check_app_attest_config.ios,
    google_firebase_app_check_debug_token.web_dev,
    google_firebase_app_check_debug_token.android_dev,
    google_firebase_app_check_debug_token.ios_dev,
  ]
}

# ---- Remote Config (source of truth: ../remoteconfig.template.json) ----
# Terraform owns the whole template. Nothing writes Remote Config at runtime: the active bundle is
# announced by the manifest file buildBundle writes next to it (/bundles/oncology-us.json).
# The template is in the Remote Config REST format, so the same file stays valid for the CLI.
# Conditions (staged rollouts, OPS-05) are evaluated in order; conditional values name them.
locals {
  rc_template   = jsondecode(file("${path.module}/../remoteconfig.template.json"))
  rc_params     = local.rc_template.parameters
  rc_conditions = try(local.rc_template.conditions, [])
}

resource "google_firebase_remote_config_remote_config" "this" {
  project = var.project_id

  dynamic "conditions" {
    for_each = local.rc_conditions
    content {
      name       = conditions.value.name
      expression = conditions.value.expression
      tag_color  = try(conditions.value.tagColor, null)
    }
  }

  dynamic "parameters" {
    for_each = local.rc_params
    content {
      parameter_name = parameters.key
      description    = try(parameters.value.description, null)
      value_type     = try(parameters.value.valueType, "STRING")
      default_value {
        value = parameters.value.defaultValue.value
      }
      dynamic "conditional_values" {
        for_each = try(parameters.value.conditionalValues, {})
        content {
          condition_name = conditional_values.key
          value          = conditional_values.value.value
        }
      }
    }
  }

  depends_on = [google_project_service.apis]
}
