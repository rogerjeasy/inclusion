import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { sampleCompiler, sampleDrift, sampleExtras, sampleReview } from '../dev/samples';
import type { ConsoleAuth, StaffSession } from '../infra/auth';
import { App, type AppDeps } from './App';
import { DriftPage } from './DriftPage';

function renderApp(claims: { admin: boolean; reviewer: boolean }, over: Partial<AppDeps> = {}) {
  const session: StaffSession = {
    state: 'signedIn',
    staff: { uid: 'u1', email: 'staff@example.org', ...claims },
  };
  const auth: ConsoleAuth = {
    watch: (cb: (s: StaffSession) => void) => {
      cb(session);
      return () => undefined;
    },
    signIn: async () => undefined,
    signOut: async () => undefined,
  };
  render(
    <App
      deps={{
        auth,
        compiler: () => sampleCompiler(),
        review: () => sampleReview().port,
        ...sampleExtras(),
        ...over,
      }}
    />,
  );
}

describe('usage page (PRV-13, ECO-04)', () => {
  it('shows routing counts and the impact counters to reviewers', async () => {
    renderApp({ admin: false, reviewer: true });
    fireEvent.click(screen.getByRole('button', { name: 'Usage' }));
    const routing = await screen.findByRole('region', { name: 'Model routing (last 30 days)' });
    expect(
      await within(routing).findByText('15 calls from 2026-11-17 to 2026-11-18'),
    ).toBeInTheDocument();
    expect(within(routing).getByText('web · judge')).toBeInTheDocument();
    expect(within(routing).getByText('unavailable 2, timeout 1')).toBeInTheDocument();
    const impact = screen.getByRole('region', { name: 'Impact counters' });
    expect(await within(impact).findByText('41')).toBeInTheDocument();
    expect(within(impact).getAllByText(/Demo sessions: 120/)).toHaveLength(1);
  });
});

describe('drift page (OPS-07)', () => {
  it('lets reviewers read the reports but shows them no controls', async () => {
    renderApp({ admin: false, reviewer: true });
    fireEvent.click(screen.getByRole('button', { name: 'Drift' }));
    expect(await screen.findByText(/2 of 3 checked · 1 changed/)).toBeInTheDocument();
    expect(screen.getByText(/rules agree 75% on average/)).toBeInTheDocument();
    expect(screen.getByText('NCT99100003 · record changed, not compared')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Compile them again/ })).not.toBeInTheDocument();
  });

  it('lets admins pick the sample and compile it again, naming the number of AI calls', async () => {
    render(<DriftPage deps={sampleDrift(true)} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Compile them again (2 AI calls)' }));
    expect(
      await screen.findByText('1 compiled again · 1 skipped (record changed) · 0 failed'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "Pick today's sample" }));
    expect(await screen.findByText('3 trials picked for today.')).toBeInTheDocument();
  });

  it('says plainly that the monitor is off, with no way to spend calls', async () => {
    render(<DriftPage deps={sampleDrift(true, false)} />);
    expect(await screen.findByText(/The drift monitor is off/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "Pick today's sample" })).not.toBeInTheDocument();
  });
});
