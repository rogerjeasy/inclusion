output "recaptcha_site_key" { value = google_recaptcha_enterprise_key.web.name }
output "web_app_id" { value = google_firebase_web_app.web.app_id }
output "android_app_id" { value = google_firebase_android_app.android.app_id }
output "ios_app_id" { value = google_firebase_apple_app.ios.app_id }
output "hosting_sites" { value = [google_firebase_hosting_site.app.default_url, google_firebase_hosting_site.console.default_url] }

# Sensitive only to keep them out of CLI output; write with:
#   terraform output -raw android_google_services_json_b64 | base64 -d > ../../apps/android/app/google-services.json
output "android_google_services_json_b64" {
  value     = data.google_firebase_android_app_config.android.config_file_contents
  sensitive = true
}

output "ios_google_service_info_plist_b64" {
  value     = data.google_firebase_apple_app_config.ios.config_file_contents
  sensitive = true
}

output "appcheck_debug_token" {
  value     = local.appcheck_debug_token
  sensitive = true
}

output "tfstate_bucket" { value = google_storage_bucket.tfstate.name }

output "gemini_tooling_api_key" {
  value     = google_apikeys_key.gemini_tooling.key_string
  sensitive = true
}
