variable "project_id" {
  type    = string
  default = "inclusion-2fd28"
}

variable "billing_account_id" {
  description = "Billing account to link (upgrades Firebase to Blaze). Empty = do not manage billing."
  type        = string
  default     = ""
}

variable "budget_amount" {
  description = "Monthly budget alert, in the billing account's currency (CHF). Only used with billing_account_id."
  type        = number
  default     = 5
}

variable "web_domains" {
  description = "Domains allowed for the reCAPTCHA key."
  type        = list(string)
  default     = ["localhost", "inclusion-2fd28.web.app", "inclusion-2fd28.firebaseapp.com", "inclusion-2fd28-app.web.app", "inclusion-2fd28-console.web.app"]
}

variable "enable_ttl" {
  description = "Create the Firestore TTL policy on briefs.expireAt (needs Blaze)."
  type        = bool
  default     = false
}

variable "admin_sdk_service_account" {
  type    = string
  default = "firebase-adminsdk-fbsvc@inclusion-2fd28.iam.gserviceaccount.com"
}

variable "auth_domains" {
  description = "Domains allowed to complete Firebase Auth sign-in (popups and redirects)."
  type        = list(string)
  default     = ["localhost", "inclusion-2fd28.web.app", "inclusion-2fd28.firebaseapp.com", "inclusion-2fd28-app.web.app", "inclusion-2fd28-console.web.app"]
}

variable "google_oauth_client_id" {
  description = "OAuth 2.0 web client ID for Google sign-in. Empty = Google sign-in disabled."
  type        = string
  default     = ""
}

variable "google_oauth_client_secret" {
  description = "OAuth 2.0 web client secret for Google sign-in."
  type        = string
  default     = ""
  sensitive   = true
}

variable "apple_services_id" {
  description = "Apple Services ID for Sign in with Apple. Empty = Apple sign-in disabled."
  type        = string
  default     = ""
}

variable "apple_client_secret" {
  description = "Client secret for Sign in with Apple."
  type        = string
  default     = ""
  sensitive   = true
}

variable "android_sha1_hashes" {
  description = "SHA-1 fingerprints of the Android signing certificates (lowercase hex, no colons)."
  type        = list(string)
  default     = []
}

variable "android_sha256_hashes" {
  description = "SHA-256 fingerprints of the Android signing certificates (lowercase hex, no colons): the debug key, the upload key and the Play app-signing key. Google sign-in and Play Integrity App Check (appcheck.tf) accept only apps signed with one of these."
  type        = list(string)
  default     = []
}

variable "apple_team_id" {
  description = "Apple Developer Team ID (10 characters, from Membership details in the Apple Developer account). Set on the Firebase Apple app and enables App Attest App Check (appcheck.tf). Empty keeps App Attest off; iOS debug builds use the debug token."
  type        = string
  default     = ""
  validation {
    condition     = var.apple_team_id == "" || can(regex("^[A-Z0-9]{10}$", var.apple_team_id))
    error_message = "apple_team_id is 10 upper-case letters and digits, or empty."
  }
}

variable "sms_allowed_regions" {
  description = "Regions (CLDR codes) that may receive phone sign-in codes. Keep this list short."
  type        = list(string)
  default     = ["US", "CH"]
}

variable "github_repository" {
  description = "owner/name of the GitHub repository whose main branch may deploy (Workload Identity Federation)."
  type        = string
  default     = "rogerjeasy/inclusion"
}

variable "strip_default_compute_editor" {
  description = "Remove roles/editor from the default compute and App Engine service accounts (functions run as functions-runtime; compute only builds; App Engine is unused). Also gates the deployer's actAs on them, so actAs and Editor never coexist. Keep true."
  type        = bool
  default     = true
}
