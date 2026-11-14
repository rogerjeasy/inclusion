# Inclusion

Private clinical-trial screening that runs on the patient's device. Apache-2.0.

## Layout

| Path                   | What                                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| `apps/web`             | React + Vite PWA, clinician viewer at `/b`, Firebase JS SDK (hybrid), fhirclient                   |
| `apps/console`         | Compiler and reviewer console (own Hosting site)                                                   |
| `apps/android`         | Kotlin + Compose: `:domain` (pure JVM), `:records`, `:infra`, `:app`                               |
| `apps/ios`             | Swift + SwiftUI: `InclusionDomain`, `InclusionRecords`, `InclusionInfra` packages + `App/`         |
| `packages/schema`      | JSON Schemas (`facts-onc-1`, `criteria-program-1`, `predicates-1`), lookup tables, code generation |
| `packages/conformance` | Shared vectors and fixtures that keep the three engines identical                                  |
| `functions`            | `ingestRegistry`, `validateCompiled`, `buildBundle`, `serveBundle` (TypeScript, no AI)             |
| `firebase`             | Firestore rules/indexes, Remote Config template, Storage rules, rules tests                        |
| `eval`                 | Benchmarks, scripts, `RESULTS.md`                                                                  |

## Prerequisites

Node 22+ and pnpm 9, JDK 17, Android SDK (platform 37), Xcode with Swift 6.2+, `xcodegen`.

## Getting started

```sh
pnpm install
cp .env.example .env && cp .env.example apps/web/.env.local   # fill in Firebase config

pnpm dev:web                                 # web app
pnpm dev:console                             # console
pnpm test && pnpm typecheck && pnpm lint     # all JS/TS checks
pnpm schema:generate                         # regenerate types from packages/schema
pnpm emulators                               # Firestore, Functions, Hosting, Auth

# Android (needs sdk.dir in apps/android/local.properties)
cd apps/android && ./gradlew :domain:test :app:assembleDebug

# iOS
cd apps/ios && xcodegen generate && open Inclusion.xcodeproj
(cd InclusionDomain && swift test)
```

Firebase config files (`google-services.json`, `GoogleService-Info.plist`, `.env*`) are git-ignored.

## Project rules

Every change follows [AGENTS.md](AGENTS.md): privacy and security, authentication and per-user isolation,
responsive layout, code quality, and the definition of done.

## Layer rules

UI → Application → Domain / Records / Infrastructure ports. Only the infrastructure layer may import
Firebase, network or crypto APIs; the domain layer is pure. In the web app this is enforced by ESLint
(`apps/web/eslint-layer-rules.mjs`); on Android by Gradle module boundaries; on iOS by Swift packages.
