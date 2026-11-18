// MAT-07 reminders as the person sees them: turn one on from Coming up, save a calendar file, allow
// browser notifications, and on the day get one quiet notification and an in-app card.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { PATIENT_KEY, type PatientState } from '../../application';
import { fact, store } from '../../test/fakeFacts';
import { fakeProgram } from '../../test/fakePrograms';
import { renderPatient } from '../../test/renderPatient';

const WASHOUT = fakeProgram('NCT90000031', {
  title: 'Study after a treatment break',
  hard: [
    {
      id: 'h1',
      kind: 'INCLUSION',
      span: 'At least 28 days since last systemic anticancer therapy',
      op: 'elapsedAtLeast',
      fact: 'last_systemic_therapy_date',
      value: { days: 28 },
    },
  ],
});
const FACTS = store(
  fact('primary_cancer', 'BREAST'),
  fact('last_systemic_therapy_date', '2026-11-05'),
);

describe('Eligibility Calendar reminders', () => {
  it('turns a reminder on from Coming up and offers the calendar file and notifications', async () => {
    const { patient } = await renderPatient('/results', {
      uid: 'u1',
      programs: [WASHOUT],
      state: { facts: FACTS },
    });
    const section = (await screen.findByRole('heading', { name: /Coming up/i })).closest(
      'section',
    ) as HTMLElement;
    fireEvent.click(within(section).getByRole('button', { name: 'Remind me on this date' }));
    expect(within(section).getByRole('button', { name: 'Reminder on' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await waitFor(async () =>
      expect(
        (await patient.port.openVault('u1').get<PatientState>(PATIENT_KEY))?.reminders,
      ).toMatchObject([{ nctId: 'NCT90000031', date: '2026-12-03' }]),
    );
    expect(
      within(section).getByRole('button', { name: 'Add my reminders to my calendar' }),
    ).toBeInTheDocument();
    expect(within(section).getByText(/only says "Inclusion has an update"/)).toBeInTheDocument();
    fireEvent.click(
      within(section).getByRole('button', { name: 'Also notify me in this browser' }),
    );
    await waitFor(() => expect(patient.port.notifier.request).toHaveBeenCalled());
    expect(
      await within(section).findByText(/Notifications are on in this browser/),
    ).toBeInTheDocument();
  });

  it('on the day, shows one quiet notification and a card in the app', async () => {
    const { patient } = await renderPatient('/dashboard', {
      uid: 'u1',
      programs: [WASHOUT],
      state: {
        facts: FACTS,
        reminders: [{ nctId: 'NCT90000031', date: '2026-11-15', createdAt: '2026-11-01' }],
      },
      patient: {
        notifier: {
          permission: () => 'granted',
          request: async () => 'granted',
          show: vi.fn(() => true),
        },
      },
    });
    const card = (
      await screen.findByRole('heading', {
        name: 'A study you’re interested in may be possible now',
      })
    ).closest('section') as HTMLElement;
    expect(
      within(card).getByRole('link', { name: 'Study after a treatment break' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(patient.port.notifier.show).toHaveBeenCalledWith(
        'Inclusion has an update',
        'Open Inclusion to see it.',
      ),
    );
    expect(patient.port.notifier.show).toHaveBeenCalledTimes(1);
    fireEvent.click(within(card).getByRole('button', { name: 'Remove reminder' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'A study you’re interested in may be possible now' }),
      ).toBeNull(),
    );
  });
});
