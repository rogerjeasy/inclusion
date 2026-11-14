terraform {
  required_version = ">= 1.6"

  # Remote state (bucket managed in main.tf: google_storage_bucket.tfstate). Versioned; private.
  backend "gcs" {
    bucket = "inclusion-2fd28-tfstate"
    prefix = "terraform/state"
  }

  required_providers {
    google      = { source = "hashicorp/google", version = "~> 7.0" }
    google-beta = { source = "hashicorp/google-beta", version = "~> 7.0" }
    random      = { source = "hashicorp/random", version = "~> 3.6" }
  }
}

# Auth: Application Default Credentials of an account that is Owner of the project
#   gcloud auth application-default login
provider "google" {
  project               = var.project_id
  user_project_override = true
  billing_project       = var.project_id
}

provider "google-beta" {
  project               = var.project_id
  user_project_override = true
  billing_project       = var.project_id
}
