# ---- Firebase Authentication (Identity Platform) ----
# Sign-in methods: anonymous (the demo), email (password or email link), phone, Google, Apple.
# The demo needs no account: each "Try the demo" tap creates a new anonymous user, so demo
# instances never share data (firestore.rules: users/{uid} is owner-only).

resource "google_identity_platform_config" "auth" {
  provider = google
  project  = var.project_id

  # Anonymous demo users older than 30 days are deleted automatically.
  autodelete_anonymous_users = true

  authorized_domains = var.auth_domains

  sign_in {
    allow_duplicate_emails = false

    anonymous {
      enabled = true
    }

    # password_required = false allows both email + password and passwordless email links.
    email {
      enabled           = true
      password_required = false
    }

    phone_number {
      enabled = true
    }
  }

  # SMS codes go only to these regions: limits cost and SMS-pumping fraud.
  sms_region_config {
    allowlist_only {
      allowed_regions = var.sms_allowed_regions
    }
  }

  depends_on = [google_project_service.apis]
}

# Google sign-in needs an OAuth 2.0 web client (Google Cloud console → APIs & Services → Credentials;
# there is no Terraform resource for standard OAuth clients). Enabled only when both values are set.
resource "google_identity_platform_default_supported_idp_config" "google" {
  count = var.google_oauth_client_id != "" && var.google_oauth_client_secret != "" ? 1 : 0

  provider      = google
  project       = var.project_id
  idp_id        = "google.com"
  client_id     = var.google_oauth_client_id
  client_secret = var.google_oauth_client_secret
  enabled       = true

  depends_on = [google_identity_platform_config.auth]
}

# Sign in with Apple needs an Apple Developer membership (pending, see the store-launch blockers):
# a Services ID (client_id) and a client secret. The Apple OAuth code-flow settings (team ID, key ID,
# private key), which Apple requires for token revocation on account deletion, are not exposed by
# the Terraform provider. Enabled only when both values are set.
resource "google_identity_platform_default_supported_idp_config" "apple" {
  count = var.apple_services_id != "" && var.apple_client_secret != "" ? 1 : 0

  provider      = google
  project       = var.project_id
  idp_id        = "apple.com"
  client_id     = var.apple_services_id
  client_secret = var.apple_client_secret
  enabled       = true

  depends_on = [google_identity_platform_config.auth]
}
