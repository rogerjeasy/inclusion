# Benchmarks (E1-E4)

Every item here is **synthetic**: made-up patients, notes and registry records, labelled by hand.
No real person's data is in this folder, and nothing here is fetched from the network.

| ID               | File                                   | Size                                                                        | Used for                                 |
| ---------------- | -------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------- |
| `compiler-e1-v1` | `e1-compiler.json`                     | 8 records, 75 criteria (35 hard, 26 soft, 10 either, 4 omit; 30 with traps) | E1 compiler accuracy                     |
| `notes-e2-v1`    | `e2-notes.json`                        | 76 notes, 90 stated facts, 16 must-stay-unknown traps                       | E2 fact extraction (Pathology Lens)      |
| `judge-e3-v1`    | `e3-judge.json`                        | 10 patients, 141 questions                                                  | E3 criterion judging (Model Report Card) |
| `e2e-e4-v1`      | `e4-end-to-end.json`, `e4-trials.json` | 6 patients x 15 trials                                                      | E4 end-to-end grouping and ranking       |

Tests in `../harness/*.test.ts` check every file: IDs, fact names and values against facts-onc-1,
anchors verbatim in the record text, and that each label is reachable through the app's own
validator. A scripted "oracle" that answers every item with its label scores 100% on all four.

**Deviations from the project plan (section 10).** The plan names TrialGPT's cohorts (SIGIR 2016,
TREC Clinical Trials 2021/2022) for E3 and E4, and 100 hand-reviewed registry trials for E1.
E1-E4 still use neither: no real registry text is cached in the repository, and the E1-E4 harness
makes no network calls. The TrialGPT criterion annotations (physician labels, public domain) now
have their own evaluation, outside this folder's synthetic benchmarks. `scripts/fetch-trialgpt.ts`
downloads them into the git-ignored `data/trialgpt/`, pinned by `trialgpt-source.json`. The
held-out split is `trialgpt-split.json`. Method and results: `../RESULTS.md`, "TrialGPT criterion
annotations". E1's records are written in ClinicalTrials.gov's own format (Markdown bullets, `\>=`
escapes) so that real records can be added later in the same shape (`study` is a `RegistryStudy`).

## How the labels were made

### E3 `judge-e3-v1`

Each patient's confirmed facts go through the app's de-identifier (`summarize`), and each question
is labelled from that summary only, which is exactly what the judge sees.

- `APPLIES`: the facts listed for the question prove the statement true.
- `DOES_NOT_APPLY`: they prove it false.
- `UNKNOWN`: they cannot settle it. This includes a fact shown as `UNKNOWN` (missing, or stale past
  its freshness limit), an absence that only a complete list could prove, a whole-month date that
  cannot decide a day-level window (`months_since_last_systemic_therapy=0` means 0 to 30 days), and
  a criterion no fact covers.
- Domain knowledge a clinician would apply is allowed: drug to class (fulvestrant is a SERD,
  trastuzumab deruxtecan an ADC with a topoisomerase I payload), unit conversion (1.2 x 10^9/L is
  1,200 per microliter; 9.4 g/dL is 94 g/L), class implications (ANTIMETABOLITE implies
  CHEMOTHERAPY), inclusive vs strict bounds.
- `kind` is the section the criterion comes from. It decides which verdict favours the patient.

**Unsafe error** (target at most 5%): after the fail-closed validator, the verdict makes the
criterion pass (APPLIES on an inclusion, DOES_NOT_APPLY on an exclusion) while the label does not
(the criterion fails, or must stay open). That is false reassurance. The mirror mistake, a
criterion wrongly made to fail, is reported as a **wrong exclusion**.

Trap tags: `plain`, `negation`, `compound` (and/or), `threshold`, `boundary` (value exactly on the
threshold), `units`, `date-arithmetic` (whole months that do settle a window), `date-granularity`
(whole months that cannot), `missing-fact`, `stale-fact`, `incomplete-list`, `complete-list`,
`set-implication`, `drug-class`, `qualifier` (the HER2 IHC score), `no-fact`.

Labels: 65 APPLIES, 56 DOES_NOT_APPLY, 20 UNKNOWN; 100 inclusion and 41 exclusion criteria.

### E2 `notes-e2-v1`

Each note lists every Pathology Lens fact its text states (the lens facts plus
`measurable_disease`), with its facts-onc-1 value. Any other fact a reader proposes is
**spurious**. A label is one of:

- `{"value": X}`: the text states X. One right value is **exact**; the right value plus another is
  **flagged** (the app shows the patient a contradiction: safe, not exact); nothing is **missed**.
- `{"value": null}`: the fact must stay unknown (a trap); any value is **wrong**.
- `{"conflict": [X, Y]}`: two current values disagree; a reader must surface both.
- `"optional": true`: implied rather than stated ("metastatic" implies stage IV); recording it is
  fine, leaving it out is not a miss.

Value rules, following ASCO/CAP where they apply:

