// Your facts (REC-06/10/13): every fact with where it came from and the record's own words; the
// person confirms, edits or removes each one, and picks the right value when records disagree.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { PATIENT_KEY, type PatientState } from '../../application';
import { fact, store } from '../../test/fakeFacts';
import { renderPatient } from '../../test/renderPatient';

const FACTS = store(
  fact('primary_cancer', 'BREAST'),
  fact('her2_status', 'LOW', {
    status: 'EXTRACTED',
    method: 'DETERMINISTIC',
    source: {
      document: 'PATHOLOGY_REPORT',
      date: '2026-10-20',
      quote: 'HER2 IHC 1+, ISH not performed',
    },
  }),
  fact('stage', 'IV', {
    status: 'EXTRACTED',
    method: 'DETERMINISTIC',
    source: { document: 'DIAGNOSIS', date: '2026-09-02' },
  }),
  fact('ecog', 1, {
    status: 'EXTRACTED',
    method: 'DETERMINISTIC',
    observedAt: '2026-11-01',
    source: { document: 'CLINICAL_NOTE', date: '2026-11-01', quote: 'ECOG PS 1' },
    conflicts: [
      {
        id: 'ecog',
        value: 2,
        method: 'DETERMINISTIC',
        observedAt: '2026-09-10',
        source: { document: 'CLINICAL_NOTE', date: '2026-09-10', quote: 'ECOG 2, using a cane' },
      },
    ],
  }),
);

type Patient = Awaited<ReturnType<typeof renderPatient>>['patient'];
const saved = async (p: Patient) =>
  (await p.port.openVault('demo-1').get<PatientState>(PATIENT_KEY)) as PatientState;

const open = () => renderPatient('/facts', { state: { facts: FACTS } });

/** The list item of one fact, found by its name. */
const row = async (label: string) =>
  (await screen.findByText(label, { selector: '.fact-row__label' })).closest('li') as HTMLElement;

