// Crossroads: Rosa's paths after progression, side by side, with what each
// leaves open; a table alternative; a template summary that cites cells; saving and the brief.
import { fireEvent, screen, within } from '@testing-library/react';
import { loadFixture } from '@inclusion/conformance';
import type { CriteriaProgram } from '../../application';
import { fact, store } from '../../test/fakeFacts';
import { renderPatient } from '../../test/renderPatient';

const PROGRAMS = ['401', '402', '403', '404', '405'].map(
  (n) => loadFixture(`NCT99000${n}.json`) as CriteriaProgram,
);

const ROSA = store(
  fact('primary_cancer', 'BREAST'),
  fact('er_status', 'NEGATIVE'),
  fact('her2_status', 'LOW'),
  fact('prior_lines_metastatic', 2),
  fact('prior_therapy_classes', ['TAXANE', 'PLATINUM', 'ANTHRACYCLINE'], { complete: true }),
  fact('last_systemic_therapy_date', '2026-10-02'),
  fact('last_chemotherapy_date', '2026-10-02'),
);

const open = (extra = {}) =>
  renderPatient('/crossroads', {
    programs: PROGRAMS,
    state: {
      facts: ROSA,
      sampleId: 'rosa',
      travel: { zip: '43210', radiusKm: 160, lat: 39.96, lon: -83.0 },
    },
    ...extra,
  });

const card = (letter: string) =>
  screen.findByRole('article', { name: new RegExp(`^Path ${letter}:`) });

describe('Crossroads', () => {
  it('says it is for a conversation with the oncologist, never a recommendation', async () => {
    await open();
    expect(await screen.findByText('For a conversation with your oncologist')).toBeInTheDocument();
    expect(screen.getAllByText(/This is not a recommendation/).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/eligible|survival|recommended path/i);
  });

  it('shows the demo story’s therapy closing every door while watching keeps them open', async () => {
    await open();
    const a = await card('A');
    expect(within(a).getByText(/Sacituzumab govitecan/)).toBeInTheDocument();
    expect(within(a).getByText(/^Closes 3 of 3 trials open today/)).toBeInTheDocument();
    const d = await card('D');
    expect(within(d).getByText(/^Closes 0 of 3 trials open today/)).toBeInTheDocument();
  });

  it('opens Rosa’s demo on her story’s two standard options, then a trial and waiting', async () => {
    await open();
    expect(await card('B')).toHaveTextContent(/Eribulin/);
    expect(await card('C')).toHaveTextContent('Join a trial now: NCT99000402');
    expect(await card('D')).toHaveTextContent(/Wait and watch|watch/i);
  });

  it('pre-fills a trial now, a trial from its calendar date and waiting', async () => {
    // Daniel's story names one therapy, so his paths keep the calendar door.
    await open({
      state: {
        facts: ROSA,
        sampleId: 'daniel',
        travel: { zip: '43210', radiusKm: 160, lat: 39.96, lon: -83.0 },
      },
    });
    // The top-ranked possible match today (the nearest), then the calendar door.
    expect(await card('B')).toHaveTextContent('Join a trial now: NCT99000402');
    const c = await card('C');
    expect(c).toHaveTextContent('Join a trial from its calendar date: NCT99000405');
    expect(within(c).getByText(/^Starts /)).toBeInTheDocument();
    // Another trial: travel comes from its site's coordinates and its visit schedule.
    const editor = screen.getByRole('group', { name: 'Path B' });
    fireEvent.change(within(editor).getByLabelText('Trial'), { target: { value: 'NCT99000401' } });
    expect(await card('B')).toHaveTextContent(
      /104 km to the nearest site · about 4 hr 57 min of travel a month/,
    );
    expect(await card('B')).toHaveTextContent('About 3 hr 28 min for each round trip');
  });

  it('has a table alternative whose cells the summary cites', async () => {
    await open();
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row').length).toBeGreaterThan(5);
    expect(within(table).getByText('A.closed')).toBeInTheDocument();
    const summary = screen.getByRole('region', { name: 'In plain words' });
    expect(
      within(summary).getByText(/3 of the 3 trials open today would close/),
    ).toBeInTheDocument();
    const cite = within(summary).getAllByRole('link', { name: 'Table cell A.closed' });
    expect(cite).toHaveLength(1);
    // The citation goes to the very cell it quotes.
    const target = document.getElementById(cite[0]?.getAttribute('href')?.slice(1) ?? '');
    expect(target?.tagName).toBe('TD');
    expect(target).toHaveTextContent(/^3 A\.closed$/);
  });

  it('writes the summary on the device and drops sentences without a cited cell', async () => {
    const readText = vi.fn(async () =>
      JSON.stringify({
        sentences: [
          {
            text: 'Path A would close 3 of the 3 trials open today.',
            cites: ['A.closed', 'A.open'],
          },
          { text: 'Path D is the best choice.', cites: ['D.after'] },
        ],
      }),
    );
    await open({
      patient: {
        device: {
          availability: vi.fn(async () => 'available' as const),
          download: vi.fn(async () => 'available' as const),
          readText,
          readImage: vi.fn(async () => ''),
        },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Write a summary on this device' }));
    const summary = screen.getByRole('region', { name: 'In plain words' });
    expect(await within(summary).findByText(/Path A would close 3 of the 3/)).toBeInTheDocument();
    expect(summary).not.toHaveTextContent('best choice');
    expect(readText).toHaveBeenCalledTimes(1);
  });

  it('saves the paths in the vault and adds the Keep-doors-open section to the brief', async () => {
    await open();
    await card('A');
    fireEvent.change(screen.getByLabelText('Name (optional)'), {
      target: { value: 'After the scan' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save these paths' }));
    expect(await screen.findByText('Saved on this device, encrypted.')).toBeInTheDocument();
    expect(await screen.findByText('After the scan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add to the brief for my oncologist' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Open the brief' }));
    expect(
      await screen.findByRole('heading', { name: 'Keep-doors-open brief' }),
    ).toBeInTheDocument();
  });

  it('removing a path and leaving one asks for two', async () => {
    await open();
    await card('A');
    fireEvent.click(screen.getByRole('button', { name: 'Remove path D' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove path C' }));
    expect(screen.queryByRole('button', { name: 'Remove path B' })).toBeNull();
  });
});
