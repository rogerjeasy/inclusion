# ---- App Check attestation for the native apps (OPS-06) ----
# The web app attests with reCAPTCHA Enterprise (main.tf). Release builds of the native apps attest
# with Play Integrity (Android) and App Attest (iOS); debug builds keep the registered debug token.
# Firestore, Functions (enforceAppCheck) and AI Logic (firebaseml) then accept only attested apps.

# Play Integrity checks the signing certificate: the SHA-256 fingerprints of the upload key and of
# the Play app-signing key must be in var.android_sha256_hashes (google_firebase_android_app), and
# the Play Console app must be linked to this Cloud project (Play Console > App integrity).
resource "google_firebase_app_check_play_integrity_config" "android" {
  provider   = google-beta
  project    = var.project_id
  app_id     = google_firebase_android_app.android.app_id
  token_ttl  = "3600s"
  depends_on = [google_project_service.apis]
}

# App Attest needs the Apple Developer Team ID on the Firebase Apple app (var.apple_team_id). Until
# the membership exists the iOS app keeps attesting with the debug provider only.
resource "google_firebase_app_check_app_attest_config" "ios" {
  count      = var.apple_team_id == "" ? 0 : 1
  provider   = google-beta
  project    = var.project_id
  app_id     = google_firebase_apple_app.ios.app_id
  token_ttl  = "3600s"
  depends_on = [google_project_service.apis]
}
