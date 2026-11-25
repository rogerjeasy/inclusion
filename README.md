# Inclusion: the private co-pilot for life with cancer

Twenty seconds a day to feel heard, understand your results and get ready for your next visit.
Quietly, every daily interaction keeps the patient's clinical-trial options current, so they never
discover too late that a door has closed. **The cloud reads medicine. Your phone reads you.**

The cloud compiles _public_ oncology knowledge once (recruiting trials, a symptom-triage program, test
explanations). The patient's own device applies it to them, privately, every day. Every decision
about **where the AI runs** is made by data class and shown to the patient. Built on **Firebase AI
Logic** for web, Android and iOS. Apache-2.0.

**Live app:** https://inclusion-2fd28-app.web.app (no account, synthetic patients only)

## TL;DR for judges

Tap **Try the demo** and pick **Rosa** (synthetic). The app has four tabs: **Today, Doors, Records,
Circle** (a bottom tab bar on phones, a sidebar on wide screens).

1. **Today → Daily Pulse.** "Use Rosa's words": the on-device model turns _"mouth sores, can't eat
   much, felt hot last night 38.4"_ into graded symptom items, each quoting her words. A deterministic
   triage program (never the model) shows a red card with the clinic's number first.
2. **Today → New results.** Her recovered blood count and a CT report arrive. The report's "what
   changed" sentence is shown word for word; "What is a CEA test?" is public, so it may use the cloud,
   on the same screen as the private on-device reading. Then: which trials' blood-count rules now pass.
3. **Today → Visits.** The agenda leads with the one question that settles the most trials. Snap the
   After-Visit Summary: "Plan: start capecitabine" fires **Door Check** before the first dose.
4. **Doors.** Follow the demo rail: **Confirm all and check trials** (485 real recruiting trials).
   **How each answer was reached** counts rules, answers prepared in advance, this device, the
   on-device audit, a family device and the cloud. Open a trial and tap a rule for the evidence trail.
   **Crossroads** shows what each treatment path leaves open.
5. **Circle.** The family circle (a family laptop with Gemini Nano can answer for a phone without one,
   end to end encrypted), the Privacy dial, and the **Privacy Ledger** of every request with its size
   and data class.

<p>
  <img src="brand/screenshots/evidence-trail.png" alt="Evidence trail: the rule ECOG 0-2 as written, settled by the rules on this device with no AI, from the fact ECOG 1 and the sentence in the record it came from" width="49%">
  <img src="brand/screenshots/privacy-dial.png" alt="Where the AI runs: Device only, or Device first with a private cloud backup, and a button to see exactly what would leave" width="49%">
</p>

## The problem

- **Between visits, symptoms go unreported** until they become emergency visits. In a randomized trial,
  electronic symptom monitoring during chemotherapy raised median overall survival from 26.0 to 31.2
  months ([Basch et al., JAMA 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5817466/)). Most patients
  have no tool, or a portal questionnaire that sends everything to a vendor's cloud.
