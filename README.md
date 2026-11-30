<p align="center">
  <img src="brand/png/inclusion-icon-rounded-256.png" width="112" alt="Inclusion: a figure stepping through an open door into the light">
</p>

<h1 align="center">Inclusion</h1>

<p align="center">
  <strong>The private co-pilot for life with cancer.</strong><br>
  <em>The cloud reads medicine. Your phone reads you.</em>
</p>

<p align="center">
  <a href="https://github.com/rogerjeasy/inclusion/actions/workflows/ci.yml"><img alt="CI: web, Firebase, Android and iOS" src="https://github.com/rogerjeasy/inclusion/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/license-Apache--2.0-2D6A5A"></a>
  <img alt="Firebase AI Logic hybrid inference" src="https://img.shields.io/badge/Firebase%20AI%20Logic-hybrid%20inference-DD2C00?logo=firebase&logoColor=white">
  <img alt="Platforms: web, Android and iOS" src="https://img.shields.io/badge/platforms-web%20%C2%B7%20Android%20%C2%B7%20iOS-0B2B26">
  <img alt="Five languages" src="https://img.shields.io/badge/languages-EN%20%C2%B7%20FR%20%C2%B7%20ES%20%C2%B7%20DE%20%C2%B7%20IT-F2A65A">
</p>

<p align="center">
  <strong><a href="https://youtu.be/W30hawlQWeQ">Watch the demo (3:00)</a></strong> ·
  <strong><a href="https://inclusion-2fd28-app.web.app">Open the live app</a></strong> ·
  <a href="#try-it-in-five-minutes">Try it in five minutes</a> ·
  <a href="#inference-is-routed-by-data-class">How hybrid works</a> ·
  <a href="#evidence">Evidence</a> ·
  <a href="#what-is-real-and-what-is-not">What is real</a><br>
  <sub>No account needed. The demo patients are synthetic; the trials are real.</sub>
</p>

Her scan results reach her phone at 11 p.m., before her doctor has called. A new drug is prescribed, and nobody
mentions that taking it rules out clinical trials she could have joined. Tools that could help usually start by
asking for her medical records.

**Inclusion does the reading where the records already are.** The cloud turns _public_ medicine into checklists
once, for everyone. The patient's own device applies them to her, privately, every day. Twenty seconds a day helps
her report symptoms, understand new results and prepare for visits, and keeps her trial options up to date.

<p align="center">
  <a href="https://youtu.be/W30hawlQWeQ">
    <img src="brand/screenshots/demo-video.png" width="860" alt="Watch the 3-minute Inclusion demo on YouTube. The iPhone app shows a red card in Daily Pulse, with the clinic's number above Call your oncology team now">
  </a><br>
  <sub><b><a href="https://youtu.be/W30hawlQWeQ">▶ Watch the 3-minute demo on YouTube</a></b><br>Real on-device AI in the iOS simulator, and real cloud Gemini calls from a local build of the web app (sped up 20×). Edited for time, with an AI-generated voice.</sub>
</p>

