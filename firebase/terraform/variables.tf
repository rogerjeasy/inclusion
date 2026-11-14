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
