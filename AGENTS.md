# Inclusion: rules for every change

These rules apply to every feature, on every platform, for humans and AI agents alike. A change that breaks one is not done. When a rule and a request conflict, stop and ask; don't work around the rule.

## 1. Privacy and security

1. **Deny by default.** Every Firestore and Storage path is closed until a rule opens it for a named reason. Add the rule and its emulator tests (`firebase/rules-tests`) in the same change.
2. **Users never access other users' data.** Per-user data lives only under `users/{uid}/…`, readable and writable only when `request.auth.uid == uid`. No rule may grant cross-user reads: no `list` on `users`, no collection-group queries over user data, and staff claims (`admin`, `reviewer`) grant nothing there.
3. **The server never holds readable health data** (invariant I1). Anything written under `users/{uid}` is sealed on the device first (AES-GCM: `ct`, `iv`, `v`, `updatedAt` only); the rules reject any other field. Raw records, notes and identifiers never leave the device in any mode.
4. **Never trust the client.** Validate shape, size and types in the security rules; use `request.time` for timestamps. Client-side checks exist for usability only.
5. **Secrets stay out of the repo and out of bundles.** No service-account keys, OAuth secrets or `.env` values in git. Read env variables by static property access only (see `apps/web/src/infra/firebase/app.ts`). `pnpm --filter @inclusion/web build` runs the bundle secret check.
6. **Infrastructure only through Terraform** (`firebase/terraform`): auth providers, SMS regions, app fingerprints, rules releases, API keys, App Check. Never change these in the console or with `firebase deploy --only firestore`. If something was changed in the console, import it into Terraform (`import` blocks) before the next apply; never let an apply silently revert it.
7. **App Check stays on** for Firestore, Functions and AI Logic.
8. **Errors never leak internals.** Show the person a plain message that says what to do next. Log codes, not payloads, and never log health data.

## 2. Authentication and authorization

1. **Firebase Authentication is the only identity system.** Sign-in methods: email (password or a one-time email link), phone (SMS code), Google, Apple, and anonymous (the demo). On every platform where Google is offered, Apple is offered next to it (App Store guideline 4.8).
   - **Phone:** numbers are normalized to E.164 before sending. SMS goes only to the regions in `sms_allowed_regions` (US and Switzerland); widen the list in Terraform only for a launch market, never "allow all".
   - **Email link:** the link returns to `/finish-sign-in`. The address is remembered on the requesting device only; on another device the person retypes it.
2. **The demo needs no account.** "Try the demo" signs in anonymously and opens the dashboard directly, with no form.
3. **Every demo is its own instance.** Each tap ends the current session and creates a new anonymous user, so demo instances never share or mix data. Ending a demo deletes its anonymous user. Identity Platform also deletes anonymous users after 30 days.
4. **The demo shows synthetic data only.** Every demo screen says so ("synthetic patient"), and no real person's data ever enters a demo instance.
5. **A demo is never upgraded into an account.** Signing in or creating an account always starts from a clean session (no `linkWithCredential` from an anonymous user), so synthetic data never follows a real person.
6. **Authorization is enforced in two places.** In the UI, protected routes sit behind `RequireSession`, and sign-in pages behind `GuestOnly`. On the server, security rules decide access. Treat the UI guard as convenience and the rules as the boundary.
7. **Auth error messages never reveal whether an email has an account.**
8. **Only the auth adapter talks to Firebase Auth.** UI code uses `useSession()` and `useAuthActions()` from the application layer and never imports `firebase/*`.

## 3. Responsive layout: any screen, nothing overlaps or overflows

