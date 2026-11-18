import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { sampleCompiler, sampleReview } from '../dev/samples';
import type { ConsoleAuth, StaffSession } from '../infra/auth';
import { App } from './App';

function renderAs(claims: { admin: boolean; reviewer: boolean }, review = sampleReview()) {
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
  render(<App deps={{ auth, compiler: () => sampleCompiler(), review: () => review.port }} />);
  return review;
}

describe('review queue', () => {
  it('shows reviewers only the review queue', async () => {
    renderAs({ admin: false, reviewer: true });
    expect(await screen.findByRole('heading', { name: 'Review queue' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Compiler' })).not.toBeInTheDocument();
    expect(screen.getByText(/Failed a gate · G2 · AGE_MIN_MISMATCH/)).toBeInTheDocument();
    expect(screen.getByText('Random audit (already published)')).toBeInTheDocument();
  });

  it('lets admins switch between the compiler and the review queue', async () => {
    renderAs({ admin: true, reviewer: false });
    expect(await screen.findByRole('heading', { name: 'Compiler' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(await screen.findByRole('heading', { name: 'Review queue' })).toBeInTheDocument();
  });

  it('shows the rules with their spans and the registry text', async () => {
    renderAs({ admin: false, reviewer: true });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Review' }))[0] as HTMLElement);
    expect(await screen.findByText(/h1 · INCLUSION · age_years gte 21/)).toBeInTheDocument();
    expect(screen.getByText('Active or untreated brain metastases')).toBeInTheDocument();
    expect(screen.getByText(/Minimum age: 18 Years/)).toBeInTheDocument();
  });

  it('shows how far the two compile passes agreed and the rules only one found (G4)', async () => {
    renderAs({ admin: false, reviewer: true });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Review' }))[0] as HTMLElement);
    expect(
      await screen.findByText(
        'The two compile passes agree on 50% of the rules (publishing needs 90%).',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('INCLUSION age_years gte 18')).toBeInTheDocument();
    // The rule pass B did not produce is labelled in the list, not only coloured.
    expect(screen.getAllByText('only one pass found this')).toHaveLength(1);
  });

  it('asks to confirm warnings before publishing, then publishes', async () => {
    const review = renderAs({ admin: false, reviewer: true });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Review' }))[0] as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: 'Accept and publish' }));
    expect(
      await screen.findByText('Not published yet: confirm the warnings below first.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /I checked these warnings/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Accept and publish' }));
    expect(
      await screen.findByText('Published. It goes out with the next bundle.'),
    ).toBeInTheDocument();
    expect(review.decisions).toEqual([
      { nctId: 'NCT99100001', action: 'ACCEPT' },
      { nctId: 'NCT99100001', action: 'ACCEPT', overrideWarnings: true },
    ]);
  });

  it('sends only editable fields when editing, and refuses malformed JSON locally', async () => {
    const review = renderAs({ admin: false, reviewer: true });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Review' }))[0] as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const editor = screen.getByRole('textbox', { name: /Edit scope/ });
    fireEvent.change(editor, { target: { value: '{"nctId": "NCT00000001"}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check and publish the edit' }));
    expect(await screen.findByText(/not valid JSON with only scope/)).toBeInTheDocument();
    fireEvent.change(editor, { target: { value: '{"plainSummary": "A shorter summary."}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check and publish the edit' }));
    await waitFor(() => expect(review.decisions).toHaveLength(1));
    expect(review.decisions[0]).toEqual({
      nctId: 'NCT99100001',
      action: 'EDIT',
      edits: { plainSummary: 'A shorter summary.' },
    });
  });

  it('shows the problems when an edit is blocked', async () => {
    renderAs(
      { admin: false, reviewer: true },
      sampleReview({
        outcome: 'BLOCKED',
        failures: [{ gate: 'G3', code: 'SPAN_NOT_VERBATIM', detail: 'h1' }],
        warnings: [],
      }),
    );
    fireEvent.click((await screen.findAllByRole('button', { name: 'Review' }))[0] as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: 'Accept and publish' }));
    expect(await screen.findByText('G3 · SPAN_NOT_VERBATIM · h1')).toBeInTheDocument();
  });

  it('rejects', async () => {
    renderAs({ admin: false, reviewer: true });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Review' }))[0] as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    expect(await screen.findByText(/Rejected. It stays out of every bundle/)).toBeInTheDocument();
  });
});
