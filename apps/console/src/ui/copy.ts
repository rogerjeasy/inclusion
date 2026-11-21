// Console copy (staff only, English). One place for every string the console shows.
export const copy = {
  title: 'Inclusion Console',
  tagline: 'Compile public trial records into checklists. Only registry text is sent to the model.',
  signIn: 'Sign in with Google',
  signOut: 'Sign out',
  loading: 'Loading…',
  noAccess: (email: string | null) =>
    `${email ?? 'This account'} has no staff access. An admin can grant it with: node functions/scripts/staff.mjs grant admin ${email ?? '<email>'}`,
  signInFailed: 'Sign-in did not finish. Try again.',
  tabs: { compiler: 'Compiler', review: 'Review', drift: 'Drift', usage: 'Usage' },
  review: {
    heading: 'Review queue',
    empty: 'Nothing is waiting for review.',
    failed: 'Could not load the review queue. Refresh to try again.',
    refresh: 'Refresh',
    reason: {
      GATES: 'Failed a gate',
      AUDIT_SAMPLE: 'Random audit (already published)',
      PROBLEM_REPORT: 'Reported from the apps (already published)',
    },
    open: 'Review',
    back: 'Back to the queue',
    gone: 'This trial is no longer waiting for review.',
    findings: 'Gate results',
    noFindings: 'No gate failed.',
    summary: 'Plain summary',
    rules: 'Rules the device checks',
    questions: 'Questions for the on-device judge',
    burden: 'Burden profile',
    registry: 'Registry text (every span must be copied from here)',
    doubleCompile: 'Double compilation (gate G4)',
    agreement: (agreement: number, threshold: number) =>
      `The two compile passes agree on ${Math.round(agreement * 100)}% of the rules (publishing needs ${Math.round(threshold * 100)}%).`,
    onlyA: 'Rules only this compile found (check each against the registry):',
    onlyB: 'Rules only the second reading found (missing here?):',
    onlyMarker: 'only one pass found this',
    none: 'None.',
    rule: (id: string, kind: string, fact: string, op: string, value: string, key: boolean) =>
      `${id} · ${kind} · ${fact} ${op} ${value}${key ? '' : ' · not key'}`,
    accept: 'Accept and publish',
    reject: 'Reject',
    edit: 'Edit',
    cancelEdit: 'Cancel edit',
    saveEdit: 'Check and publish the edit',
    editHelp:
      'Edit scope, the summary, rules, questions and burden items. Identity, versions and sites cannot change. The gates run again before anything is published.',
    badEdits: 'That is not valid JSON with only scope, plainSummary, hard, soft and burden.',
    note: 'Note for the record (optional, no patient data)',
    override: 'I checked these warnings against the registry. Publish anyway.',
    working: 'Checking…',
    outcome: {
      PUBLISH: 'Published. It goes out with the next bundle.',
      REJECTED: 'Rejected. It stays out of every bundle until it is compiled again.',
      STALE:
        'The registry changed since this was compiled, so it was closed. The new version is queued.',
      BLOCKED: 'Not published: fix the problems below and try again.',
      NEEDS_OVERRIDE: 'Not published yet: confirm the warnings below first.',
    },
    error: 'The decision did not go through. Check your connection and try again.',
    warnings: 'Warnings',
    problems: 'Problems',
  },
  reports: {
    heading: 'Reports from the apps',
    help: 'Someone flagged a wrong rule or a stale site. Reports carry a trial ID, a category and an optional comment, never patient data.',
    empty: 'No reports are waiting.',
    failed: 'Could not load the reports. Refresh to try again.',
    open: 'Open',
    category: { RULE: 'A rule looks wrong', SITE: 'A site looks wrong', OTHER: 'Something else' },
    inReview: 'trial in review',
    inReviewHelp:
      'This trial is in the review queue because of a report. Deciding on the trial there closes this report.',
    filed: (ms: number) =>
      ms > 0
        ? `Filed ${new Date(ms).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}`
        : 'Filing date unknown',
    detailHeading: 'Problem report',
    noComment: 'No comment.',
    trialHeading: 'The trial as patients have it now',
    notPublished: 'This trial is not in the current bundle, so there is nothing to review.',
    gone: 'This report is no longer open.',
    review: 'Review this trial',
    resolve: 'Mark resolved',
    dismiss: 'Dismiss',
    outcome: {
      REVIEW:
        'The trial is in the review queue now, and the apps show it as being checked. Decide on it in the queue above.',
      RESOLVE: 'Marked resolved.',
      DISMISS: 'Dismissed.',
    },
  },
  usage: {
    heading: 'Model routing (last 30 days)',
    help: 'Content-free counts the apps send only when the person allows it: which route each AI call took, how long it took, and why it fell back. No prompts, facts or trial IDs.',
    failed: 'Could not load the counts. Refresh to try again.',
    empty: 'No routing counts yet.',
    range: (first: string, last: string, events: number) =>
      `${events.toLocaleString('en')} calls from ${first} to ${last}`,
    columns: {
      where: 'Platform · feature',
      calls: 'Calls',
      device: 'On device',
      cloud: 'In cloud',
      rules: 'Rules only',
      fallbacks: 'Fallbacks',
      latency: 'Latency < 250 ms · < 1 s · < 4 s · < 8 s · ≥ 8 s',
    },
    none: 'none',
    availabilityHeading: 'On-device model availability',
    availabilityColumns: {
      platform: 'Platform',
      available: 'Ready',
      downloadable: 'Can download',
      downloading: 'Downloading',
      unavailable: 'Not supported',
      unknown: 'Unknown',
    },
    impactHeading: 'Impact counters',
    impactHelp:
      'Opt-in counts, shown publicly. Demo sessions (synthetic patients) are counted apart and are not in the public totals.',
    impactFailed: 'Could not load the impact counters.',
    events: {
      screening_run: 'Screenings run',
      brief_shared: 'Briefs shared',
      contact_tap: '"Contact this study" taps',
    },
    people: 'People',
    demo: 'Demo sessions',
    updatedOn: (day: string) => `Updated ${day}`,
    dailyHeading: 'By day',
    day: 'Day',
    refresh: 'Refresh',
  },
  drift: {
    heading: 'Compiler drift',
    help: 'Each night a few published trials are compiled again with the same prompt and model, and the rules are compared with the published ones. A change on an unchanged registry record means the model behaves differently.',
    off: 'The drift monitor is off (Remote Config drift_monitor_enabled). It spends AI calls, so it stays off until someone turns it on.',
    on: 'The drift monitor is on.',
    probes: (n: number) =>
      n === 0
        ? 'No trials are waiting to be compiled again today.'
        : `${n} trials are waiting to be compiled again today.`,
    sample: "Pick today's sample",
    sampling: 'Picking…',
    sampled: (n: number) => `${n} trials picked for today.`,
    run: (n: number) => `Compile them again (${n} AI calls)`,
    running: 'Compiling again. Keep this tab open.',
    finished: (done: number, skipped: number, failed: number) =>
      `${done} compiled again · ${skipped} skipped (record changed) · ${failed} failed`,
    failed: 'That did not finish. Check your connection and the function logs, then try again.',
    reportsHeading: 'Recent nights',
    noReports: 'No drift checks yet.',
    report: (sampled: number, checked: number, drifted: number) =>
      `${checked} of ${sampled} checked · ${drifted} changed`,
    mean: (a: number) => `rules agree ${Math.round(a * 100)}% on average`,
    stale: (n: number) => `${n} skipped because the record changed`,
    item: (nctId: string, agreement: number | undefined, changes: number) =>
      `${nctId} · ${agreement === undefined ? 'not compared' : `${Math.round(agreement * 100)}% of rules agree`} · ${changes} changes`,
    staleItem: (nctId: string) => `${nctId} · record changed, not compared`,
    change: (id: string, kind: string, rule: string | undefined) =>
      `${id} · ${kind}${rule === undefined ? '' : ` · ${rule}`}`,
    changedFlag: 'changed',
    before: 'Published:',
    after: 'Recompiled:',
  },
  stats: {
    heading: 'Pipeline',
    queued: 'Waiting to compile',
    candidates: 'Compiled, waiting for gates',
    reviewQueue: 'Needs review',
    trials: 'Published',
    lastIngest: (seen: number, enqueued: number, complete: boolean) =>
      `Last ingestion: ${seen} trials in scope, ${enqueued} queued${complete ? '' : ' (incomplete run)'}`,
    refresh: 'Refresh',
    failed: 'Could not load the counts. Check your connection and refresh.',
  },
  ingest: {
    run: 'Run ingestion now',
    running: 'Ingesting… (a few minutes)',
    done: (enqueued: number) => `Ingestion finished: ${enqueued} trials queued.`,
    failed: 'Ingestion failed. Check the function logs, then try again.',
  },
  actions: {
    revalidate: 'Re-run the gates',
    revalidating: 'Running the gates on every compiled trial…',
    revalidated: (published: number, review: number, stale: number) =>
      `Gates finished: ${published} published, ${review} need review, ${stale} out of date.`,
    build: 'Build the trial bundle',
    building: 'Building the bundle…',
    built: (version: number, trials: number, kb: number) =>
      `Bundle v${version} is live: ${trials} trials, ${kb.toLocaleString()} KB to download.`,
    failed: 'That did not finish. Check the function logs, then try again.',
  },
  compiler: {
    heading: 'Compiler',
    settings: (model: string, version: string, rpm: number, concurrency: number, double: boolean) =>
      `Model ${model} · prompt ${version} · ${rpm} requests per minute · ${concurrency} at a time · ${
        double ? 'each trial compiled twice (gate G4)' : 'one pass per trial (G4 off, 25% audit)'
      }`,
    start: 'Start compiling',
    stop: 'Stop',
    stopping: 'Stopping after the current trials…',
    idle: 'Not running.',
    running: 'Compiling. Keep this tab open.',
    finished: 'The queue has no more free trials.',
    crashed: 'Compiling stopped after an unexpected error. Refresh and start again.',
    counts: (compiled: number, skipped: number, failed: number) =>
      `${compiled} compiled · ${skipped} skipped · ${failed} failed`,
    logHeading: 'Recent trials',
    outcome: {
      COMPILED: (hard: number, soft: number, issues: number, agreement?: number) =>
        `${hard} rules, ${soft} questions${issues > 0 ? `, ${issues} dropped (goes to review)` : ''}${
          agreement === undefined
            ? ''
            : ` · passes agree on ${Math.round(agreement * 100)}% of rules`
        }`,
      SKIPPED: 'Skipped: no longer in scope',
      FAILED: (code: string) => `Failed (${code}); it will be retried later`,
    },
  },
  triage: {
    heading: 'Daily Pulse triage program',
    lede: (revision: number, sources: number) =>
      `The apps ship triage-program-1 revision ${revision}. Compiling sends only the ${sources} public CDC and NCI excerpts to the model (ONLY_IN_CLOUD); every rule must quote them word for word, and validateTriage runs the same gates again before the next bundle ships it.`,
    run: 'Compile a new revision',
    running: 'Compiling…',
    written: (revision: number, rules: number) =>
      `Revision ${revision} (${rules} rules) passed the gates here and was written; validateTriage publishes it.`,
    rejected: 'The compiled program failed a gate and was not written:',
    failed: (code: string) =>
      `The model did not answer (${code}). Nothing was written; the apps keep the program they ship.`,
  },
} as const;
