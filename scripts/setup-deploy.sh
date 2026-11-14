#!/usr/bin/env bash
# One-time setup for continuous deployment (.github/workflows/deploy.yml):
#   1. terraform apply creates the keyless GitHub -> Google Cloud trust (firebase/terraform/cicd.tf)
#   2. this script stores the public configuration the workflow needs as GitHub repository variables
#
#   bash scripts/setup-deploy.sh            # from the repository root
#
# Reads the public Firebase web config from apps/web/.env.local (the same values every page ships).
# Never reads or uploads VITE_APPCHECK_DEBUG_TOKEN, keys or secrets. Prints names, not values.
set -euo pipefail
cd "$(dirname "$0")/.."

env_file=apps/web/.env.local
[ -f "$env_file" ] || { echo "missing $env_file" >&2; exit 1; }
value() { grep -E "^$1=" "$env_file" | head -1 | cut -d= -f2- ; }

provider=$(terraform -chdir=firebase/terraform output -raw github_workload_identity_provider)
deployer=$(terraform -chdir=firebase/terraform output -raw github_deployer_service_account)

set_var() {
  [ -n "$2" ] || { echo "empty value for $1" >&2; exit 1; }
  gh variable set "$1" --body "$2" >/dev/null
  echo "set $1"
}

set_var GCP_WORKLOAD_IDENTITY_PROVIDER "$provider"
set_var GCP_DEPLOY_SERVICE_ACCOUNT "$deployer"
set_var FIREBASE_PROJECT_ID "$(value VITE_FIREBASE_PROJECT_ID)"
for v in VITE_FIREBASE_API_KEY VITE_FIREBASE_AUTH_DOMAIN VITE_FIREBASE_STORAGE_BUCKET \
         VITE_FIREBASE_MESSAGING_SENDER_ID VITE_FIREBASE_APP_ID VITE_RECAPTCHA_ENTERPRISE_SITE_KEY; do
  set_var "$v" "$(value "$v")"
done
echo "Done. The next green CI run on main deploys automatically; or run: gh workflow run deploy"
