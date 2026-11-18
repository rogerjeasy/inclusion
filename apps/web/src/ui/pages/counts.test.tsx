// PRV-13 and ECO-04 as the person sees them: two toggles on the Privacy page, and one content-free
// batch after a screening, only when the person allowed it.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { PATIENT_KEY, type PatientState } from '../../application';
import { BREAST_FACTS } from '../../test/fakeFacts';
import { renderPatient } from '../../test/renderPatient';

const saved = async (p: Awaited<ReturnType<typeof renderPatient>>['patient'], uid = 'u1') =>
  (await p.port.openVault(uid).get<PatientState>(PATIENT_KEY)) as PatientState;

describe('Anonymous counts', () => {
  it('follows telemetry_enabled_default and keeps public totals off until opted in', async () => {
    await renderPatient('/privacy', {
      account: true,
      uid: 'u1',
      config: { settings: { telemetryEnabledDefault: true } },
    });
    expect(await screen.findByLabelText('Share anonymous usage counts')).toBeChecked();
    expect(screen.getByLabelText('Count my screenings toward public totals')).not.toBeChecked();
  });

  it('saves both choices', async () => {
    const { patient } = await renderPatient('/privacy', { account: true, uid: 'u1' });
    fireEvent.click(await screen.findByLabelText('Share anonymous usage counts'));
    fireEvent.click(screen.getByLabelText('Count my screenings toward public totals'));
    await waitFor(async () =>
      expect(await saved(patient)).toMatchObject({ telemetryOptIn: true, impactOptIn: true }),
    );
  });

  it('never counts a demo toward the public totals', async () => {
    await renderPatient('/privacy');
    expect(
      await screen.findByText('Demo screenings are never counted toward the public totals.'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Count my screenings toward public totals')).toBeNull();
  });

  it('sends one batch after a screening: how the judge was routed, and that a screening ran', async () => {
    const { patient } = await renderPatient('/results', {
      account: true,
      uid: 'u1',
      state: { facts: BREAST_FACTS, telemetryOptIn: true, impactOptIn: true },
      programs: [
        (await import('../../test/fakePrograms')).fakeProgram('NCT90000009', {
          soft: [
            {
              id: 's1',
              kind: 'EXCLUSION',
              span: 'No uncontrolled infection',
              question: 'Does the patient have an uncontrolled infection?',
              plainQuestion: 'Do you have an infection that is not under control?',
              facts: ['ecog'],
              qhash: 'q-1',
            },
          ],
        }),
      ],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Check trials now' }));
    await waitFor(() => expect(patient.port.counts.impact).toHaveBeenCalledWith('screening_run'));
    expect(patient.port.counts.routing).toHaveBeenCalledTimes(1);
    expect(patient.port.counts.routing).toHaveBeenCalledWith({
      feature: 'judge',
      route: 'RULES_ONLY',
      availability: 'unknown',
      latencyMs: 0,
      fallback: 'unavailable',
    });
  });

  it('sends nothing when both are off', async () => {
    const { patient } = await renderPatient('/results', {
      account: true,
      uid: 'u1',
      state: { facts: BREAST_FACTS, telemetryOptIn: false },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Check trials now' }));
    await screen.findByText(/Last checked/);
    expect(patient.port.counts.routing).not.toHaveBeenCalled();
    expect(patient.port.counts.impact).not.toHaveBeenCalled();
  });
});