describe('Your facts', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists each fact with its status, source, date and the record’s own words', async () => {
    await open();
    expect(
      await screen.findByText('1 confirmed · 3 to review · Records disagree on 1'),
    ).toBeInTheDocument();
    const her2 = await row('HER2');
    expect(her2).toHaveTextContent('Low');
    expect(her2).toHaveTextContent('To review');
    expect(her2).toHaveTextContent('Source: Pathology report, Oct 20, 2026');
    expect(within(her2).getByText('HER2 IHC 1+, ISH not performed')).toBeInTheDocument();
    expect(within(her2).getByText(/What the record says/)).toBeInTheDocument();

    const cancer = await row('Cancer type');
    expect(cancer).toHaveTextContent('Breast cancer');
    expect(cancer).toHaveTextContent('Confirmed');
    expect(cancer).toHaveTextContent('Source: You entered this, Nov 1, 2026');
    // Already confirmed: nothing to confirm.
    expect(within(cancer).queryByRole('button', { name: 'Confirm' })).toBeNull();

    expect(await row('Daily activity level (ECOG)')).toHaveTextContent('Measured Nov 1, 2026');
  });

  it('confirms one fact', async () => {
    const { patient } = await open();
    const her2 = await row('HER2');
    fireEvent.click(within(her2).getByRole('button', { name: 'Confirm' }));
    expect(await within(await row('HER2')).findByText('Confirmed')).toBeInTheDocument();
    await waitFor(async () =>
      expect((await saved(patient)).facts.her2_status).toMatchObject({
        value: 'LOW',
        status: 'CONFIRMED',
      }),
    );
    expect(
      screen.getByText('2 confirmed · 2 to review · Records disagree on 1'),
    ).toBeInTheDocument();
  });

  it('confirms all reviewed facts but skips the one where records disagree', async () => {
    const { patient } = await open();
    expect(
      await screen.findByText('Facts where records disagree are skipped until you choose.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm all reviewed facts' }));
    await waitFor(async () => {
      const { facts } = await saved(patient);
      expect(facts.her2_status?.status).toBe('CONFIRMED');
      expect(facts.stage?.status).toBe('CONFIRMED');
      expect(facts.ecog?.status).toBe('EXTRACTED');
      expect(facts.ecog?.conflicts).toHaveLength(1);
    });
    expect(
      screen.getByText('3 confirmed · 1 to review · Records disagree on 1'),
    ).toBeInTheDocument();
    expect(await row('Daily activity level (ECOG)')).toHaveTextContent('Records disagree');
  });

  it('saves an edited fact as confirmed, entered by the person', async () => {
    const { patient } = await open();
    fireEvent.click(within(await row('HER2')).getByRole('button', { name: 'Edit' }));
    const form = screen.getByRole('form', { name: 'Edit HER2' });
    fireEvent.change(within(form).getByLabelText('Value'), { target: { value: 'POSITIVE' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));

    expect(screen.queryByRole('form', { name: 'Edit HER2' })).toBeNull();
    const her2 = await row('HER2');
    expect(her2).toHaveTextContent('Positive');
    expect(her2).toHaveTextContent('Confirmed');
    expect(her2).toHaveTextContent('You entered this');
    await waitFor(async () =>
      expect((await saved(patient)).facts.her2_status).toMatchObject({
        value: 'POSITIVE',
        status: 'CONFIRMED',
        method: 'PATIENT',
        source: { document: 'MANUAL' },
      }),
    );
  });

  it('refuses a value outside the fact’s range', async () => {
    const { patient } = await open();
    fireEvent.click(
      within(await row('Daily activity level (ECOG)')).getByRole('button', { name: 'Edit' }),
    );
    const form = screen.getByRole('form', { name: 'Edit Daily activity level (ECOG)' });
    fireEvent.change(within(form).getByLabelText(/^Value/), { target: { value: '5' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(within(form).getByText('Enter a number from 0 to 4.')).toBeInTheDocument();
    expect((await saved(patient)).facts.ecog?.value).toBe(1);
  });

  it('removes a fact only after the person confirms', async () => {
    const confirm = vi
      .spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const { patient } = await open();
    fireEvent.click(within(await row('Stage')).getByRole('button', { name: 'Remove' }));
    expect(confirm).toHaveBeenCalledWith('Mark this fact as not known?');
    expect(screen.getByText('Stage', { selector: '.fact-row__label' })).toBeInTheDocument();

    fireEvent.click(within(await row('Stage')).getByRole('button', { name: 'Remove' }));
    await waitFor(() =>
      expect(screen.queryByText('Stage', { selector: '.fact-row__label' })).toBeNull(),
    );
    await waitFor(async () => expect((await saved(patient)).facts.stage).toBeUndefined());
  });

  it('shows both values when records disagree, with their dates, and “Use this value” settles it', async () => {
    const { patient } = await open();
    const ecog = await row('Daily activity level (ECOG)');
    expect(ecog).toHaveTextContent('Records disagree');
    expect(within(ecog).getByText(/Your records disagree/)).toBeInTheDocument();
    // No confirming a value while the records disagree.
    expect(within(ecog).queryByRole('button', { name: 'Confirm' })).toBeNull();
    // One choice per value, newest first, each with its own button.
    const [newer, older] = within(ecog).getAllByRole('listitem') as [HTMLElement, HTMLElement];
    expect(within(ecog).getAllByRole('listitem')).toHaveLength(2);
    expect(newer).toHaveTextContent('1 ECOG');
    expect(newer).toHaveTextContent('Clinic note, Nov 1, 2026');
    expect(within(newer).getByRole('button')).toBeInTheDocument();
    expect(older).toHaveTextContent('2 ECOG');
    expect(older).toHaveTextContent('Clinic note, Sep 10, 2026');
    expect(older).toHaveTextContent('ECOG 2, using a cane');

    fireEvent.click(within(older).getByRole('button', { name: 'Use this value' }));
    await waitFor(async () => {
      const e = (await saved(patient)).facts.ecog;
      expect(e).toMatchObject({ value: 2, status: 'CONFIRMED', observedAt: '2026-09-10' });
      expect(e?.conflicts).toBeUndefined();
    });
    const settled = await row('Daily activity level (ECOG)');
    expect(within(settled).queryByText(/Your records disagree/)).toBeNull();
    expect(settled).toHaveTextContent('Confirmed');
    expect(settled).toHaveTextContent('2 ECOG');
  });
});
