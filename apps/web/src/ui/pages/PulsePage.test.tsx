import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { PATIENT_KEY, type PatientState } from '../../application';
import { setFact } from '../../records/facts';
import { renderPatient } from '../../test/renderPatient';

const AT = '2026-11-15T10:00:00Z';
const ROSA = "mouth sores, can't eat much, felt hot last night 38.4";
const CLINIC = {
  v: 1 as const,
  checkins: [],
  clinic: { name: 'Test Clinic', afterHours: '(555) 010-0142' },
};

async function saved(
  patient: Awaited<ReturnType<typeof renderPatient>>['patient'],
  uid = 'demo-1',
) {
  return (await patient.port.openVault(uid).get(PATIENT_KEY)) as PatientState;
}

/** The local date `ago` days before the fake clock's day (fakePatient: 2026-11-15). */
const localDay = (ago: number): string => {
  const d = new Date(AT);
  d.setDate(d.getDate() - ago);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const deviceModel = (reply: object) => ({
  availability: vi.fn(async () => 'available' as const),
  download: vi.fn(async () => 'available' as const),
  readText: vi.fn<(prompt: string, schema: object) => Promise<string>>(async () =>
    JSON.stringify(reply),
  ),
  readImage: vi.fn(async () => '{}'),
});

describe('Daily Pulse', () => {
  it('reads Rosa’s words on the device, asks her to confirm, and shows RED with the after-hours number first', async () => {
    const device = deviceModel({
      items: [
        { symptom: 'mouth_sores', attribute: 'severity', value: 2, quote: 'mouth sores' },
        { symptom: 'mouth_sores', attribute: 'interference', value: 2, quote: "can't eat much" },
        // Not in her words: dropped by the quote check.
        { symptom: 'fatigue', attribute: 'severity', value: 3, quote: 'exhausted' },
      ],
    });
    const { patient } = await renderPatient('/pulse', {
      state: { pulse: CLINIC },
      patient: { device },
    });
    fireEvent.change(await screen.findByLabelText(/in your own words/), {
      target: { value: ROSA },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read my words on this device' }));
    expect(await screen.findByText('Here is what we read')).toBeInTheDocument();
    // The prompt carried only her words, through the device-only port.
    expect(device.readText.mock.calls[0]?.[0]).toContain(ROSA);
    expect(screen.getByText('Mouth or throat sores: Moderate')).toBeInTheDocument();
    expect(screen.getByText('Temperature: 38.4 °C')).toBeInTheDocument();
    expect(screen.queryByText(/Tiredness or lack of energy: Severe/)).not.toBeInTheDocument();
    expect(screen.getByText(/1 other readings were left out/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use these' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save today’s check-in' }));

    const card = await screen.findByRole('alert');
    const call = within(card).getByRole('link', { name: /Call Test Clinic: \(555\) 010-0142/ });
    expect(call).toHaveAttribute('href', 'tel:5550100142');
    // The call button comes before everything else on the RED card.
    expect(card.firstElementChild).toBe(call);
    expect(within(card).getByText('Call your oncology team now')).toBeInTheDocument();
    expect(within(card).getByText(/38.0 °C \(100.4 °F\) or higher/)).toBeInTheDocument();
    expect(within(card).getAllByText(/CDC: “Call your doctor immediately/)[0]).toBeInTheDocument();
    // A self-care tip from the same public source, below the decision; and the card itself says
    // it does not replace the clinic's instructions.
    expect(within(card).getByRole('heading', { name: 'What you can do now' })).toBeInTheDocument();
    expect(within(card).getByText(/Keep your clinic’s numbers nearby/)).toBeInTheDocument();
    expect(
      within(card).getByText(/CDC: “Always keep your doctor's phone number nearby/),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(/does not replace your clinic’s own instructions/),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/does not replace your clinic’s own instructions/)).toHaveLength(1);

    await waitFor(async () => {
      const c = (await saved(patient)).pulse?.checkins[0];
      expect(c?.temperatureC).toBe(38.4);
      expect(c?.triage).toEqual({
        level: 'RED',
        rules: ['fever', 'mouth-eating', 'mouth-sore'],
        revision: 2,
      });
      expect(c?.items).toHaveLength(2);
    });
  });

  it('still reads a temperature by rule when there is no on-device model', async () => {
    await renderPatient('/pulse', { state: { pulse: CLINIC } });
    expect(await screen.findByText(/only a temperature can be read/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/in your own words/), {
      target: { value: 'felt hot, 101.2F' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Read my words on this device' }));
    expect(await screen.findByText('Temperature: 38.4 °C')).toBeInTheDocument();
    expect(screen.getByText(/the AI wasn’t used/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use these' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save today’s check-in' }));
    expect(await screen.findByText('Call your oncology team now')).toBeInTheDocument();
  });

  it('never says "you’re fine": a quiet day is GREEN with "keep logging"', async () => {
    await renderPatient('/pulse', { state: { pulse: CLINIC } });
    fireEvent.click(await screen.findByRole('button', { name: 'Save today’s check-in' }));
    expect(await screen.findByText('Keep logging. Call if anything changes.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Call/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/you.re fine/i)).not.toBeInTheDocument();
  });

  it('rates a symptom on the tap scale and opens its other attributes; AMBER for mouth sores', async () => {
    await renderPatient('/pulse', { state: { pulse: CLINIC } });
    fireEvent.click(await screen.findByLabelText('Mouth or throat sores: Mild'));
    expect(screen.getByLabelText('Mouth or throat sores: Quite a bit')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save today’s check-in' }));
    const card = await screen.findByRole('status', { name: 'Tell your care team today' });
    expect(within(card).getByText(/A new mouth sore can be a sign/)).toBeInTheDocument();
  });

  it('adds a quieter line under the triage when tiring days are on the visit agenda', async () => {
    const tired = { fatigue: { severity: 2 } };
    await renderPatient('/pulse', {
      state: {
        pulse: {
          ...CLINIC,
          checkins: [
            { date: localDay(2), at: `${localDay(2)}T19:00:00.000Z`, ratings: tired },
            { date: localDay(1), at: `${localDay(1)}T19:00:00.000Z`, ratings: tired },
          ],
        },
      },
    });
    fireEvent.click(await screen.findByLabelText('Tiredness or lack of energy: Moderate'));
    fireEvent.click(screen.getByRole('button', { name: 'Save today’s check-in' }));
    const card = await screen.findByRole('status', {
      name: 'Keep logging. Call if anything changes.',
    });
    expect(
      within(card).getByText(/Your energy has been low for 3 days in a row\. .*ECOG.*next visit/),
    ).toBeInTheDocument();
  });

  it('saves a weight typed in pounds as kilograms, and rejects an impossible one', async () => {
    const { patient } = await renderPatient('/pulse', { state: { pulse: CLINIC } });
    const weight = await screen.findByLabelText('Weight (optional)');
    fireEvent.change(weight, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save today’s check-in' }));
    expect(await screen.findByText(/Enter a body weight/)).toBeInTheDocument();
    fireEvent.change(weight, { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save today’s check-in' }));
    await waitFor(async () => expect((await saved(patient)).pulse?.checkins[0]?.weightKg).toBe(68));
  });

  it('puts weight lost over the last 30 days on the visit agenda', async () => {
    await renderPatient('/pulse', {
      state: {
        pulse: {
          ...CLINIC,
          checkins: [
            { date: localDay(20), at: `${localDay(20)}T19:00:00.000Z`, ratings: {}, weightKg: 70 },
            { date: localDay(1), at: `${localDay(1)}T19:00:00.000Z`, ratings: {}, weightKg: 63 },
          ],
        },
      },
    });
    expect(
      await screen.findByText(/Weight down 10% in the last 30 days: 70 kg on/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Weight: 154\.3 lb on .*, 138\.9 lb on/)).toBeInTheDocument();
  });

  it('rejects an impossible temperature', async () => {
    await renderPatient('/pulse', { state: { pulse: CLINIC } });
    fireEvent.change(await screen.findByLabelText(/Temperature/), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save today’s check-in' }));
    expect(await screen.findByText(/Enter a body temperature/)).toBeInTheDocument();
  });

  it('asks for the clinic’s after-hours number first and keeps it in the vault', async () => {
    const { patient } = await renderPatient('/pulse', { account: true, uid: 'u1' });
    const after = await screen.findByLabelText('After-hours number');
    fireEvent.change(after, { target: { value: 'call me' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save numbers' }));
    expect(await screen.findByText(/Enter a phone number/)).toBeInTheDocument();
    fireEvent.change(after, { target: { value: '+1 555 010 0199' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save numbers' }));
    await waitFor(async () =>
      expect((await saved(patient, 'u1')).pulse?.clinic).toEqual({ afterHours: '+1 555 010 0199' }),
    );
  });

  it('gives the demo Rosa a synthetic week, with last night’s fever and an ECOG proposal she can confirm', async () => {
    const facts = setFact({}, 'ecog', { value: 1, observedAt: '2026-10-20' }, 'PATIENT', AT);
    const { patient } = await renderPatient('/pulse', { state: { sampleId: 'rosa', facts } });
    expect(await screen.findByText('A change you may want to record')).toBeInTheDocument();
    expect(screen.getByText('ECOG may now be 2. Update your facts?')).toBeInTheDocument();
    expect(screen.getByText(/Fever on 1 of the last 14 days/)).toBeInTheDocument();
    expect(screen.getByText(/Synthetic Cancer Center \(demo\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, update my facts' }));
    await waitFor(async () =>
      expect((await saved(patient)).facts.ecog).toMatchObject({ value: 2, status: 'CONFIRMED' }),
    );
    await waitFor(() =>
      expect(screen.queryByText('A change you may want to record')).not.toBeInTheDocument(),
    );
  });

  it('shows the weekly Symptom Story as one printable page', async () => {
    await renderPatient('/pulse/story', { state: { sampleId: 'rosa' } });
    expect(await screen.findByText('Symptom Story (last 7 days)')).toBeInTheDocument();
    expect(await screen.findByText('Days at 38.0 °C or higher: 1')).toBeInTheDocument();
    expect(
      screen.getByRole('rowheader', { name: 'Tiredness or lack of energy' }),
    ).toBeInTheDocument();
  });

  it('turns on the daily reminder with quiet text only', async () => {
    const show = vi.fn(() => true);
    await renderPatient('/pulse', {
      state: { pulse: { ...CLINIC, reminder: { enabled: true, time: '00:00' } } },
      patient: {
        notifier: { permission: () => 'granted', request: async () => 'granted', show },
      },
    });
    await waitFor(() =>
      expect(show).toHaveBeenCalledWith('Inclusion', 'Time for your daily check-in.'),
    );
    expect(show).toHaveBeenCalledTimes(1);
  });
});
