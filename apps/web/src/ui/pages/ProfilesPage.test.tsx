import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import {
  PATIENT_KEY,
  PROFILES_KEY,
  type PatientState,
  type ProfilesIndex,
} from '../../application';
import { setFact } from '../../records/facts';
import { renderPatient } from '../../test/renderPatient';
import { en } from '../../application/i18n/catalogs/en';

const AT = '2026-11-15T10:00:00Z';
const REPORT_BUTTON = en.records.reportButton;

async function addPerson(name: string) {
  fireEvent.change(await screen.findByLabelText('What do you call them?'), {
    target: { value: name },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add and open' }));
  await screen.findByText(`You’re looking at ${name}’s workspace.`);
}

describe('Caregiver profiles', () => {
  it('opens a new person in their own, empty, separately stored workspace', async () => {
    const facts = setFact({}, 'primary_cancer', { value: 'BREAST' }, 'PATIENT', AT);
    const { patient } = await renderPatient('/people', {
      account: true,
      uid: 'u1',
      state: { facts },
    });
    await addPerson('Mom');

    const idx = (await patient.port.openVault('u1').get(PROFILES_KEY)) as ProfilesIndex;
    expect(idx.list.map((p) => p.label)).toEqual(['Mom']);
    const momOwner = `u1.p.${idx.active}`;

    // Mom's workspace starts empty and is saved in her own vault; the account's facts are untouched.
    fireEvent.click(screen.getByRole('link', { name: 'Your facts' }));
    await waitFor(async () =>
      expect(await patient.port.openVault(momOwner).get(PATIENT_KEY)).toBeDefined(),
    );
    const mom = (await patient.port.openVault(momOwner).get(PATIENT_KEY)) as PatientState;
    expect(mom.facts).toEqual({});
    const own = (await patient.port.openVault('u1').get(PATIENT_KEY)) as PatientState;
    expect(own.facts.primary_cancer?.value).toBe('BREAST');

    // Switching back opens the account holder's own workspace again.
    fireEvent.change(screen.getByLabelText('Whose workspace'), { target: { value: '__self__' } });
    await waitFor(() =>
      expect(screen.queryByText('You’re looking at Mom’s workspace.')).not.toBeInTheDocument(),
    );
  });

  it('erases a person’s vault when they are removed', async () => {
    const { patient } = await renderPatient('/people', { account: true, uid: 'u1' });
    await addPerson('Dad');
    const idx = (await patient.port.openVault('u1').get(PROFILES_KEY)) as ProfilesIndex;
    const dadVault = patient.port.openVault(`u1.p.${idx.active}`);
    await waitFor(async () => expect(await dadVault.get(PATIENT_KEY)).toBeDefined());

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, erase' }));
    await waitFor(async () => expect(await dadVault.get(PATIENT_KEY)).toBeUndefined());
    expect(((await patient.port.openVault('u1').get(PROFILES_KEY)) as ProfilesIndex).list).toEqual(
      [],
    );
    expect(screen.queryByText(/looking at Dad/)).not.toBeInTheDocument();
  });

  it('Panic Wipe erases every person’s workspace', async () => {
    const { patient } = await renderPatient('/people', { account: true, uid: 'u1' });
    await addPerson('Mom');
    const idx = (await patient.port.openVault('u1').get(PROFILES_KEY)) as ProfilesIndex;
    const momVault = patient.port.openVault(`u1.p.${idx.active}`);
    await waitFor(async () => expect(await momVault.get(PATIENT_KEY)).toBeDefined());

    fireEvent.click(screen.getByRole('link', { name: 'Privacy' }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Erase everything now' }));
    expect(confirm).toHaveBeenCalled();
    await waitFor(async () => expect(await momVault.get(PATIENT_KEY)).toBeUndefined());
    expect(await patient.port.openVault('u1').get(PROFILES_KEY)).toBeUndefined();
  });

  it('keeps a person added while another is being removed', async () => {
    const { patient } = await renderPatient('/people', { account: true, uid: 'u1' });
    await addPerson('Dad');
    // The new workspace's providers (Results, Visit Loop, Pulse, Hearth) load before the list does.
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, erase' }));
    // Add Mom at once, while Dad's vault is still being erased.
    fireEvent.change(screen.getByLabelText('What do you call them?'), { target: { value: 'Mom' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add and open' }));
    await waitFor(async () =>
      expect(
        ((await patient.port.openVault('u1').get(PROFILES_KEY)) as ProfilesIndex).list.map(
          (p) => p.label,
        ),
      ).toEqual(['Mom']),
    );
  });

  it('drops an on-device reading that finishes after switching to another person', async () => {
    let release: (v: string) => void = () => undefined;
    const slow = new Promise<string>((r) => (release = r));
    const { patient } = await renderPatient('/records', {
      account: true,
      uid: 'u1',
      patient: {
        device: {
          availability: vi.fn(async () => 'available' as const),
          download: vi.fn(async () => 'available' as const),
          readText: vi.fn(() => slow),
          readImage: vi.fn(async () => ''),
        },
      },
    });
    const report = await screen.findByLabelText('Report text');
    fireEvent.change(report, { target: { value: 'HER2 (IHC): 1+. ER positive (80%).' } });
    fireEvent.click(screen.getByRole('button', { name: REPORT_BUTTON }));
    // Switch to a new person while the model is still reading.
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Your workspace' })).getByRole('link', {
        name: 'Today',
      }),
    );
    fireEvent.click(await screen.findByRole('link', { name: /someone else/i }));
    await addPerson('Mom');
    release('{"facts":[{"id":"her2_status","value":"LOW","quote":"HER2 (IHC): 1+"}]}');
    const idx = (await patient.port.openVault('u1').get(PROFILES_KEY)) as ProfilesIndex;
    await waitFor(async () =>
      expect(await patient.port.openVault(`u1.p.${idx.active}`).get(PATIENT_KEY)).toBeDefined(),
    );
    const mom = (await patient.port
      .openVault(`u1.p.${idx.active}`)
      .get(PATIENT_KEY)) as PatientState;
    expect(mom.facts).toEqual({});
  });
});