> **The idea in one line:** inference is routed by **data class**, not by convenience. What the data _is_ decides
> where the AI may run, the patient can see that decision, and **no model ever decides** a match or an alarm.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="brand/screenshots/daily-pulse-red.png" width="100%" alt="Daily Pulse: a red card headed Call your oncology team now, with the button to call the clinic above it, because a temperature of 38.0 °C or higher during cancer treatment needs same-day advice"><br>
      <sub><b>Daily Pulse.</b> “Felt hot last night 38.4” leads to a red card with the clinic's number first. Published rules raise the alarm, never the model.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="brand/screenshots/new-results-report.png" width="100%" alt="New results: a CT report marked Read on this device only, its What changed since last time sentences highlighted and copied word for word, and questions for the care team"><br>
      <sub><b>Results Before the Call.</b> What changed, word for word from her report, with questions for her care team. Never an interpretation.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="brand/screenshots/door-check-alert.png" width="100%" alt="Before the first dose: starting capecitabine would close 2 trials that are open to you today, including one 6 km away"><br>
      <sub><b>Visit Loop and Door Check.</b> Her visit summary says “start capecitabine”. Inclusion shows which trials that would close, <i>before the first dose</i>.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="brand/screenshots/crossroads.png" width="100%" alt="Crossroads: treatment paths side by side, each with the trials open today, those it would close, and those still open after six months"><br>
      <sub><b>Crossroads.</b> Not what to choose, but what each choice leaves open, for a conversation with her oncologist.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="brand/screenshots/privacy-ladder.png" width="100%" alt="Where your trial questions are answered: this device, a trusted family device (in use: Ana's laptop), the cloud backup if turned on, then rules only. 0 bytes sent to any cloud model"><br>
      <sub><b>Family circle.</b> With no AI model on her phone, a family laptop can answer, end-to-end encrypted. This demo uses a simulated laptop.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="brand/screenshots/how-answers-were-reached.png" width="100%" alt="How each answer was reached: 148 by rules on this device, 583 answered in advance for this synthetic patient, 0 by AI on this device, 0 by cloud AI, 510 still open"><br>
      <sub><b>Every answer shows its source.</b> This browser had no on-device model, so 510 questions stayed open instead of being guessed.</sub>
    </td>
  </tr>
</table>

<sub>All six were captured on 30 November 2026 from a local build with the synthetic patient Rosa, in a browser with no on-device model. Counts change with the date and the trial list.</sub>

## The problem

- **Symptoms go unreported between visits.** In a randomized trial, electronic symptom monitoring during
  chemotherapy raised median overall survival from **26.0 to 31.2 months**
  ([Basch et al., JAMA 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5817466/)). That is evidence for this kind of
  monitoring. Inclusion itself has not been clinically tested.
