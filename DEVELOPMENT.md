# Development

How to build, test, run and deploy Inclusion, and how its AI costs are kept down. For the overview, start with the
[README](README.md).

## AI cost control

| Where                 | What it costs      | How it is kept down                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Demo (any platform)   | Little at runtime  | The three synthetic patients' questions are answered in advance by `eval/scripts/build-demo-pack.ts` and published at `/bundles/oncology-us-v{N}.demo.json`. Answers are keyed by question text and by the exact de-identified summary, so they survive a new trial list. A demo screens with them first; only leftover questions go to the device, then (backup on by default for synthetic patients) the cloud judge, under the AI spend cap and the Remote Config kill switch. Replies are cached in Firestore (`demoPackCache`, keyed by model and exact prompt), so a rebuild only pays for new questions. |
| Development and tests | Nothing by default | Dev and test builds can't reach the cloud judge unless `VITE_AI_LIVE=true`; unit tests use fakes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Compiling trials      | The main cost      | Only new or amended eligibility text is compiled (`sourceHash`). `compile-batch.ts` meters every call (input, prompt-cache share, output, thinking) and stops at `MAX_TOKENS` (default 2M).                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Accounts              | Only with consent  | The cloud backup runs only when the patient turned it on, and the Remote Config kill switch can stop it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

Run after each bundle build: `MAX_CALLS=600 pnpm --filter @inclusion/eval exec tsx scripts/build-demo-pack.ts` (add `--dry-run` to see how many calls it would make, at no cost).
To build the pack at no cost, let Gemini Nano answer instead: start the dev server (`pnpm dev:web`), then run
`JUDGE=device CHROME_PROFILE=<dir> pnpm --filter @inclusion/eval exec tsx scripts/build-demo-pack.ts`. It opens
Chrome with that profile on the dev-only `/demo-pack-runner.html`, which sends each question batch to the app's own
on-device judge; the pack records which model answered, and the same fail-closed validator applies.

Operator scripts (run the deployed code paths once, with operator credentials):
`eval/scripts/compile-batch.ts` (compile queued trials), `eval/scripts/requeue-review.ts` (re-queue
gate-held trials for the newest compiler), `eval/scripts/pipeline-status.ts` (queue and gate report),
`functions/scripts/revalidate.ts` (re-run the gates), `functions/scripts/build-bundle.ts` (publish a
bundle).

## Layout

| Path                   | What                                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------------- |
| `apps/web`             | React + Vite PWA, clinician viewer at `/b`, Firebase JS SDK (hybrid), fhirclient                         |
| `apps/console`         | Compiler and reviewer console (own Hosting site)                                                         |
| `apps/android`         | Kotlin + Compose: `:domain` (pure JVM), `:records`, `:infra`, `:app`                                     |
| `apps/ios`             | Swift + SwiftUI: `InclusionDomain`, `InclusionRecords`, `InclusionInfra` packages + `App/`               |
| `packages/schema`      | JSON Schemas (`facts-onc-1`, `criteria-program-1`, `predicates-1`), lookup tables, code generation       |
| `packages/conformance` | Shared vectors and fixtures that keep the three engines identical                                        |
| `functions`            | `ingestRegistry`, `validateCompiled`, `buildBundle`, `serveBundle`, `pressureReport` (TypeScript, no AI) |
| `firebase`             | Firestore rules/indexes, Remote Config template, Storage rules, rules tests                              |
| `eval`                 | Benchmarks, scripts, `RESULTS.md`                                                                        |

## Prerequisites

Node 22+ and pnpm 9, JDK 17, Android SDK (platform 37), Xcode with Swift 6.2+, `xcodegen`.

## Getting started

```sh
pnpm install
cp apps/web/.env.example apps/web/.env.local           # Firebase web config, to run the web app
cp apps/console/.env.example apps/console/.env.local   # the same, for the console
cp .env.example .env                                   # operator scripts only

pnpm dev:web                                 # web app
pnpm dev:console                             # console
pnpm test && pnpm typecheck && pnpm lint     # all JS/TS checks
pnpm schema:generate                         # regenerate types from packages/schema
pnpm emulators                               # Firestore, Functions, Hosting, Auth

# Android (needs sdk.dir in apps/android/local.properties)
cd apps/android && ./gradlew :domain:test :records:testDebugUnitTest :application:testDebugUnitTest :infra:testDebugUnitTest :app:assembleDebug

# iOS
cd apps/ios && xcodegen generate && open Inclusion.xcodeproj
for p in InclusionDomain InclusionRecords InclusionApplication InclusionInfra; do (cd $p && swift test); done
```

Firebase config files (`google-services.json`, `GoogleService-Info.plist`, `.env*`) are git-ignored.
`pnpm install && pnpm build && pnpm test` needs none of them: tests use fakes, and the build works
without a Firebase project.

### Android release builds

Release builds are signed with the upload key when these properties are set in `~/.gradle/gradle.properties`
(never in the repo): `INCLUSION_UPLOAD_STORE_FILE`, `INCLUSION_UPLOAD_STORE_PASSWORD`, `INCLUSION_UPLOAD_KEY_ALIAS`,
`INCLUSION_UPLOAD_KEY_PASSWORD`. Without them, `assembleRelease` produces an unsigned APK.

```sh
cd apps/android && ./gradlew :app:assembleRelease   # app/build/outputs/apk/release/app-release.apk
```

To share a build with judges and testers without Google Play, publish it as a GitHub pre-release:

```sh
pnpm release:android              # dry run: build, check the signature, preview the release notes
pnpm release:android --publish    # tag android-v<versionName> and upload the APK and its SHA-256
```

Publishing requires a clean, pushed `main` and a new `versionName`.

The key's SHA-1 and SHA-256 are registered through `android_sha1_hashes` / `android_sha256_hashes` in
`firebase/terraform/terraform.tfvars`, which Google sign-in needs. The same key becomes the Play upload key later.

## Deployment

Every push to `main` that passes `ci` is deployed by `.github/workflows/deploy.yml`: the web app, the
compiler console and Cloud Functions, keyless through Workload Identity Federation. Infrastructure
changes (security rules, Remote Config, IAM) are applied with Terraform (`firebase/terraform`). Setup
and details: `firebase/terraform/README.md`.

## Project rules

Every change follows [AGENTS.md](AGENTS.md): privacy and security, authentication and per-user isolation,
responsive layout, code quality, and the definition of done.

## Layer rules

UI → Application → Domain / Records / Infrastructure ports. Only the infrastructure layer may import
Firebase, network or crypto APIs; the domain layer is pure. In the web app this is enforced by ESLint
(`apps/web/eslint-layer-rules.mjs`); on Android by Gradle module boundaries; on iOS by Swift packages.
