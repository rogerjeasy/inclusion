// Regressions found by the page tests: a saved trial note survives a reload, the Brief looks for
// the care team's answers on a reload, and a note-only reply reaches the patient.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { BREAST_FACTS } from '../../test/fakeFacts';
import { renderPatient } from '../../test/renderPatient';

const SHARE = {
  id: 'b9',
  key: 'k'.repeat(43),
  createdAt: '2026-11-14T10:00:00.000Z',
  expiresAt: '2026-11-21T10:00:00.000Z',
};

describe('regressions', () => {
  it('opens a trial with its saved note, and a blur without edits keeps it', async () => {
    const { patient } = await renderPatient('/trials/NCT90000001', {
      uid: 'u1',
      state: { facts: BREAST_FACTS, trialNotes: { NCT90000001: 'Ask about parking' } },
    });
    const box = await screen.findByLabelText('Saved only on this device.');
    expect(box).toHaveValue('Ask about parking');
    fireEvent.blur(box);
    await new Promise((r) => setTimeout(r, 50));
    const saved = (
      await patient.port.openVault('u1').get<{ trialNotes: Record<string, string> }>('patient')
    )?.trialNotes;
    expect(saved).toEqual({ NCT90000001: 'Ask about parking' });
  });

  it('looks for the care team’s answers when the Brief opens, and shows a note-only reply', async () => {
    const answers = vi.fn(async () => [
      { v: 1, answers: [], note: 'Call me about the MRI.', answeredAt: '2026-11-15T09:00:00Z' },
    ]);
    await renderPatient('/brief', {
      state: { facts: BREAST_FACTS, shares: [SHARE] },
      patient: {
        relay: {
          share: vi.fn(),
          answers,
          open: vi.fn(async () => ({ error: 'NOT_FOUND' as const })),
          reply: vi.fn(),
        },
      },
    });
    await waitFor(() => expect(answers).toHaveBeenCalled());
    expect(await screen.findByText('Call me about the MRI.')).toBeInTheDocument();
  });
});