- **Results can arrive before the call.** Potentially cancer-diagnostic results seen this way carry higher odds of
  added worry (OR 1.55, [Suresh et al., JAMA Netw Open 2026](https://doi.org/10.1001/jamanetworkopen.2026.40246)).
- **Trial options close silently.** About **7 in 100** US adults with cancer take part in a treatment trial
  ([Unger et al., 2024](https://pubmed.ncbi.nlm.nih.gov/38564681/)). Trials often exclude people who have had
  certain treatments, so starting a new drug can close one.

## Inference is routed by data class

Inclusion uses all four Firebase AI Logic inference modes, each for a stated reason. This table covers the web and
Android apps and the operator console. iOS applies the same policy [its own way](#one-engine-three-platforms).

| Data class               | Examples                                             | Where the AI runs                                                                                                                                                                                                 | Why                                                                            |
| ------------------------ | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **Public, heavy**        | Turning trial criteria into checklists               | `ONLY_IN_CLOUD`, in the [operator console](apps/console/src/infra/model.ts)                                                                                                                                       | A strong model runs once per trial, and every patient shares the result        |
| **Public, interactive**  | “What is a CEA test?”                                | `PREFER_IN_CLOUD` → device → built-in glossary ([web](apps/web/src/infra/model/explainer.ts), [Android](apps/android/infra/src/main/kotlin/app/inclusion/infra/egress/ExplainerGateway.kt))                       | No patient data in the question, so the stronger model goes first              |
| **De-identified**        | Trial questions that rules can't settle              | `ONLY_ON_DEVICE`, or `PREFER_ON_DEVICE` if she turns on the cloud backup ([web](apps/web/src/infra/model/aiLogic.ts), [Android](apps/android/infra/src/main/kotlin/app/inclusion/infra/egress/AiLogicGateway.kt)) | **Her privacy setting is the inference mode**                                  |
| **De-identified, retry** | A device answer that failed its checks               | `ONLY_IN_CLOUD`, once, only with the backup on ([`screening.ts`](apps/web/src/application/patient/screening.ts))                                                                                                  | The cloud is asked again only where the device fell short                      |
| **Private, raw**         | Her own words, report photos, visit summaries        | `ONLY_ON_DEVICE`, with no cloud path ([web](apps/web/src/infra/model/aiLogic.ts), [Android](apps/android/infra/src/main/kotlin/app/inclusion/infra/device/OnDeviceModel.kt))                                      | It can identify her                                                            |
| **Decisions**            | Matches, red alerts, ranking, Door Check, Crossroads | **No model**                                                                                                                                                                                                      | Safety-critical, so it is rule-based and tested the same way on every platform |

One screen can use two modes. In **New results**, her CT report is read on the device only, while “What is a CEA
test?” may go to the cloud. That prompt can only be built from a [public table of tests](apps/web/src/domain/results/tests.ts),
so her results can't be added to it. **In the demo, these questions never go to the cloud;** only real accounts can use it for them.

### What happens to one trial question

```mermaid
flowchart LR
  Q[Trial question] --> R{Can rules settle it?}
  R -- yes --> A[Answer: rules, no AI]
  R -- no --> D{AI on this device?}
  D -- yes --> V[Fail-closed validator]
  V -- "device says yes or no" --> AU{On-device audit agrees?}
  AU -- yes --> A2[Answer, labelled with its source]
  D -- no --> F{Trusted family device?}
  F -- "yes, end-to-end encrypted" --> V2[Same validator, plus the host's audit]
  V2 -- accepted --> A2
  F -- no --> C{Cloud backup on?}
  C -- "yes, de-identified summary only" --> V3[Same validator]
  V3 -- accepted --> A2
  C -- no --> O[Stays open: a question for the care team]
  V -- failed --> B{Cloud backup on?}
  AU -- no --> B
  B -- yes --> V3
  B -- no --> O
  V2 -- failed --> O
  V3 -- failed --> O
```

1. **Rules go first.** [`settle.ts`](apps/web/src/domain/engine/settle.ts) answers simple questions such as “ECOG 0–2”
   or “ANC ≥ 1,500/mm³” without a model.
2. **Every model answer is checked.** If the [validator](apps/web/src/domain/engine/judge.ts) can't verify an answer,
   it becomes **Unknown**.
3. **The device checks itself.** The [audit](apps/web/src/domain/engine/audit.ts) asks again about each yes-or-no
   answer. The model must copy the fact's value and compare it. If the two readings disagree, the answer is dropped.
4. **The source is always shown:** rules, prepared in advance, this device, a family device or the cloud.

<p align="center">
  <img src="brand/screenshots/evidence-trail.png" width="720" alt="Evidence trail: the trial's ECOG rule as written, settled by the rules on this device with no AI, using the fact ECOG 1 and the line it came from"><br>
  <sub><b>Evidence trail.</b> The trial's own wording, how the question was settled, and the line in her record.</sub>
</p>

## Try it in five minutes

Open the **[live app](https://inclusion-2fd28-app.web.app)** and choose **Try the demo**. There is no sign-up, and each
demo is private to you. If the app says a new version is ready, choose **Update now** first. **Use Rosa** for these steps.

1. **Check trials.** Choose **Use Rosa**, then **Confirm all and check trials**. Her facts are checked against 485
   recruiting trials. **How each answer was reached** shows what rules, prepared answers, AI and the cloud each did.
2. **Raise a red alert.** In **Daily Pulse**, choose **Use Rosa's words (demo)**, **Read my words on this device**,
   **Use these**, then **Save today's check-in**. The red card puts the clinic's number first. _With Gemini Nano, the
   model also turns her words into graded symptoms, each with a quote. Without it, a simple rule reads only the
   temperature, and the alert is still red._
3. **Watch trial doors close and reopen.** In **New results**, choose **Show me results with explanations**, **Check
   the synthetic portal**, then **Add these values to my facts**. Her low ANC of 0.9 closes doors. Check the portal
   again and add those values too: an ANC of 1.8 reopens them. When we tested it, **13 trials** closed and all 13
   reopened. The second delivery also has the CT report.
4. **Catch a decision in time.** In **Visits**, choose **Use the synthetic After-Visit Summary**, choose **Confirm** on
   each item, then **Save confirmed items**. The **Before the first dose** alert shows which trials capecitabine would close.
5. **Compare paths.** **Crossroads** opens with paths from Rosa's story. Compare what each one closes and leaves open.
6. **Borrow a family laptop's AI.** In **Family circle**, choose **Pair a simulated family laptop**. Then open
   **Privacy** to see which step is in use, and the **Privacy ledger** of requests.

**To use the on-device AI,** use desktop Chrome with Gemini Nano on Windows 10 or 11, macOS 13 or later, or Linux.
It needs about 22 GB of free storage, and either more than 4 GB of graphics memory or 16 GB of RAM. The **Privacy**
page shows whether your browser is ready. Every step above also works without it, with more questions left open.

## Evidence

We publish the numbers that don't flatter us, too. **Unsafe** means false reassurance: a criterion shown as met when
it isn't, or isn't known. Our target was at most 5%. **Unknown** is the safe outcome: it becomes a question for the
care team.

| On-device model and test set                                                        | Unsafe                             | Agreement | Unknown   |
| ----------------------------------------------------------------------------------- | ---------------------------------- | --------- | --------- |
| Gemini Nano in Chrome, **before** the rules step and audit (20 Nov) · 141 questions | 8.5%                               | 61.0%     | –         |
| **Gemini Nano in Chrome, full app pipeline (25 Nov)** · 141 questions               | **0.0%** (0 of 141; 95% CI 0–2.7%) | 63.8%     | about 50% |
| Apple's on-device model, full iOS pipeline **run on a Mac** · 141 questions         | 0.7% (1 of 141; 95% CI 0.1–3.9%)   | 48.9%     | 61.7%     |
| Gemini Nano on **physician-labelled** TrialGPT data · 489 held-out pairs            | 0.0% (95% CI 0–0.8%)               | 32.9%     | 97.8%     |
| Rules only, no model · 141 questions                                                | 0.0%                               | 32.6%     | 81.6%     |

**How to read it.** Safety improved because the app learned to say “I don't know”. It can check numbers and drop
answers it can't confirm, but about half the questions still go to the care team. The two web runs used different
Chrome versions, and Nano's answers vary between runs, so not all of the change comes from the new steps.

- **The 141 questions are synthetic and were labelled by the author**, not by clinicians.
- **TrialGPT is a stress test outside our scope.** Its patients have general medical conditions, while our facts cover
  breast and lung cancer. Its agreement is close to rules alone (32.3%), so **it shows caution, not matching skill**.
- **We compared five designs on the same model** before choosing this audit, and
  [published the ones that lost](eval/RESULTS.md#the-on-device-audit-2026-11-25). Asking the same prompt twice helped
  least, because the model repeated its own arithmetic mistakes.
- **Not measured:** the cloud model, Gemini Nano on Android, and an iPhone. Those rows say so in the app's
  **Model Report Card** as well.

Methods, errors and raw results: **[`eval/RESULTS.md`](eval/RESULTS.md)**.

## One engine, three platforms

Each app has its own native interface and the same rules engine, written in TypeScript, Kotlin and Swift. Shared
[conformance vectors](packages/conformance) hold the three to the same answers, and CI checks them on every push.

|                    | Web                                       | Android                                                         | iOS                                                 |
| ------------------ | ----------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------- |
| **Built with**     | React PWA                                 | Kotlin, Jetpack Compose                                         | Swift, SwiftUI                                      |
| **On-device AI**   | Gemini Nano, through Firebase AI Logic    | Gemini Nano, through Firebase AI Logic (`firebase-ai-ondevice`) | Apple's `SystemLanguageModel`, called directly      |
| **Cloud AI**       | Firebase AI Logic                         | Firebase AI Logic                                               | Firebase AI Logic's `GeminiLanguageModel` (iOS 27+) |
| **Hybrid routing** | Firebase SDK modes                        | Firebase SDK modes                                              | The same policy, applied by the app                 |
| **Records**        | SMART on FHIR sandbox, FHIR files, photos | Also Health Connect                                             | Also Apple Health Records                           |

**Android uses Firebase AI Logic's hybrid modes directly.** [`AiLogicGateway.kt`](apps/android/infra/src/main/kotlin/app/inclusion/infra/egress/AiLogicGateway.kt)
maps the patient's privacy setting to `ONLY_ON_DEVICE` or `PREFER_ON_DEVICE`, and uses `ONLY_IN_CLOUD` for a retry.
[`ExplainerGateway.kt`](apps/android/infra/src/main/kotlin/app/inclusion/infra/egress/ExplainerGateway.kt) uses
`PREFER_IN_CLOUD` for public questions. The Android app has the same main features as the web and iOS apps, plus Health
Connect. On 30 November, it ran in the Android 16 emulator with Rosa's data. Daily Pulse showed the red alert, and her
low blood count affected the same **13 trials** as on the web and iOS. The emulator has no Gemini Nano, so this tested
the app and its rules, not its AI. The demo video shows the web and iOS apps.

**Why iOS differs.** firebase-ios-sdk 13 removed `HybridModel` and points developers to Apple's Foundation Models
framework with Firebase's `GeminiLanguageModel`. Every iOS model call goes through
[one adapter](apps/ios/InclusionInfra/Sources/InclusionInfra/AILogic.swift), and a test fails if a model session is
opened anywhere else. Reading text from a photo also
happens on the device, outside Firebase AI Logic. On iOS, Apple Vision turns the photo into text for the model. On
Android, Gemini Nano reads the photo, and ML Kit reads the page so the app can check the model's quotes against it. [More on iOS](FEATURES.md#ios-and-firebase-ai-logic).

## Architecture

```mermaid
flowchart TB
  subgraph PUB["Public medicine: prepared once in the cloud"]
    CT[ClinicalTrials.gov] --> ING[Cloud Functions: import]
    ING --> CON["Operator console<br/>Firebase AI Logic, ONLY_IN_CLOUD"]
    CON --> GATE[Validation gates]
    GATE --> BUN["Trial bundle<br/>signed with Cloud KMS"]
  end
  subgraph DEV["Patient's device: web, Android or iOS"]
    REC["Records, photos and daily words"] --> READ[On-device reading]
    READ --> FACT["Facts she confirms"]
    FACT --> ENG["Rules engine<br/>matches, alerts, Door Check, Crossroads"]
    ENG <--> JUDGE["Checked AI answers"]
    ENG --> UI["Today · Doors · Records · Circle"]
    LED["Privacy ledger"]
  end
  BUN -- public download --> ENG
  JUDGE <-- "end-to-end encrypted" --> FAM["Trusted family device"]
  JUDGE -. "de-identified summary, only with the backup on" .-> GEM["Cloud Gemini<br/>via Firebase AI Logic"]
  FACT -- "encrypted on the device first" --> FS[("Firestore: ciphertext")]
```

| Firebase and Google Cloud         | What it does here                                                                                                                                    |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AI Logic**                      | Hybrid inference on web and Android, cloud inference on iOS, and turning trial criteria into checklists                                              |
| **App Check**                     | Enforced for AI Logic and callable functions, so only the real apps can use them. Firestore enforcement is written in Terraform but not applied yet. |
| **Authentication**                | Optional accounts, and a separate anonymous user for each demo                                                                                       |
| **Firestore**                     | Trial data, plus health data that was encrypted on the device first                                                                                  |
| **Cloud Functions and Cloud KMS** | Import, validate, build, sign and serve the trial list. **The functions run no AI.**                                                                 |
| **Remote Config**                 | Model names, limits and an off switch for the cloud backup                                                                                           |
| **Cloud Messaging**               | Family alerts that say only “Inclusion has an update”                                                                                                |
| **Hosting and Terraform**         | The web app and console, with the cloud infrastructure defined in [code](firebase/terraform)                                                         |

## Private by design

- **The server can't read her health data.** It is encrypted on the device before it is saved, and the
  [security rules](firebase/firestore.rules) reject extra fields. **No rule lets one user read another user's data.**
- **Only a de-identified summary can go to a cloud model,** and only with the cloud backup on. Real accounts start
  with it **off**. Synthetic demos start with it **on**, to show the hybrid path.
- **She can check for herself.** **See exactly what would leave** previews the summary. The **Privacy ledger** lists
  each request with its size and type of data, and **Erase everything now** clears the app.
- **The family circle is end-to-end encrypted.** People compare six digits when pairing, and removing someone
  changes every key. She chooses whether to share her facts and results, and her Daily Pulse. Alerts that she may
  need a call always go to the circle.
- **The wording stays honest.** Inclusion says “possible match: only the study team can confirm”, never “eligible”,
  and “Keep logging. Call if anything changes”, never “you're fine”.

These rules apply to every change, whether a person or an AI agent makes it: **[`AGENTS.md`](AGENTS.md)**.

## What is real, and what is not

| Part                                             | In this submission                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Trials**                                       | **Real:** 485 recruiting US breast and lung (NSCLC) trials from ClinicalTrials.gov, in the list built on 23 November 2026. Check the registry for updates.                                                                                                                                                                                                                                                                                                                                   |
| **Patients, records, portal and clinic**         | **Synthetic**, and labelled that way in the demo. The demo never uses real patient data.                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Rules, Door Check, Crossroads and red alerts** | **Live**, on your device, with no model                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **On-device AI**                                 | **Live** where the model is available. Otherwise, the app says it isn't.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Demo trial answers**                           | **Some are prepared.** Gemini Nano (Chrome 157) answered these in advance, **before the audit existed**, so the 0.0% result doesn't cover them. They apply only while a patient's summary is exactly the same, so they expire as dates change. On 30 November they worked for Rosa but had expired for Daniel and Mei. Without a refresh, Rosa's will also have expired by 9 December. Questions without a prepared answer go to a live model if one is available; otherwise they stay open. |
| **Cloud AI**                                     | **Works on the web, but its accuracy has not been measured.** On 30 November, a local build of the web app made 123 cloud Gemini calls through Firebase AI Logic with no errors and handled 610 questions, as the video shows. We have not confirmed that iOS cloud AI works end to end. Cloud use depends on the project's credit and spending cap. If a call fails, trial questions stay open and explanations fall back to the device or glossary.                                        |
| **Family laptop**                                | **Simulated in the demo**, in the same browser tab. It runs the real pairing and encryption steps, but may use prepared answers. Two separate devices can also pair.                                                                                                                                                                                                                                                                                                                         |
| **Android and iOS**                              | **Both are implemented and pass CI:** Android builds and runs its unit tests, and iOS runs its core package tests. On 30 November, Android ran in the Android 16 emulator (rules only, because it has no Gemini Nano). iOS ran in the iPhone 18 Pro simulator with Apple's real on-device model. The video shows iOS. **Neither app has been tested on a physical phone with on-device AI, and cloud AI has not been confirmed end to end in either app.**                                   |
| **Clinical review**                              | **Not done yet.** Inclusion is a prototype, **not a medical device or medical advice**. Clinicians need to review the triage rules and Door Check before patients use it.                                                                                                                                                                                                                                                                                                                    |

See [NOTICE](NOTICE) for third-party data and terms, including ClinicalTrials.gov, LOINC and PRO-CTCAE.

## Free for patients, and built to last

Patient-side AI is designed to run on devices people already own, with the cloud as an optional backup. The main
cloud AI cost is preparing trials, so it grows with the number of **trials**, not patients. That is how we plan to
keep Inclusion free for patients. **Ranking will never be for sale.** None of these plans has customers yet:

- **Oncology practices** could receive symptom summaries that patients approve and encrypt. Collecting
  electronic patient-reported outcomes is required, in phases, in
  [CMS's Enhancing Oncology Model](https://www.cms.gov/eom-frequently-asked-questions).
- **Trial sites** could receive patient-started referrals with the evidence but no raw records, after ethics (IRB) and
  legal review. Of the phase 2 and 3 trials studied, 19% stopped early or under-enrolled because of poor recruitment
  ([Carlisle et al., 2015](https://doi.org/10.1177/1740774514558307)).
- **Patient foundations** could offer their own branded version, and **researchers** could license the trial checklists.

**Next:** clinician review, testing on phones, then colorectal, prostate and blood cancers. Daily Pulse, New results
and Visits are not tied to one cancer type. Only trial matching has to be added cancer by cancer.

## For judges: where to look

| Criterion                        | Start here                                                                                                                                                                                                                                |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Technological implementation** | [Routing by data class](#inference-is-routed-by-data-class), the [on-device audit](apps/web/src/domain/engine/audit.ts), the [shared test vectors](packages/conformance) and the [results](eval/RESULTS.md)                               |
| **Design**                       | The [five-minute demo](#try-it-in-five-minutes): four areas (**Today, Doors, Records, Circle**), five languages, light and dark themes, and [accessibility rules](AGENTS.md#3-responsive-layout-any-screen-nothing-overlaps-or-overflows) |
| **Potential impact**             | [The problem](#the-problem), daily tools for patients and families, and [how it stays free](#free-for-patients-and-built-to-last)                                                                                                         |
| **Quality of the idea**          | Bring public knowledge to private data: the privacy setting _is_ the inference mode, and [families can share on-device AI](FEATURES.md#hearth-the-family-circle-that-lends-its-intelligence-prv-14)                                       |

## Run it yourself

You need Node 22 or later and pnpm 9. These commands need no Firebase project, because the tests use stand-ins.

```sh
git clone https://github.com/rogerjeasy/inclusion.git && cd inclusion
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

On 30 November 2026, all **1,932** web, console, functions, shared-package and evaluation tests that ran locally
passed. Eight more need the Firestore emulator. CI runs the emulator, Android and iOS tests separately.

To **run** the app, add your Firebase web settings and an App Check key (or a debug token registered to your own
project) to `apps/web/.env.local`, as described in [`apps/web/.env.example`](apps/web/.env.example). Then run
`pnpm dev:web`. [DEVELOPMENT.md](DEVELOPMENT.md) covers Android, iOS, the emulators, deployment and AI costs.

| Path                                                                             | What it contains                                               |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| [`apps/web`](apps/web) · [`apps/android`](apps/android) · [`apps/ios`](apps/ios) | The three patient apps                                         |
| [`apps/console`](apps/console)                                                   | The operator console that prepares and reviews trials          |
| [`packages/schema`](packages/schema) · [`packages/trials`](packages/trials)      | Data formats, trial parsing and validation gates               |
| [`packages/conformance`](packages/conformance)                                   | Shared tests for the three engines                             |
| [`functions`](functions) · [`firebase`](firebase)                                | Cloud Functions, security rules and their tests, and Terraform |
| [`eval`](eval)                                                                   | Test sets, evaluation code and results                         |

**More:** [every feature, by platform](FEATURES.md) · [development guide](DEVELOPMENT.md) · [rules for every change](AGENTS.md)

## License

[Apache-2.0](LICENSE), with third-party terms in [NOTICE](NOTICE). Built for the
[Firebase Hybrid AI Hackathon](https://firebasehybridaihackathon.devpost.com) (#BuildHybridAI 2026).