- **Results reach the patient first**, often at night, before any clinician has called.
- **Trial options close silently.** About 7 in 100 US adults with cancer take part in a treatment trial
  ([Unger et al., 2024](https://pubmed.ncbi.nlm.nih.gov/38564681/)). The moment a patient loses one is
  often the moment a new standard drug is prescribed, because of prior-therapy exclusions and washout
  windows.

Every tool that could help asks for the patient's records. Inclusion does the reading where the records
are.

## Inference is routed by data class, not by convenience

| Data class          | Examples                                                 | Mode                                                                     | Why                                                        |
| ------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Public, heavy       | Compile trials and the triage program                    | `ONLY_IN_CLOUD` (operator console, once)                                 | A strong model, run once, shared by every patient          |
| Public, interactive | "What is a CEA test?"                                    | `PREFER_IN_CLOUD` → on-device → glossary                                 | Best quality for public text; still works in airplane mode |
| De-identified       | The trial-question judge                                 | `ONLY_ON_DEVICE` + on-device audit → family device → cloud, with consent | The patient's privacy setting chooses                      |
| Private raw         | Pulse words, report photos, After-Visit Summaries, notes | `ONLY_ON_DEVICE`, never routable                                         | Identifying: never leaves the device                       |
| Decisions           | Match, triage, ranking, Door Check, Crossroads           | No model                                                                 | Safety-critical: deterministic and conformance-tested      |

## How Firebase AI Logic is used

| Task                                                                                           | Inference mode                                                     | Why there                                                                            | Code                                                                                                                                                                                                                |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trial questions (the judge)                                                                    | `ONLY_ON_DEVICE`, or `PREFER_ON_DEVICE` with the patient's consent | Private: sees only a de-identified summary (no names or dates)                       | [web](apps/web/src/infra/model/aiLogic.ts) · [Android](apps/android/infra/src/main/kotlin/app/inclusion/infra/egress/AiLogicGateway.kt) · [iOS](apps/ios/InclusionInfra/Sources/InclusionInfra/AILogic.swift)       |
| On-device audit: each definite device answer, asked again one at a time with a stricter prompt | `ONLY_ON_DEVICE`, always                                           | On-device models are weakest on numbers; an answer stays only if both readings agree | [`audit.ts`](apps/web/src/domain/engine/audit.ts) · [screening](apps/web/src/application/patient/screening.ts)                                                                                                      |
| Hybrid retry: a device answer that failed the checks                                           | `ONLY_IN_CLOUD`, only with the backup on                           | Load-bearing hybrid: the cloud fixes what the device got wrong                       | [`needsCloudRetry`](apps/web/src/application/patient/screening.ts)                                                                                                                                                  |
| Reading reports, notes, photos; Trial Q&A; Daily Pulse                                         | `ONLY_ON_DEVICE`, always                                           | Raw records never leave the device, in any mode                                      | [web](apps/web/src/infra/model/aiLogic.ts) · [Android](apps/android/infra/src/main/kotlin/app/inclusion/infra/device/OnDeviceModel.kt)                                                                              |
| "What is a CEA test?" (public explainer)                                                       | `PREFER_IN_CLOUD` → device → glossary                              | Public question, no patient data: the cloud is the better model                      | [web](apps/web/src/infra/model/explainer.ts) · [Android](apps/android/infra/src/main/kotlin/app/inclusion/infra/egress/ExplainerGateway.kt) · [iOS](apps/ios/InclusionInfra/Sources/InclusionInfra/Explainer.swift) |
| Compiling trial eligibility text into checklists                                               | `ONLY_IN_CLOUD` (operator console)                                 | Public registry text, a large model, run once per trial                              | [console](apps/console/src/infra/model.ts)                                                                                                                                                                          |

Before any model runs, a deterministic engine settles what rules can settle: hard criteria, and simple
soft questions such as "ECOG 0-2" or "ANC ≥ 1,500/mm³" ([`settle.ts`](apps/web/src/domain/engine/settle.ts)).
Every model answer goes through a fail-closed validator that turns anything it cannot prove into
"Unknown", and every definite answer from this device's model is audited on the device
([`audit.ts`](apps/web/src/domain/engine/audit.ts)): the model must copy the fact value and compare it
before it answers again, and a disagreement becomes "Unknown" (or, with the backup on, a question for
the cloud). The device port throws unless the SDK reports the answer really came from the device.

```mermaid
flowchart LR
  Q[Trial question] --> R{Rules can settle it?}
  R -- yes --> A[Answer: rules, no AI]
  R -- no --> D{On-device model?}
  D -- yes --> V[Fail-closed validator]
  V -- device said yes or no --> AU{On-device audit agrees?}
  AU -- yes --> A2
  AU -- no, backup on --> CR
  D -- no --> F{Trusted family device?}
  F -- yes, end-to-end encrypted --> V
  F -- no --> C{Cloud backup on?}
  C -- yes, de-identified summary only --> V
  C -- no --> O[Stays open: a question for the care team]
  V -- accepted, cloud or family --> A2[Answer, labelled with its source]
  V -- failed, backup on --> CR[Ask the cloud once] --> V
  V -- failed --> O
```

## Evidence

| Measure                                                                                                            | Result                                                                                                                                                                                                                                 | Source                                    |
| ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Judge, Gemini Nano in Chrome (141 labelled questions), the app pipeline: settler, judge, on-device audit           | **0.0% unsafe** (95% CI 0–2.7%; target ≤ 5%), 0.0% wrong exclusions, 63.8% agreement, 50.3% Unknown. On 2026-11-20, before the settler and the audit: 8.5% unsafe, 61.0% agreement                                                     | [eval/RESULTS.md](eval/RESULTS.md)        |
| Judge, Apple Foundation Models (the iOS app's own judge and audit code, run on a Mac with macOS 27, not an iPhone) | 0.7% unsafe (1 of 141; 95% CI 0.1–3.9%), 1.4% wrong exclusions, 48.9% agreement, 61.7% Unknown. Apple's guardrails refused 21 of 73 audit prompts; those fail closed to Unknown                                                        | [eval/RESULTS.md](eval/RESULTS.md)        |
| Physician labels: NIH TrialGPT criterion annotations, 489 held-out pairs                                           | Gemini Nano: 0.0% unsafe (95% CI 0–0.8%), 32.9% agreement, 97.8% Unknown. Rules alone: 0.0% unsafe, 32.3% agreement. Out of domain: general-medicine patients against a breast/lung fact model, so most answers stay Unknown by design | [eval/RESULTS.md](eval/RESULTS.md)        |
| Judge, cloud model                                                                                                 | Not measured yet (the project's AI spend cap blocked paid calls)                                                                                                                                                                       | [eval/RESULTS.md](eval/RESULTS.md)        |
| Rules settler on the live trial list                                                                               | Settles 149 of 6,037 distinct soft questions for Rosa before any model is called                                                                                                                                                       | `eval/scripts/settle-coverage.ts`         |
| Shared engine vectors                                                                                              | The same answers on web, Android and iOS (`packages/conformance`)                                                                                                                                                                      | `pnpm test`, `:domain:test`, `swift test` |

The 141-question set is synthetic and labelled by the author. The TrialGPT pairs are labelled by physicians (Jin et al., Nature Communications 2024); the cloud and hybrid arms on them are built and waiting on the spend cap (`eval/scripts/run-trialgpt.ts`).
Nano started above the target (8.5% unsafe, mostly numbers: thresholds, "more than" against "at least",
units). The rules settler and the on-device audit brought it to 0 of 141, at the cost of more Unknowns;
how the audit was chosen, including the variants that lost, is in [eval/RESULTS.md](eval/RESULTS.md).
Results still say "possible match: only the study team can confirm".

## Who pays: free for patients, forever

Patient-side inference runs on the patient's own device, so a new patient costs almost nothing. Cloud
cost grows with the number of **trials** (compiled once, shared by everyone), not with the number of
users. That is what makes "free for patients" sustainable. **Ranking is never for sale.**

| Line                         | Buyer                                                                     | What they pay for                                                                                                                                           | Why it is credible                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Free for patients            | -                                                                         | -                                                                                                                                                           | On-device inference has no per-patient cloud cost                                                                                                                                                                                                                                                                                                                                                       |
| Practice ePRO channel        | Oncology practices, starting with those in CMS's Enhancing Oncology Model | A clinic view that receives **patient-approved, encrypted** Symptom Stories and red-flag escalations, never a vendor cloud of raw patient-reported outcomes | "Collect and monitor electronic Patient Reported Outcomes (ePROs)" is one of EOM's eight required participant redesign activities ([EOM FAQ](https://www.cms.gov/eom-frequently-asked-questions)). Cohort 1 must implement ePROs from performance period 5 and Cohort 2 from period 9, ramping over time ([CMS ePRO fact sheet](https://www.cms.gov/priorities/innovation/media/document/eom-epros-fs)) |
| Verified Pre-Screen Passport | Trial sites and sponsors                                                  | A patient-initiated referral carrying the evidence trail against the same compiled criteria program the site can check, with consent and no raw records     | Recruitment is the trial bottleneck: 19% of phase 2/3 trials were terminated or under-enrolled for poor accrual ([Carlisle et al., 2015](https://doi.org/10.1177/1740774514558307)). Needs IRB-approved materials and legal review, so it starts after launch                                                                                                                                           |
| Advocacy white-label         | Disease foundations                                                       | Branded Inclusion for their communities                                                                                                                     | Same app, their brand; no patient data changes hands                                                                                                                                                                                                                                                                                                                                                    |
| OpenCriteria data licence    | Researchers, registries                                                   | Validated, span-grounded criteria programs and the differentially private Criteria Pressure Map                                                             | Sponsors learn which criteria shut patients out, without any patient's record                                                                                                                                                                                                                                                                                                                           |

**Scale path.** The daily features (Daily Pulse, Results Before the Call, Visit Loop) work for every
cancer from day one; trial matching grows one cancer at a time (breast and NSCLC today; colorectal,
prostate and blood cancers next, each a fact-schema extension plus a compile batch), then Spanish-language
US, then the EU's trial register using the five languages already shipped.

## Honest limits

- **Not a medical device and not medical advice.** Results say "possible match", never "eligible".
- **Android and iOS** build and pass their unit and conformance tests, but have not been run on Gemini
  Nano hardware or an iOS 27 device. On iOS, on-device inference uses Apple's Foundation Models
  (`SystemLanguageModel`) directly, because firebase-ios-sdk 13 removed `HybridModel`; the cloud path
  uses Firebase AI Logic's `GeminiLanguageModel`.
- **Synthetic data only** in the demo; the trial list is real (recruiting US breast-cancer and NSCLC
  trials from ClinicalTrials.gov).
- See [NOTICE](NOTICE) for third-party data and terms (LOINC, ClinicalTrials.gov, PRO-CTCAE).

**Conformance (OPS-04):** the shared engine vectors in `packages/conformance/vectors` run on every push
against all three engines: web (`apps/web/src/domain/engine/conformance.test.ts`), Android
(`:domain:test`) and iOS (`swift test` in `InclusionDomain`).

# Feature reference

## What the web app does (patient side)

| Area       | Features                                                                                                                                                                                                                                                                                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Records    | FHIR R4 file import, SMART on FHIR portal connect (sandbox), synthetic sample patients, Guided Fact Interview (one question at a time; free text read on the device, quote-checked, confirmed before saving), Pathology Lens (rules + on-device model, verbatim quotes), Report Snap (photo, on-device only), Treatment Line Reconstructor, manual editor for every fact |
| Your facts | Fact Forge: value, source, quote, date; records that disagree shown side by side; only confirmed facts are used                                                                                                                                                                                                                                                          |
| Screening  | Rules over every trial, then soft questions via Firebase AI Logic (`ONLY_ON_DEVICE`, or `PREFER_ON_DEVICE` with consent), fail-closed validator, a one-time cloud retry for a device's bad answers (backup on), checkpoints after every batch, narrated progress                                                                                                         |
| Results    | Possible match / Needs a conversation / Not a match, Evidence Trail per criterion, One Fact Away, Coming-up calendar, near misses, Burden Profile, transparent ranking, empty-result care path                                                                                                                                                                           |
| Trials     | Browse every trial before adding records (cancer type, phase, distance, burden, search; filters in the URL), saved trials, side-by-side compare (burden, distance, rules, open facts), Trial Q&A (one question, answered on the device from the listing's numbered sentences, uncited answers fail closed), plain-language glossary with tappable terms                  |
| Door Check | Drug name → class (RxNorm-based table) → which trials a treatment would close or open, with the rule wording                                                                                                                                                                                                                                                             |
| Care team  | Printable Oncologist Brief and questions, encrypted share link (key only in the `#fragment`), clinician viewer with encrypted answers the patient approves one by one, Contact Kit with selective disclosure                                                                                                                                                             |
| Open data  | Criteria Pressure Map (`/pressure`): opt-in, one category per week randomized on the device (k-ary randomized response, ε = ln 4), server keeps only totals, debiased and suppressed estimates; method in `packages/schema/src/pressure.ts`                                                                                                                              |
| Privacy    | Encrypted IndexedDB vault per user or demo (non-extractable AES-GCM key), append-only Privacy Ledger, Privacy Dial, model readiness and download, capability badge, Panic Wipe and auto-expire, Remote Config kill switch                                                                                                                                                |

### Crossroads: what each path leaves open

`/crossroads` (web), the Crossroads button on Home (Android) and Home or Door Check (iOS). The patient
builds two to four paths: a standard treatment now (drug or drug type, mapped by the same RxNorm-based
table as Door Check), a trial now, a trial from its Eligibility Calendar date, or wait and watch. Paths
start from today's top possible match and first calendar door; outside a demo the app never picks a
treatment. A demo opens on the two standard options its synthetic story weighs (Mei: trastuzumab
deruxtecan or trastuzumab emtansine, as in DESTINY-Breast03; Rosa: sacituzumab govitecan or eribulin, as
in ASCENT), then the top possible match and waiting. On the published list (v7, 485 trials, no demo-pack
answers), Mei's topoisomerase-I ADC closes 15 of her 241 open doors, trastuzumab emtansine 8 and waiting
none; Rosa's closes 8 of 93, eribulin 3. Only 14 listed trials have a rule the engine can check about a prior
topoisomerase-I ADC; most prior-therapy exclusions stay a question for the study team. The simulator (`apps/web/src/domain/engine/crossroads.ts`, ported to Kotlin and Swift) is
deterministic and uses no model: it applies each path to a copy of the confirmed facts with Door Check's
`applyPlan` (class added, one more metastatic line, washout dates reset), re-runs the three-valued engine
on the day the path is assumed to stop working (3, 6 or 12 months), and asks the Eligibility Calendar
which doors then open on a date. Each path shows the doors open today, closed, still open and opening on
dates, the trial's Burden Profile, and travel from site coordinates (straight-line distance at 60 km/h
times the listing's visit schedule, shown as the time of each round trip and hours of travel a month),
with a horizontal timeline and an accessible table whose cells have
IDs. An optional summary is written `ONLY_ON_DEVICE` from the table alone; each sentence must cite a cell
and quote only its numbers, or it is dropped (fail closed to the template wording). The header says _For a
conversation with your oncologist_; there is no ranking, recommendation, survival or efficacy figure.
Door Check opens Crossroads with the checked drug as the first path ("Compare paths in Crossroads"; the
drug is handed over in memory, never in a URL). The summary check reads word edges in every script, so
French or German advice words with accents are dropped as English ones are. Scenarios are saved in the
encrypted vault, and _Add to the brief_ puts a Keep-doors-open section in the
printed brief, its PDF and the encrypted share link (same JSON on all three platforms). Conformance:
`packages/conformance/vectors/crossroads-*.json`, with five synthetic fixtures for Rosa's progression in
which a topoisomerase-I ADC closes every open door and waiting keeps them all open; the table cells,
template, brief JSON, summary validator and Door Check hand-off are pinned by
`packages/conformance/crossroads/crossroads.json`.

| Platform | Crossroads                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------ |
| Web      | Full: paths, side-by-side cards (stacked below 640 px), table, on-device summary, vault, brief, PDF, link    |
| Android  | Full (Compose); summary through `firebase-ai-ondevice` (Gemini Nano)                                         |
| iOS      | Full (SwiftUI); summary through Apple Foundation Models guided generation, like the other on-device features |

### Daily Pulse

Twenty seconds a day (`/pulse`): a tap scale for 11 core symptoms, with items adapted from NCI's
PRO-CTCAE (frequency, severity and interference where PRO-CTCAE rates them; see [NOTICE](NOTICE) for its
terms), a temperature, and optional words in the patient's own voice.

| Step                                              | Where it runs                                                                                                                                                                                                                                   |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Free text → graded PRO-CTCAE items                | `ONLY_ON_DEVICE` (Firebase AI Logic on web and Android; on iOS the same on-device path as the Lens). Every item must quote the words verbatim (the Pathology Lens check): no quote, no item. The patient keeps or drops each one before saving. |
| Temperature in the words ("38.4", "101.2F")       | A deterministic rule, never the model                                                                                                                                                                                                           |
| Red / amber / green                               | No model: a deterministic engine over `triage-program-1`                                                                                                                                                                                        |
| Compiling the triage program from public guidance | `ONLY_IN_CLOUD`, once, in the console; then `validateTriage` gates it and the next bundle ships it                                                                                                                                              |

- **The program.** `packages/schema/schemas/triage-program-1.schema.json`; the hand-curated revision 2 is
  `packages/conformance/records/triage-program-1.json`, with 14 rules citing verbatim spans of CDC
  "Preventing Infections in Cancer Patients" (fever ≥100.4 °F / 38.0 °C), NCI side-effect pages and NCI's
  PRO-CTCAE overview. Gates (`packages/trials/src/triage.ts`): schema, CDC and NCI sources only,
  every span verbatim in its source, symptom/attribute references, and a fever floor no compiled program
  can drop or loosen. Apps take a newer bundled revision only if it parses; otherwise they keep the one
  they ship. Revision 2 adds plain-language **self-care tips**, each citing verbatim CDC spans and gated
  like the rules; every triage card shows the tips that apply, the line "This doesn't replace your
  clinic's instructions", and, under a red card, the quieter activity line when tiring days are on
  the agenda.
- **Weight.** An optional weight (kg or lb) with the check-in; a 30-day trend, and a visit-agenda item
  at 5% lost (raised at 10%). Weight is not a trial fact yet.
- **Safety copy.** RED shows the clinic's after-hours number first (set at first use, kept in the
  encrypted vault). GREEN never says "you're fine": "Keep logging. Call if anything changes." Every card
  says the app doesn't replace the clinic's instructions.
- **Trends and drift.** Two weeks of bars per symptom and temperature; five of seven days limited "quite a
  bit" propose ECOG 2 (or 3), which the patient may confirm into the fact base (trials re-screen on the
  device). The weekly **Symptom Story** prints on its own page and is a section of the Oncologist Brief
  (ratings only, never the patient's words).
- **Visit Loop contract.** `pulseAgendaItems(checkins, now)` returns `AgendaContribution` items
  (`apps/web/src/application/patient/agendaContribution.ts`, mirrored in Kotlin and Swift).
- **Reminder.** One quiet daily notification ("Time for your daily check-in"): a notification while the
  web app is open plus a daily calendar file; WorkManager on Android; a repeating local notification on iOS.
- **Demo.** Rosa, Daniel and Mei bring a synthetic week (Rosa: tiring days, mouth sores and last night's
  38.4 °C fever, RED) and a synthetic clinic number; "Use Rosa's words" fills today's entry.
- **Conformance.** `packages/conformance/triage` (triage, °F conversion, streaks, drift, agenda, story) runs
  on web (`application/pulse/conformance.test.ts`), Android (`:domain:test`) and iOS (`swift test` in
  `InclusionDomain`). The brief's `symptomStory` JSON is pinned by `packages/conformance/pulse`
  (web `application/pulse/storyFixture.test.ts`, Android `BriefStoryTest`, iOS `BriefStoryTests`), so the
  share-link viewer reads a phone's story like a browser's.

| Platform | Daily Pulse                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------- |
| Web      | Everything above                                                                                            |
| Android  | Everything above; the story prints through the print service and is in the brief's PDF, print view and link |
| iOS      | Everything above; the story shares as a PDF (share sheet, Print) and is in the brief's PDF, screen and link |

All five languages (English, French, Spanish, German, Italian) are complete. The web catalogs are the
single source: the Android string resources and the iOS string catalog are generated from them and
checked by `apps/web/src/application/i18n/nativeCatalogs.test.ts`.

## Visit Loop: walk in with the right questions, walk out with the doors updated

Open **Visits** (web `/visits`, Android and iOS from Home).

- **Visits.** Add, change and delete visits (date, optional time, clinician, place). They are kept in the encrypted vault. On the morning of a visit there is a quiet local reminder that never says what it is about. On the web it shows when the app is open and comes with a calendar file with a 9:00 alert.
- **Agenda.** A deterministic ranking of `AgendaContribution` items (`application/patient/agendaContribution.ts`):
  - order: urgency, then the trials an answer settles (One Fact Away), then kind (symptom, unknown, result, door), then ID;
  - Visit Loop contributes the open unknowns, Eligibility Calendar and near-miss doors, and running door alerts;
  - other features plug in at `application/patient/agendaContributors.ts` (and `AgendaContributors` on Android and iOS).

  The agenda prints, and it is shared inside the encrypted Round-Trip Brief link as catalog keys and values only, so the clinician reads it in their own language. Answers come back through the existing viewer and are approved one by one in the brief.

- **After the visit.** A photo of the printed After-Visit Summary or typed notes, read on the device only (Firebase AI Logic `ONLY_ON_DEVICE`; the rules run first and the model only adds). Three fact groups:
  - answers to open unknowns;
  - new or planned medicines, mapped to classes with the RxNorm table;
  - planned procedures and the next visit.

  Every value carries a verbatim quote that is checked against the text (a number must appear in its quote, and a medicine's quote must name it). Each item is confirmed before saving. Saving re-screens incrementally: "Trials re-screened: X. Now a possible match: Y."

- **What is this drug?** Each medicine found in the After-Visit Summary, and the Door Check alert, has a public explainer: the same `PREFER_IN_CLOUD` → on-device → glossary path as "What is a CEA test?", with a prompt type that can only be built from an exact name in the bundled RxNorm table (no dose, no free text), logged on the Privacy Ledger as public (`MODEL_PUBLIC_DRUG_EXPLAINER`). A demo never asks the cloud.
- **Polished wording (optional, on the device).** The agenda's lines can be reworded by the on-device model; a rewrite is kept only if it keeps every number and shown value and adds no "eligible" or guarantee wording. The original wording is one tap away, and the shared link keeps the standard wording.
- **Proactive Door Check.** A confirmed planned or started medicine runs Door Check for its class. When trials would close, a time-boxed alert ("Starting capecitabine would close 3 trials you match today…") runs until the first dose (or for 14 days), links the trials and tops the agenda.
- **Demo.** Rosa's synthetic After-Visit Summary ("Echo 2026-10: LVEF 58%", "Plan: start capecitabine") plays the whole loop without a model. A demo reads only its synthetic summary.

The alert names the nearest closing trial's distance ("…including one 64 km away"). Conformance: `packages/conformance/visits` (agenda ranking, proactive Door Check trigger and nearest distance, After-Visit Summary rules, the drug prompt, agenda polishing) runs on all three platforms.

| Platform | After-Visit Summary                                                                  | Reminder                             | Print / share                 |
| -------- | ------------------------------------------------------------------------------------ | ------------------------------------ | ----------------------------- |
| Web      | Photo (Gemini Nano, image input) or text                                             | In-app on the day + `.ics`           | Browser print, encrypted link |
| Android  | Photo (Gemini Nano via `firebase-ai-ondevice`) or text                               | WorkManager local notification, 8:00 | Print service, encrypted link |
| iOS      | Photo (camera or library; Apple Vision reads the words, then the text model) or text | Local notification, 8:00             | Share sheet, encrypted link   |

## Android and iOS

Both apps implement the patient workspace natively (Compose / SwiftUI) on the same engine. iOS reads Apple Health Records through HealthKit (FHIR R4, clinical notes included; never in a demo). Android also reads FHIR medical records from Health Connect (read-only, on the device; a demo reads only Inclusion's synthetic source, and debug builds can add a synthetic patient to try it). Both apps connect a patient portal (SMART on FHIR with PKCE, in a Custom Tab on Android and an ephemeral `ASWebAuthenticationSession` on iOS, the SMART Health IT sandbox as on the web), and both have browse, saved and compare, and the glossary (its patterns shared through `packages/conformance/records/glossary.json`). Both are checked
against the shared conformance vectors: demo and sign-in, sample patients, FHIR file import, pasted
reports (Pathology Lens), facts with sources and an editor, travel, treatment timeline, screening
(rules first, then the on-device model; cloud backup only with consent), results with evidence, One
Fact Away, calendar and near misses, trial page with Contact Kit, Door Check, the brief (print and an
encrypted share link the web viewer opens), and Privacy (dial, ledger, wipe). Records parsing is
ported and checked against `packages/conformance/records`, generated from the web code by
`apps/web/src/records/nativeFixtures.test.ts`.

| Platform | On-device model                                                                                                                                                 | Cloud backup (opt-in)                             | Not yet                                                                                                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Android  | Gemini Nano through `firebase-ai-ondevice` (`ONLY_ON_DEVICE` / `PREFER_ON_DEVICE`; the download starts at launch, in the ledger)                                | Firebase AI Logic                                 | Nothing                                                                                                                       |
| iOS      | Apple's Foundation Models `SystemLanguageModel`, called directly (the iOS SDK has no hybrid mode; the app applies `ONLY_ON_DEVICE` / `PREFER_ON_DEVICE` itself) | Firebase AI Logic `GeminiLanguageModel` (iOS 27+) | Image input to the on-device model (Apple's on-device model takes text only; photos go through Apple Vision text recognition) |

### iOS and Firebase AI Logic

Every model call on iOS goes through one adapter, `apps/ios/InclusionInfra/Sources/InclusionInfra/AILogic.swift`;
`AILogicScanTests` fails the build of the tests if a model session is opened anywhere else.

- **What the SDK offers.** firebase-ios-sdk 13.2.0 (the newest SwiftPM release) is Firebase AI Logic on iOS. Its 13.0.0 changelog
  removed the interim `FirebaseAI.SystemLanguageModel`, `HybridModel` and `GenerativeModelSession`: "Going forward, use
  `GeminiLanguageModel` via `ai.geminiLanguageModel(name:)` directly with Apple's native Foundation Models framework."
  The [Foundation Models guide](https://firebase.google.com/docs/ai-logic/apple-foundation-models-framework/get-started)
  says to "swap the model instance to send requests to on-device or cloud inference". So the app opens one Foundation
  Models `LanguageModelSession`. It holds Apple's on-device `SystemLanguageModel` for local execution, or Firebase AI
  Logic's `GeminiLanguageModel` (iOS 27+, only inside the egress module, recorded on the ledger before it is sent).
  Both use the same `@Generable` types and the same `recordVerdicts` tool as the output channel.
- **Inference modes.** The SDK has no hybrid mode, so the app applies the web's and Android's `InferenceMode` itself (`inferenceOrder`).
  Every private task (Lens, interview, Trial Q&A, Crossroads, After-Visit Summary, report narrative, report photo text,
  Daily Pulse) is `ONLY_ON_DEVICE`, and the device-task port has no cloud path at all. The judge is `ONLY_ON_DEVICE`, or
  `PREFER_ON_DEVICE` with consent, and then a question the device answered badly is asked once more in the cloud only
  (`GeminiLanguageModel`, with the backup on and the kill switch off). The public test explainer is `PREFER_IN_CLOUD`. The ledger records the source that answered.
- **Photos.** The [hybrid guide](https://firebase.google.com/docs/ai-logic/hybrid/ios/get-started) lists "multimodal
  inputs of images" as unsupported for on-device inference, and 13.2.0 added image input to `GeminiLanguageModel`
  (the cloud) only. Report Snap (Records), the paper-report photo (New results) and the After-Visit Summary photo (Visits)
  therefore take a photo with the camera or `PhotosPicker`. Apple Vision's `RecognizeTextRequest` reads the words on the
  device (`PageReader.swift`, the same split as Android's ML Kit `PageReader`), and the existing text pipelines read that
  text. Every quote and printed number is checked against the recognized words. The photo is never saved or sent.
  The OCR step sits outside Firebase AI Logic, as on Android.
- **Demo.** "Try a synthetic photo" draws a synthetic page on the device and reads it. The page is the sample patient's
  pathology note, a synthetic paper CBC or chemistry panel (`SamplePaperReports`), or the synthetic After-Visit Summary.
  A real photo is refused in a demo.

## Results Before the Call

**New results** (`/new-results`) is the inbox for new lab values and reports.

**What it does:**

- **Only what is new.** It pulls from the patient portal, HealthKit, Health Connect, a FHIR file or a photo of a paper report. It diffs that against what the vault already holds and shows only the new items.
- **Lab values.** They map to facts by LOINC code, using the public table in `apps/web/src/domain/results/tests.ts`. Each value is drawn against the patient's own history and the lab's reference range, with a "what changed since last time" line.
- **Reports.** Radiology and pathology reports are read on the device. Their impression and comparison sentences are shown word for word. Any sentence the model returns that is not in the report is dropped. Every term links to the glossary, and a fixed set of neutral questions for the care team is filled in. It never gives a prognosis or an interpretation.
- **Calm mode (opt-in).** Immediately released results that are potentially cancer-diagnostic carry higher odds of more worry (OR 1.55), and the authors recommend identifying and supporting anxious patients before and during release ([Suresh et al., JAMA Netw Open 2026](https://doi.org/10.1001/jamanetworkopen.2026.40246)). Results can wait until the care team has called, followed by a reminder after 2 days: a card in the app and, on Android, one quiet system notification (WorkManager; the job sees only an opaque key and a time, and the lock screen shows only "Inclusion has an update").
- **Trial doors.** Adding the values re-screens the trials and says which doors opened or closed, for example "Your ANC is back to 1.8. 2 trials' blood-count rules now pass."
- **"What is a CEA test?"** This question goes to a separate model instance set to `PREFER_IN_CLOUD`. Its prompt type (`PublicTestPrompt`) can only be built from the public test table. It falls back to the on-device model, then to the built-in glossary. A badge on the same screen as the private, on-device reading says which one ran, and the Privacy Ledger records it as public.
- **The Doors tab.** When new values open or close trial doors, the Doors tab carries a count ("4 trials changed with your new results" for screen readers; the pulse stops under reduced motion) until a Doors screen is opened.
- **Questions for the next visit's clinician.** The neutral questions are headed with the clinician of the next visit ("Questions for Dr. Patel") when one is set.
- **Visit agenda.** `resultsAgendaItems(results, now)` exports the same results to the visit agenda (`AgendaContribution`).

**Demo:** the synthetic portal sends Rosa's low CBC from 6 Nov, then her recovered CBC and a CT report with a new 6 mm nodule. Daniel and Mei each get one delivery.

**Conformance:** the diff, trend, door-change, narrative-reading and report-term logic is checked on all three platforms by `packages/conformance/results/results.json`. The web generates it with `UPDATE_FIXTURES=1`.

| Platform | New results from                                                                                                                                                                                                  | Public explainer                                                                                        | Gaps                                                                                                                                                                                                               |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web      | SMART portal re-pull (refresh token or reconnect), FHIR file, photo                                                                                                                                               | `PREFER_IN_CLOUD` → on-device → glossary                                                                | Photo needs Chrome's on-device model; sentences need the text detector                                                                                                                                             |
| Android  | SMART portal re-pull, Health Connect (re-read, then diff), FHIR file, photo (gallery)                                                                                                                             | `PREFER_IN_CLOUD` → `ONLY_ON_DEVICE` → glossary                                                         | No Health Connect change token for medical records, so each check re-reads them. A connected portal is checked in the background every 6 hours (WorkManager, one quiet notification; calm mode holds results back) |
| iOS      | SMART portal re-pull (refresh token or reconnect), HealthKit anchored and observer queries with background delivery (a quiet generic notification when the vault is locked), FHIR file, photo (camera or library) | `PREFER_IN_CLOUD` (iOS 27+) → on-device → glossary, applied by the app (the iOS SDK has no hybrid mode) | The photo's words are read by Apple Vision on the device, not by the model (Apple's on-device model takes no images); the calm-mode reminder is a quiet local notification at its time                             |

## Hearth: the family circle that lends its intelligence (PRV-14)

A patient's circle (Family circle in the app, `/circle`) shares facts, results, screening summaries
and alerts with the people who help, end to end encrypted, and lets a family device with Gemini Nano
answer the patient's trial questions when the patient's own device has no model.

- **Capability mailboxes, ciphertext only.** `circles/{128-bit id}/{hearthDocs|hearthInbox|hearthKeys|hearthPair}/{doc}`
  hold `{ ct, iv, v, updatedAt, expireAt, rk? }` and nothing readable; knowing the circle id is the
  capability, as with brief links. No rule reaches `users/{uid}`. The rules check shape, size, the
  server clock and each box's expiry; TTL policies are in `firebase/terraform/hearth.tf` (not applied).
- **Pairing.** The owner shows a QR code (drawn on the device) or a 16-character code (80 bits, 15
  minutes). Both devices then show the same six digits (a SAS over both devices' public keys); the
  people compare them before the owner admits the new device.
- **Keys.** ECDH P-256 boxes (HKDF-SHA256, AES-256-GCM) and ECDSA P-256 signatures: Web Crypto,
  java.security on Android, CryptoKit on iOS, byte-compatible (`packages/conformance/hearth/crypto.json`).
  Every message is signed by its writer; the roster must verify under the owner key pinned at pairing.
- **Roles.** Owner; caregiver (sees facts and results, suggests changes the patient approves one by
  one); viewer (alerts only: viewers never receive the full key and never host). Removing a member
  rotates every key to a new circle id at once.
- **The privacy ladder.** This device, then a trusted family device (the same de-identified
  `buildJudgePrompt` batch, sealed to the host's roster key; the host runs it with `ONLY_ON_DEVICE`;
  the requester runs the same fail-closed validator; a timeout or refusal stays Unknown; the host also
  runs the on-device audit on its own definite answers, and the requester keeps only what both readings
  agree on), then the
  opt-in de-identified cloud, then rules only. The capability badge says "AI on Ana's laptop:
  end-to-end encrypted, never the cloud"; the ledger records the rung and shows "0 bytes sent to any
  cloud model". Routing and host selection are conformance vectors (`ladder.json`, `hosts.json`).
- **The patient decides what is shared.** Two switches in the Family circle: facts, results and the
  screening summary; and Daily Pulse. Turning one off withdraws what the circle holds of that kind (a
  sealed, empty write) and caregivers see a plain "isn't sharing this right now" line; turning it back
  on shares again. Red-flag alerts are never covered by the switches. A circle saved before the Pulse
  switch existed keeps an earlier "off" for Pulse too (fails closed), and every membership change runs
  one at a time, only in the profile it started in, so a late share never undoes a switch or lands in
  another profile's circle.
- **Daily Pulse in the circle.** The patient's device shares the last 14 days of Pulse with the owner
  and caregivers (level, worst rating per symptom, temperature; never the patient's words). Viewers get
  alerts only.
- **Alerts.** `publishCircleAlert(kind, messageKey, params)` (web `useCircleAlerts()`, Android
  `HearthController.publishCircleAlert`, iOS `HearthController.publishCircleAlert`) is the integration
  point for Daily Pulse's red flag: a newly saved RED check-in sends one quiet alert (web
  `PulseAlertBridge`, Android `pulse.onRedFlag`, iOS `PulseAlertBridge` in `HearthWiring`). Alerts carry message keys only, so the lock screen says just "Inclusion:
  Rosa may need a call."; tapping the notice opens the Family circle at the alert, with a "Call the
  clinic" button (the owner sets the clinic phone in the circle).
- **Direct link (WebRTC fast path).** When two members are open at the same time, a WebRTC data
  channel opens between them; the relay goes only over it, and shared documents go over it at once
  as well as to the mailbox (which keeps them for members who are offline). Signalling (hello, offer,
  answer; ICE candidates inside the SDP, gathered first) is ordinary inbox ciphertext: signed by its
  writer, sealed to the recipient's roster key, acted on only when the roster key verifies it. The
  signed offer and answer carry the DTLS fingerprint: the SDP must state exactly that one SHA-256
  fingerprint, and the certificate the platform saw on the wire must match it, or the link closes.
  Frames are mailbox items moved as they are (still sealed and signed). Public STUN only
  (`stun.l.google.com`), no TURN relay, so nothing new holds data; with no direct path the mailbox is
  used automatically. The circle shows each member's route ("Direct link" or "Through the mailbox"),
  and the ledger records the STUN lookup, the signals (not patient data) and every frame under
  `peer-to-peer (WebRTC)`. Vectors: `packages/conformance/hearth/direct.json`. In the demo, the
  simulated laptop links over a real `RTCPeerConnection` inside the tab (local addresses, no STUN).
- **Demo.** "Pair a simulated family laptop" pairs, for real, a second device that lives in the same
  browser tab (the browser plays Rosa's phone without a model; the laptop answers with this browser's
  model, or the prepared demo pack). Two demo tabs can also pair over Firestore: they are separate
  anonymous users, which capability mailboxes allow.

| Platform | Circle and sync                                                                                                                                                                                                                                                                                              | Relay client | Relay host                                             | Not yet                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ | ------------------------------------------------------ | ------------------------------------------------------------------- |
| Web      | Create, pair (QR, code, SAS), roles, revoke, sync, caregiver fact review, direct link (RTCPeerConnection, public STUN only)                                                                                                                                                                                  | Yes          | Yes (Gemini Nano in Chrome)                            | Push while closed (lane D)                                          |
| Android  | Create, pair (QR drawn and scanned with CameraX + ZXing, code, SAS), roles, revoke, sync of facts, results, the screening summary and Pulse (the patient's device publishes them), alerts with an in-app notice that opens the circle, caregiver view and fact review, direct link (`stream-webrtc-android`) | Yes          | Yes (Gemini Nano, with consent)                        | No simulated laptop in the demo (the direct link needs two devices) |
| iOS      | Create, pair (QR drawn with CoreImage, camera scan with VisionKit, code, SAS), roles (change by rotation), revoke, sync, caregiver fact review, alerts with a quiet notice                                                                                                                                   | Yes          | Yes (Apple's on-device model, `DeviceTask.relayJudge`) | Direct link (mailbox only)                                          |

### Hearth push: alerts that reach a family member while the app is closed

The server never learns what happened or who is ill. A push says only "Inclusion has an update"; the
app then fetches and decrypts the alert from the circle's mailbox.

- **Registration.** A device that turns alerts on writes its Cloud Messaging token to
  `circles/{id}/hearthPush/{slot}` (`token`, `ts`, `mac`, `updatedAt`, `expireAt` ≤ 30 days). The slot
  is an HMAC of the device id under the circle's alert key, so it has no uid and only members can
  derive it. No client can read tokens (rules: write-only, shape and size checked, `request.time`).
- **Only members count.** Every member derives the circle's push-auth key,
  `HKDF-SHA256(alertKey, salt "", info "inclusion-hearth-push-v1")`. It decrypts nothing, and the
  alert key can't be recovered from it. A member registers it once at `circles/{id}/hearthPushAuth/key`
  (create-only). Registrations and pings carry an HMAC under it with a fresh timestamp. `hearthPushCap`
  deletes any registration no member signed, and keeps the newest 20 per circle. `hearthPing` ignores
  any ping no member signed.
- **Pings.** Raising an alert (`publishCircleAlert` on web and Android, `HearthCircle.publishAlert` on
  iOS) also writes `circles/{id}/hearthPing/{id}` (`slot`, `ts`, `mac`). The `hearthPing` function
  deletes the ping, then sends one generic notification to the circle's other devices, excluded by
  slot and by token, and prunes dead tokens.
- **Limits that never lose an alert.** Each sender slot has its own budget: timestamps only move
  forward, one ping per 10 s, 12 per hour. Each circle has one push per 30 s and a hard cap of 30 per
  hour, whoever sends. A ping that can't go now becomes the circle's single pending push, and
  several such pings coalesce into it. `hearthPushFlush` runs every minute and sends any pending push
  that is due. No function sleeps.
- **The message.** It is the same for every circle: data `{t: "hearth"}`. Web and Android show the
  generic text from their own catalog. iOS shows an APNs alert whose text keys
  (`hearthPush_title`, `hearthPush_body`) come from the app's string catalog.
- **Ledger.** `HEARTH_PUSH_REGISTRATION` covers the token request, the slot write or removal and the
  auth key. `HEARTH_PUSH_PING` covers each ping. Both are class `NONE`, with no patient data.
- **Formats.** `packages/conformance/hearth/push.json` is checked by the function, web, Android and
  iOS tests.

| Platform | Token and permission                                                         | Notice when closed                                                                   | Turn on                                                            |
| -------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Web      | `firebase/messaging` behind a port, VAPID key from `VITE_FIREBASE_VAPID_KEY` | `/hearth-push-sw.js` (own scope, generated from the catalogs, never reads a payload) | Family circle page, per circle                                     |
| Android  | `firebase-messaging`, POST_NOTIFICATIONS with the quiet-notice explainer     | "Family circle alerts" channel, same generic text even unlocked                      | Family circle screen (one switch for the device)                   |
| iOS      | `FirebaseMessaging` after APNs registration, `UNUserNotificationCenter`      | APNs alert with catalog keys; quiet in the foreground                                | `AppModel.hearthPush` is ready; the SwiftUI Hearth screen wires it |

**Steps that need the console (Terraform can't do them).**

1. **APNs auth key.** In the Apple Developer portal, go to Certificates, IDs & Profiles, then Keys, and
   create a key with "Apple Push Notifications service (APNs)". Download the `.p8` file (you can
   download it only once). Note the Key ID and your Team ID. In the Firebase console, open Project
   settings, then Cloud Messaging, then the Apple app `app.inclusion`. Under "APNs Authentication
   Key", upload the `.p8` with the Key ID and Team ID. Make sure the App ID `app.inclusion` has the
   Push Notifications capability.
2. **Web Push (VAPID) key.** In the Firebase console, open Project settings, then Cloud Messaging,
   then "Web configuration" and "Web Push certificates". Click "Generate key pair" and copy the
   public key. Set it as `VITE_FIREBASE_VAPID_KEY` in `apps/web/.env.local`, and as the GitHub
   repository variable `FIREBASE_VAPID_KEY` for the deploy workflow. This is a public key, not a
   secret. Without it, the web shows "can't get alerts while Inclusion is closed".
3. **Apply and deploy.** Run a targeted `terraform plan` and `apply` for the new APIs, the TTL fields
   and the rules release. Then deploy the functions (`hearthPing`, `hearthPushFlush`, `hearthPushCap`)
   through CI.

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
