// Privacy (PRV-01/02/03/10): the Privacy Dial with an explicit confirmation, the exact de-identified
// text the cloud backup could receive, the ledger of every request, auto-wipe and Panic Wipe.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import {
  PATIENT_KEY,
  type NewLedgerEntry,
  type PatientServices,
  type PatientState,
} from '../../application';
import { fact, store } from '../../test/fakeFacts';
import { fakePatient } from '../../test/fakePatient';
import { renderPatient } from '../../test/renderPatient';

type Patient = Awaited<ReturnType<typeof renderPatient>>['patient'];
const saved = async (p: Patient, uid = 'u1') =>
  (await p.port.openVault(uid).get<PatientState>(PATIENT_KEY)) as PatientState;

const FACTS = store(
  fact('primary_cancer', 'BREAST', {
    source: { document: 'PATHOLOGY_REPORT', date: '2026-10-20', quote: 'Patient: Jane Q. Doe' },
  }),
  fact('diagnosis_date', '2024-03-14'),
  fact('ecog', 1, { observedAt: '2026-11-01' }),
);

const account = (extra: Parameters<typeof renderPatient>[1] = {}) =>
  renderPatient('/privacy', { account: true, uid: 'u1', state: { facts: FACTS }, ...extra });

const dial = () => screen.findByRole('region', { name: 'Where the AI runs' });

const ENTRIES: NewLedgerEntry[] = [
  {
    host: 'inclusion-2fd28-app.web.app',
    purpose: 'TRIAL_LIST_DOWNLOAD',
    bytesOut: 0,
    bytesIn: 2_400_000,
    dataClass: 'PUBLIC',
    carriesPatientData: false,
  },
  {
    host: 'this device',
    purpose: 'MODEL_ON_DEVICE',
    bytesOut: 0,
    bytesIn: 0,
    dataClass: 'NONE',
    carriesPatientData: false,
  },
  {
    host: 'firestore.googleapis.com',
    purpose: 'BRIEF_UPLOAD',
    bytesOut: 3_100,
    bytesIn: 120,
    dataClass: 'ENCRYPTED',
    carriesPatientData: true,
  },
];

/**
 * Like the IndexedDB vault: every openVault() call is a new handle on the same stored data, so the
 * workspace reopens after a wipe (the default fake hands back the very same object).
 */
function freshHandles(): PatientServices['openVault'] {
  const backing = fakePatient().port.openVault;
  return (owner) => ({ ...backing(owner) });
}

async function appendLedger(patient: Patient, entries: readonly NewLedgerEntry[]) {
  await act(async () => {
    for (const e of entries) await patient.port.ledger.append(e);
  });
}

// A wipe re-opens the vault and the ledger; a loaded test run can take a few seconds.
const SLOW = { timeout: 10_000 };

