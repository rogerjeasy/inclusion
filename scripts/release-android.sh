#!/usr/bin/env bash
# Builds the signed Android release APK and publishes it as a GitHub pre-release, so judges and
# testers can install it without Google Play.
#
#   scripts/release-android.sh             dry run: build, verify, show what would be published
#   scripts/release-android.sh --publish   create the GitHub pre-release (tag android-v<versionName>)
#
# Needs: the upload key properties in ~/.gradle/gradle.properties (README, "Android release builds"),
# apps/android/app/google-services.json, and the GitHub CLI (gh) signed in for --publish.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID="$ROOT/apps/android"
PUBLISH=false
[[ "${1:-}" == "--publish" ]] && PUBLISH=true

die() { echo "error: $*" >&2; exit 1; }
warn() { echo "warning: $*" >&2; }
# In a dry run, release blockers are reported but don't stop the preview.
block() { if $PUBLISH; then die "$*"; else warn "$* (would stop --publish)"; fi; }

cd "$ROOT"

# 1. A release must match a pushed commit on main.
[[ -z "$(git status --porcelain)" ]] || block "uncommitted changes; commit them first"
[[ "$(git branch --show-current)" == "main" ]] || block "not on main"
git fetch -q origin main
[[ "$(git rev-parse HEAD)" == "$(git rev-parse origin/main)" ]] || block "HEAD is not origin/main; push or pull first"

# 2. One release per version.
VERSION="$(sed -n 's/^ *versionName = "\(.*\)".*/\1/p' "$ANDROID/app/build.gradle.kts")"
[[ -n "$VERSION" ]] || die "versionName not found in apps/android/app/build.gradle.kts"
TAG="android-v$VERSION"
if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null || gh release view "$TAG" >/dev/null 2>&1; then
  block "$TAG already exists; raise versionName and versionCode"
fi

# 3. Signing key and Firebase config, both kept outside git.
GRADLE_PROPS="${GRADLE_USER_HOME:-$HOME/.gradle}/gradle.properties"
prop() { grep "^$1=" "$GRADLE_PROPS" 2>/dev/null | cut -d= -f2- || true; }
STORE_FILE="$(prop INCLUSION_UPLOAD_STORE_FILE)"
KEY_ALIAS="$(prop INCLUSION_UPLOAD_KEY_ALIAS)"
[[ -f "$STORE_FILE" ]] || die "upload key not found; set INCLUSION_UPLOAD_* in $GRADLE_PROPS"
[[ -f "$ANDROID/app/google-services.json" ]] ||
  die "apps/android/app/google-services.json missing; write it from: terraform output android_google_services_json_b64"

# 4. Build.
echo "Building ${TAG}…"
(cd "$ANDROID" && ./gradlew :app:assembleRelease -q)
APK="$ANDROID/app/build/outputs/apk/release/app-release.apk"
[[ -f "$APK" ]] || die "no APK at $APK"

# 5. The APK must be signed with the upload key (whose fingerprints are registered in Firebase).
SDK_DIR="${ANDROID_HOME:-$(sed -n 's/^sdk.dir=//p' "$ANDROID/local.properties" 2>/dev/null)}"
APKSIGNER="$(ls -d "$SDK_DIR"/build-tools/* 2>/dev/null | sort -V | tail -1)/apksigner"
[[ -x "$APKSIGNER" ]] || die "apksigner not found; set ANDROID_HOME or sdk.dir"
APK_SHA256="$("$APKSIGNER" verify --print-certs "$APK" | sed -n 's/.*certificate SHA-256 digest: //p' | head -1)"
export INCLUSION_KS_PASS
INCLUSION_KS_PASS="$(prop INCLUSION_UPLOAD_STORE_PASSWORD)"
KEY_SHA256="$(keytool -list -v -keystore "$STORE_FILE" -alias "$KEY_ALIAS" -storepass:env INCLUSION_KS_PASS |
  sed -n 's/.*SHA256: //p' | tr -d ':' | tr 'A-F' 'a-f')"
unset INCLUSION_KS_PASS
[[ -n "$APK_SHA256" && "$APK_SHA256" == "$KEY_SHA256" ]] ||
  die "APK is not signed with the upload key (APK: ${APK_SHA256:-unsigned})"

# 6. Stage the assets.
ASSETS="$ANDROID/app/build/release-assets"
NAME="inclusion-android-$VERSION.apk"
rm -rf "$ASSETS" && mkdir -p "$ASSETS"
cp "$APK" "$ASSETS/$NAME"
(cd "$ASSETS" && shasum -a 256 "$NAME" >"$NAME.sha256")
FILE_SHA256="$(cut -d' ' -f1 "$ASSETS/$NAME.sha256")"

NOTES="$(cat <<EOF
Test build of Inclusion for Android, for hackathon judges and testers. It is not on Google Play.

**Every patient in this app is synthetic.** Never enter real medical information.

### Install
1. On an Android 9 (or later) phone, download \`$NAME\` below.
2. Open it and allow installing from this source when Android asks.
3. Open **Inclusion**. You can try the demo without an account.

### Verify the download
- File SHA-256: \`$FILE_SHA256\`
- Signing certificate SHA-256: \`$APK_SHA256\`

Built from commit $(git rev-parse --short HEAD).
EOF
)"

echo
echo "Tag:     $TAG (pre-release, target $(git rev-parse --short HEAD))"
echo "Asset:   $ASSETS/$NAME ($(du -h "$ASSETS/$NAME" | cut -f1))"
echo "SHA-256: $FILE_SHA256"
echo "Signer:  $APK_SHA256 (matches the upload key)"

if $PUBLISH; then
  gh release create "$TAG" "$ASSETS/$NAME" "$ASSETS/$NAME.sha256" \
    --target "$(git rev-parse HEAD)" --prerelease \
    --title "Inclusion for Android $VERSION (test build)" --notes "$NOTES"
else
  echo
  echo "Dry run: nothing was published. Release notes would be:"
  echo "------------------------------------------------------------"
  echo "$NOTES"
  echo "------------------------------------------------------------"
  echo "Publish with: scripts/release-android.sh --publish"
fi