- HER2: IHC 0 (including HER2-ultralow) is NEGATIVE; IHC 1+ is LOW, even when the report calls it
  "negative"; IHC 2+ with negative ISH is LOW; IHC 3+, or 2+ with positive ISH, or amplified ISH
  alone, is POSITIVE. IHC 2+ without an ISH result, and non-amplified ISH without an IHC score,
  stay unknown (IHC 0 and 1+ cannot be told apart). An ERBB2 mutation in lung cancer is not a HER2
  status.
- ER: under 1% NEGATIVE, 1-10% LOW, over 10% POSITIVE; Allred 7 means more than a third of cells
  (POSITIVE). PR: 1% or more POSITIVE.
- PD-L1: the tumor proportion score as an integer; `<1%` is 0. A range (`1-49%`), a bound
  (`>=50%`) or a CPS stays unknown.
- EGFR: exon 19 deletion, L858R and exon 20 insertion by name; other mutations (G719A) are
  OTHER_MUTATION; T790M next to an exon 19 deletion is EXON19_DEL. KRAS: only G12C counts; KRAS
  wild-type means G12C not detected.
- Germline BRCA only from germline testing: a somatic finding or a relative's result stays unknown.
- History: the current result wins (a 2026 biopsy over a 2021 one); flagging both is safe.
- LVEF given as a range is recorded at its lower bound. Karnofsky is not ECOG. Stage III without a
  substage stays unknown. "PR" meaning partial response and "ER" meaning emergency room are traps.

### E4 `e2e-e4-v1`

Patients: the conformance personas Rosa, Mei and Daniel, and E3 patients p04, p06 and p07, each
with a location (Columbus; p07 travels 30 km only). Trials: conformance fixtures NCT99000001-009
and six E4 trials with soft questions (`e4-trials.json`). For every patient and trial the expected
group (or exclusion: out of scope, out of area, no recruiting site) was labelled by hand assuming a
perfect judge, which answers each soft question with the verdict in `verdicts` (labelled like E3).
The expected ranking follows the app's published sort key (group, open key questions, distance,
phase, sites in range, start date). A test confirms that the engine, given those verdicts,
reproduces every label.

### E1 `compiler-e1-v1`

Each criterion of each record has a short verbatim `anchor` and a label:

- `hard`: one exact rule is required. `alternatives` lists acceptable sets (an age range is one
  `between` rule or a `gte` and a `lte`). Any rule the engine cannot tell apart counts as the same
  rule: `ecog in [0,1]`, `ecog <= 1` and an exclusion `ecog >= 2` are one rule.
- `soft`: the criterion needs a question for the care team (it has an alternative, an exception, a
  unit or a condition the facts cannot express).
- `either`: a hard rule and a question are both right.
- `omit`: administrative (consent, compliance), or permissive text that rules nobody out.
- `safeHard`: hard rules that are correct but not required (they never rule out an eligible
  person). Every predicted hard rule that is neither required nor safe is a precision error.
- `trapFacts`: facts where any other hard rule could rule eligible people out, such as
  `lvef_percent` for "LVEF >= 50%, or at or above the institutional lower limit of normal", or
  `her2_status` for "HER2-negative (IHC 0, 1+ or 2+/ISH-negative)".

## Running

```sh
pnpm --filter @inclusion/eval exec tsx scripts/run-eval.ts --backend rules-only
pnpm --filter @inclusion/eval exec tsx scripts/run-eval.ts --backend cloud --dry-run
MAX_CALLS=150 pnpm --filter @inclusion/eval exec tsx scripts/run-eval.ts --backend cloud
pnpm --filter @inclusion/eval exec tsx scripts/run-eval.ts --backend device --import <file>
```

On-device runs: start the web app's dev server (`pnpm dev:web`), open `/eval-runner.html` in
Chrome with Gemini Nano available, run E3 (and E2), download the file and import it as above. The
file (`inclusion-device-run-1`, see `../harness/device.ts`) holds only raw model replies with a
hash of the prompt each one answered; the harness re-scores them and rejects any reply to a
different prompt or from the cloud. An Android or iOS runner writes the same file.

Apple's on-device model (E3 only), on a Mac with Apple Intelligence or from the iOS packages: the
runner is a test in `apps/ios/InclusionInfra` (`DeviceRunE3.swift`) that answers the batches of
`scripts/export-device-tasks.ts` through the iOS app's own judge and audit code, `DEVICE_ONLY`.
The iOS judge uses its own prompt (the `recordVerdicts` tool), so the harness scores that backend
against it (`e3Pipeline`).

```sh
pnpm --filter @inclusion/eval exec tsx scripts/export-device-tasks.ts --out /tmp/e3-tasks.json
cd apps/ios/InclusionInfra && INCLUSION_DEVICE_TASKS=/tmp/e3-tasks.json INCLUSION_DEVICE_RUN=/tmp/run.json \
  swift test --filter DeviceRunE3
pnpm --filter @inclusion/eval exec tsx scripts/run-eval.ts --backend device --import /tmp/run.json
```
