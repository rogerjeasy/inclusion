# Evaluation results

Harnesses for E1 to E4 live in `benchmarks/` and `scripts/`. Results are published here.
Target: unsafe-error rate <= 5% (measured after the fail-closed validator).

## Model selection: 2026-11-14

`scripts/select-models.ts` runs Inclusion's two cloud tasks **through Firebase AI Logic** (Gemini
Developer API backend, App Check enforced) on synthetic, public-style data only. Raw replies:
`results/model-selection-2026-11-14.json`. Candidates came from the project's live model list;
retired models (`gemini-2.5-flash`, `gemini-2.5-pro`: "no longer available to new users") were dropped.

This is a **selection screen** (2 trials, 10 judge questions), not the E1-E4 evaluation. It separates
models on reliability and latency; quality differences between the top models need E1-E4.

### Compiler (`compiler_model`): `gemini-4-argon`

2 trials x 2 passes (prompt A + reworded prompt B). T2 contains precision traps: an
"LVEF >= 50% _or_ institutional LLN" threshold that must stay a soft question (a hard `lvef >= 50`
would wrongly exclude eligible patients) and criteria with drug-specific exceptions.

| Model                  | Valid | Recall | Precision | Spans (G3) | Agree (G4) | p50        | Notes                                                                     |
| ---------------------- | ----- | ------ | --------- | ---------- | ---------- | ---------- | ------------------------------------------------------------------------- |
| **gemini-4-argon**     | 100%  | 100%   | 100%      | 100%       | 100%       | **11.2 s** | Fastest; 100% agreement in every run                                      |
| gemini-pro-latest      | 100%  | 100%   | 100%      | 100%       | 100%       | 22.8 s     | Alias: target can change under us; avoided for reproducibility            |
| gemini-3.1-pro-preview | 100%  | 100%   | 100%      | 100%       | 100%       | 31.6 s     | 88% agreement in an earlier run                                           |
| gemini-4-hydrogen      | 100%  | 100%   | 100%      | 100%       | 100%       | 28.2 s     | 88% agreement in an earlier run                                           |
| gemini-4-carbon        | 75%   | 64%    | 100%      | 100%       | 50%        | 36.6 s     | One pass failed: server "Timeout has expired"; 45 s p50 in an earlier run |
| gemini-3.8-flash       | 50%   | -      | -         | -          | -          | 55-180 s   | 503 deadline exceeded (earlier run)                                       |

All models avoided the LVEF trap (precision 100%). Pro-class models require App Check enforcement on
AI Logic (`403: To access this model, you must enforce Firebase App Check`).

### Judge cloud backup (`judge_cloud_model`): `gemini-3.5-flash-lite`

3 runs x 2 batches x 5 questions; traps: negation, date arithmetic against `now`, a unit threshold,
and UNKNOWN facts that must not be guessed. 8 s timeout (`judge_timeout_ms`).

| Model                     | Accuracy | Unsafe | Within 8 s | p50       | Max   |
| ------------------------- | -------- | ------ | ---------- | --------- | ----- |
| **gemini-3.5-flash-lite** | 100%     | 0%     | 100%       | **1.3 s** | 2.4 s |
| gemini-3.1-flash-lite     | 100%     | 0%     | 100%       | 1.5 s     | 2.8 s |
| gemini-4-hydrogen         | 100%     | 0%     | 100%       | 4.5 s     | 5.4 s |
| gemini-3.6-flash          | 100%     | 0%     | 100%       | 4.8 s     | 5.3 s |
| gemini-3.5-flash          | 100%     | 0%     | 100%       | 5.4 s     | 6.4 s |
| gemini-3.8-flash          | 100%     | 0%     | 100%       | 6.7 s     | 7.4 s |
| gemini-3.7-flash          | 100%     | 0%     | 100%       | 7.0 s     | 7.6 s |
| gemini-flash-latest       | 73%      | 0%     | 67%        | 7.0 s     | 7.3 s |

Equal accuracy and zero unsafe errors across the top group, so latency decides: the cloud backup is
what a judge sees on a browser without Gemini Nano, and a 30-trial shortlist is ~6+ judge calls.
Flash-Lite leaves 3x headroom under the timeout; the Flash models run within 0.4-1 s of it.

### Findings that change the build

- The judge prompt must pin the citation format (fact **name**, not the `F1` line label): before it
  was pinned, most models cited `F5` and the validator (correctly) failed them closed to UNKNOWN.
- Fallbacks if a choice degrades: compiler `gemini-pro-latest`, judge `gemini-4-hydrogen`. Both live
  in Remote Config, so switching is a Terraform change to `firebase/remoteconfig.template.json`.
