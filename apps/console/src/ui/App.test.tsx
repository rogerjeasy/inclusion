import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ConsoleAuth, StaffSession } from '../infra/auth';
import type { Outcome } from '../compile/worker';
import { sampleExtras, sampleReview } from '../dev/samples';
import { App } from './App';
import type { CompilerPageDeps } from './CompilerPage';

function fakeAuth(initial: StaffSession) {
  let listener: ((s: StaffSession) => void) | undefined;
  const auth: ConsoleAuth = {
    watch: (cb) => {
      listener = cb;
      cb(initial);
      return () => undefined;
    },
    signIn: vi.fn(async () => undefined),
    signOut: vi.fn(async () => undefined),
  };
  return { auth, emit: (s: StaffSession) => act(() => listener?.(s)) };
}

const staff = (admin: boolean) =>
  ({
    state: 'signedIn',
    staff: { uid: 'u1', email: 'staff@example.org', admin, reviewer: false },
  }) as const;

function compilerDeps(over: Partial<CompilerPageDeps> = {}): CompilerPageDeps {
  return {
    loadStats: async () => ({
      queued: 1142,
      candidates: 3,
      reviewQueue: 1,
      trials: 0,
      lastIngest: { runId: 'r', complete: true, seen: 1142, enqueued: 1142 },
    }),
    loadSettings: async () => ({
      model: 'gemini-4-argon',
      version: '2026.11.1',
      rpm: 10,
      concurrency: 5,
      doubleCompile: true,
    }),
    runIngest: async () => ({ enqueued: 4 }),
    revalidate: async () => ({ PUBLISH: 7, REVIEW: 2, STALE: 1 }),
    buildBundle: async () => ({ version: 3, trials: 7, gzipBytes: 204_800 }),
    compile: async () => undefined,
    ...over,
  };
}

describe('App', () => {
  it('asks a signed-out visitor to sign in', async () => {
    const { auth } = fakeAuth({ state: 'signedOut' });
    render(
      <App
        deps={{
          auth,
          review: () => sampleReview().port,
          ...sampleExtras(),
          compiler: () => compilerDeps(),
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    expect(auth.signIn).toHaveBeenCalled();
  });

  it('shows no pipeline data to an account without the admin claim', () => {
    const { auth } = fakeAuth(staff(false));
    const compiler = vi.fn(() => compilerDeps());
    render(<App deps={{ auth, review: () => sampleReview().port, ...sampleExtras(), compiler }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('has no staff access');
    expect(compiler).not.toHaveBeenCalled();
  });

  it('shows pipeline counts and the compiler settings to an admin', async () => {
    const { auth } = fakeAuth(staff(true));
    render(
      <App
        deps={{
          auth,
          review: () => sampleReview().port,
          ...sampleExtras(),
          compiler: () => compilerDeps(),
        }}
      />,
    );
    expect(await screen.findByText('1,142', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText(/Last ingestion: 1142 trials in scope/)).toBeInTheDocument();
    expect(await screen.findByText(/Model gemini-4-argon · prompt 2026.11.1/)).toBeInTheDocument();
  });

  it('compiles until the queue is empty and lists each trial', async () => {
    const { auth } = fakeAuth(staff(true));
    const compile = vi.fn(async (_s, _sig, onOutcome: (o: Outcome) => void) => {
      onOutcome({ kind: 'COMPILED', nctId: 'NCT99100001', hard: 5, soft: 2, issues: 1 });
      onOutcome({ kind: 'FAILED', nctId: 'NCT99100002', code: 'TIMEOUT' });
    });
    render(
      <App
        deps={{
          auth,
          review: () => sampleReview().port,
          ...sampleExtras(),
          compiler: () => compilerDeps({ compile }),
        }}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Start compiling' }));
    await waitFor(() =>
      expect(screen.getByText('The queue has no more free trials.')).toBeInTheDocument(),
    );
    expect(
      screen.getByText(/5 rules, 2 questions, 1 dropped \(goes to review\)/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Failed \(TIMEOUT\)/)).toBeInTheDocument();
    expect(screen.getByText('1 compiled · 0 skipped · 1 failed')).toBeInTheDocument();
  });

  it('stops a run on request', async () => {
    const { auth } = fakeAuth(staff(true));
    const compile = vi.fn(
      (_s, signal: AbortSignal) =>
        new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve())),
    );
    render(
      <App
        deps={{
          auth,
          review: () => sampleReview().port,
          ...sampleExtras(),
          compiler: () => compilerDeps({ compile }),
        }}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Start compiling' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(await screen.findByText('Not running.')).toBeInTheDocument();
  });

  it('runs ingestion and reports how many trials were queued', async () => {
    const { auth } = fakeAuth(staff(true));
    render(
      <App
        deps={{
          auth,
          review: () => sampleReview().port,
          ...sampleExtras(),
          compiler: () => compilerDeps(),
        }}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Run ingestion now' }));
    expect(await screen.findByText('Ingestion finished: 4 trials queued.')).toBeInTheDocument();
  });

  it('re-runs the gates and builds the bundle on request', async () => {
    const { auth } = fakeAuth(staff(true));
    render(
      <App
        deps={{
          auth,
          review: () => sampleReview().port,
          ...sampleExtras(),
          compiler: () => compilerDeps(),
        }}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Re-run the gates' }));
    expect(
      await screen.findByText('Gates finished: 7 published, 2 need review, 1 out of date.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Build the trial bundle' }));
    expect(
      await screen.findByText('Bundle v3 is live: 7 trials, 200 KB to download.'),
    ).toBeInTheDocument();
  });
});
