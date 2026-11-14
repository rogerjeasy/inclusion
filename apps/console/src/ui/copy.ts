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
    settings: (model: string, version: string, rpm: number, concurrency: number) =>
      `Model ${model} · prompt ${version} · ${rpm} requests per minute · ${concurrency} at a time`,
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
      COMPILED: (hard: number, soft: number, issues: number) =>
        `${hard} rules, ${soft} questions${issues > 0 ? `, ${issues} dropped (goes to review)` : ''}`,
      SKIPPED: 'Skipped: no longer in scope',
      FAILED: (code: string) => `Failed (${code}); it will be retried later`,
    },
  },
} as const;