describe('Privacy page', () => {
  it('asks before turning on the cloud backup, then saves the choice with the consent time', async () => {
    const { patient } = await account();
    const d = within(await dial());
    expect(d.getByRole('radio', { name: /Device only/ })).toBeChecked();
    fireEvent.click(d.getByRole('radio', { name: /Device first, private cloud backup/ }));

    const confirm = screen.getByRole('alertdialog', { name: 'Turn on the private cloud backup?' });
    // Nothing changes until the person confirms.
    expect((await saved(patient)).privacy).toBe('DEVICE_ONLY');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Turn on backup' }));

    await waitFor(async () =>
      expect(await saved(patient)).toMatchObject({
        privacy: 'CLOUD_BACKUP',
        cloudConsentAt: '2026-11-15T10:00:00.000Z',
      }),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(d.getByRole('radio', { name: /Device first, private cloud backup/ })).toBeChecked();
    // What would leave is shown right away.
    expect(
      screen.getByText(/This is the full text the cloud backup could receive/),
    ).toBeInTheDocument();
  });

  it('keeps Device only when the person cancels, and switches back without asking', async () => {
    const { patient } = await account({
      state: { facts: FACTS, privacy: 'CLOUD_BACKUP', cloudConsentAt: '2026-11-01T09:00:00.000Z' },
    });
    const d = within(await dial());
    fireEvent.click(d.getByRole('radio', { name: /Device only/ }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(async () => expect((await saved(patient)).privacy).toBe('DEVICE_ONLY'));

    fireEvent.click(d.getByRole('radio', { name: /Device first, private cloud backup/ }));
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(d.getByRole('radio', { name: /Device only/ })).toBeChecked();
    expect((await saved(patient)).privacy).toBe('DEVICE_ONLY');
  });

  it('lets a demo switch the cloud backup, and says why it starts on', async () => {
    await renderPatient('/privacy', { state: { facts: FACTS } });
    const d = within(await dial());
    expect(
      d.getByText(/synthetic patient, so the private cloud backup starts on/),
    ).toBeInTheDocument();
    expect(d.getByRole('radio', { name: /Device only/ })).toBeEnabled();
    expect(d.getByRole('radio', { name: /Device first, private cloud backup/ })).toBeEnabled();
  });

  it('shows exactly what would leave: the de-identified summary, with no dates or record text', async () => {
    await account();
    const toggle = await screen.findByRole('button', { name: 'See exactly what would leave' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const text = screen.getByText(/^F1 /, { selector: 'pre' }).textContent ?? '';
    expect(text).toMatch(/^F4 primary_cancer=BREAST$/m);
    expect(text).toMatch(/^F33 \w+=1$/m);
    // Dates become whole months; the record's own words never appear.
    expect(text).not.toContain('2024-03-14');
    expect(text).not.toContain('2026-11-01');
    expect(text).not.toContain('Jane');
    expect(text).toMatch(/UNKNOWN/);
    fireEvent.click(toggle);
    expect(screen.queryByText(/^F1 /, { selector: 'pre' })).toBeNull();
  });

  it('lists every ledger entry and sums them up', async () => {
    const { patient } = await account();
    const section = await screen.findByRole('region', { name: 'Privacy ledger' });
    expect(within(section).getByText('Nothing yet.')).toBeInTheDocument();
    await appendLedger(patient, ENTRIES);

    const table = await within(section).findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    // Newest first.
    expect(rows[0]).toHaveTextContent('Encrypted brief');
    expect(rows[0]).toHaveTextContent('firestore.googleapis.com');
    expect(rows[0]).toHaveTextContent('Encrypted (unreadable to the server)');
    expect(rows[1]).toHaveTextContent('AI check on this device');
    expect(rows[1]).toHaveTextContent('Nothing left this device');
    expect(rows[2]).toHaveTextContent('Download the trial list');
    expect(rows[2]).toHaveTextContent('inclusion-2fd28-app.web.app');
    expect(rows[2]).toHaveTextContent('Public (same for everyone)');
    expect(
      within(section).getByText(
        '1 check on this device · 1 encrypted upload (only you hold the key) · 0 de-identified summaries sent to the cloud AI · 1 public download',
      ),
    ).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: 'Export the ledger' })).toBeInTheDocument();
  });

  it('saves the auto-wipe choice', async () => {
    const { patient } = await account();
    const select = await screen.findByLabelText('Erase automatically if I don’t use Inclusion for');
    expect(select).toHaveValue('');
    fireEvent.change(select, { target: { value: '30' } });
    await waitFor(async () => expect((await saved(patient)).autoWipeDays).toBe(30));
    expect(select).toHaveValue('30');
    fireEvent.change(select, { target: { value: '' } });
    await waitFor(async () => expect((await saved(patient)).autoWipeDays).toBeNull());
  });

  describe('Panic Wipe', () => {
    afterEach(() => vi.restoreAllMocks());

    it('erases the vault and the ledger after the person confirms', async () => {
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
      const { patient } = await account({
        state: { facts: FACTS, saved: ['NCT90000001'], trialNotes: { NCT90000001: 'Ask Dr. R' } },
        patient: { openVault: freshHandles() },
      });
      await appendLedger(patient, ENTRIES);
      const ledger = await screen.findByRole('region', { name: 'Privacy ledger' }, SLOW);
      await within(ledger).findByRole('table', {}, SLOW);

      fireEvent.click(screen.getByRole('button', { name: 'Erase everything now' }));
      expect(confirm).toHaveBeenCalledWith(
        'Erase everything on this device? This can’t be undone.',
      );
      expect(
        await screen.findByText('Everything on this device was erased.', {}, SLOW),
      ).toBeInTheDocument();
      const after = await saved(patient);
      expect(after?.facts ?? {}).toEqual({});
      expect(after?.saved ?? []).toEqual([]);
      expect(after?.trialNotes ?? {}).toEqual({});
      expect(await patient.port.ledger.list()).toEqual([]);
      const cleared = await screen.findByRole('region', { name: 'Privacy ledger' }, SLOW);
      expect(await within(cleared).findByText('Nothing yet.', {}, SLOW)).toBeInTheDocument();
    });

    it('erases nothing when the person cancels', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(false);
      const { patient } = await account();
      fireEvent.click(await screen.findByRole('button', { name: 'Erase everything now' }));
      await waitFor(async () => expect(Object.keys((await saved(patient)).facts)).toHaveLength(3));
      expect(screen.queryByText('Everything on this device was erased.')).toBeNull();
    });
  });
});