1. **Mobile first, from 320 px.** Every screen works at 320, 375, 768, 1024 and 1440 px wide, in portrait and landscape, at 200% text zoom.
2. **The page never scrolls sideways.** Only a wide table or code block may scroll horizontally, inside its own `.scroll-x` container.
3. **Build screens from the shared primitives** in `apps/web/src/ui/styles/global.css`: `.container`, `.stack`, `.cluster`, `.grid` and `.card`. They wrap and shrink by design (`flex-wrap`, `min-width: 0`, `minmax(min(100%, …), 1fr)`).
4. **No fixed widths or heights on content.** Use `max-width`, `min()`, `clamp()` and `rem`. Never set a `min-width` wider than 320 px.
5. **No inline styles and no one-off colours, spacing or breakpoints.** Use the design tokens; add a token or a utility class when one is missing.
6. **Long text wraps.** Emails, NCT IDs and URLs must break instead of overflowing; this is `overflow-wrap` on `body`, so don't override it.
7. **Touch and accessibility.** Tap targets are at least 44 px (`--tap`). Contrast meets WCAG 2.2 AA in light and dark mode. Focus is always visible. Status is never shown by colour alone. Motion respects `prefers-reduced-motion`. Respect safe-area insets.
8. **Check it.** Before you finish a UI change, load each touched screen at the five widths above and confirm `document.documentElement.scrollWidth` equals the viewport width.

## 4. Code quality

1. **Respect the layers** (lint-enforced in `apps/web/eslint-layer-rules.mjs`): `domain` is pure; `ui` depends only on `application`; only `infra` imports Firebase, network or crypto SDKs; `main.tsx` wires them together.
2. **Depend on ports, not SDKs.** The application defines interfaces (for example `AuthPort`), infra implements them, and tests use fakes (`apps/web/src/test/fakeAuth.ts`).
3. **DRY: one source of truth.**
   - Routes: `ui/routing/paths.ts`.
   - User-facing auth copy: `application/session/messages.ts`.
   - Async busy and error handling: `ui/hooks/useAsyncAction.ts`.
   - Visual tokens: `global.css`.
   - Brand assets: `scripts/brand/generate_icons.py`.
     Search before you write; extend a shared piece instead of copying it.
4. **Reuse components.** Use `Button`, `ButtonLink`, `TextField`, `Alert`, `AppShell` and `PageStatus` from `ui/components`. Promote a pattern into a shared component the second time it appears.
5. **Keep logic pure and tested.** Mapping, validation and decisions go into pure functions with unit tests. Components stay thin.
6. **Test behaviour, not implementation.** Every feature ships with tests at the layer it changes: unit (vitest), UI (Testing Library with a fake port), and security rules (emulator).
7. **Type strictly.** No `any`, no non-null assertions outside the composition root, and `exactOptionalPropertyTypes` stays on.
8. **Copy is plain and honest.** Write for a grade 6–8 reading level. Never tell a patient they are "eligible": results say "Possible match: only the study team can confirm" (invariant I7).

## 5. Language and theme

1. **No user-facing text in components.** Every string lives in `apps/web/src/application/i18n/catalogs/en.ts` and is shown with `t('key')` from `useT()`. Validation and error code returns message keys (`Message`), never English sentences.
2. **Five languages:** English, French, Spanish, German and Italian. The default is the device or browser language, and English is the fallback. English is the source catalog. Other catalogs may be partial; a missing key falls back to English. Keep every `{placeholder}` (tests enforce known keys and matching placeholders).
3. **Design for longer text.** German and French run 30–40% longer than English: no fixed widths on text, and buttons and labels must wrap.
4. **Format with `Intl`, not by hand:** dates, numbers, units and plurals use the active language.
5. **Theme: Match device (default), Light or Dark.** Colours are tokens written once as `light-dark(light, dark)` in `global.css`, so a new colour never needs a separate dark-mode rule. A saved choice sets `data-theme` on `<html>`, applied before first paint by the script in `index.html`.
6. **Both themes meet WCAG 2.2 AA.** Check every new colour pair in light and dark.
7. **Preferences stay on the device** (local storage through `PreferencesPort`). They are not health data and never go to the server.

## 6. Definition of done

Run from the repo root:

```sh
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm test:rules        # Firestore emulator; needs Java 21+ (e.g. JAVA_HOME=/opt/homebrew/opt/openjdk@21)
```

Then check the responsive widths (§3.8) in light and dark mode for any UI change, and run `terraform -chdir=firebase/terraform validate` for any infrastructure change.
