// Door Check (MAT-08): before starting a treatment, which of the person's trial doors it would
// close or open, with the exact rule wording. A drug name or a drug type; offline and instant.
import { fireEvent, screen, within } from '@testing-library/react';
import type { CriteriaProgram } from '../../application';
import { fact, store } from '../../test/fakeFacts';
import { fakeProgram } from '../../test/fakePrograms';
import { renderPatient } from '../../test/renderPatient';

const BREAST: CriteriaProgram['hard'][number] = {
  id: 'h1',
  kind: 'INCLUSION',
  span: 'Histologically confirmed breast cancer',
  op: 'eq',
  fact: 'primary_cancer',
  value: 'BREAST',
};

const PROGRAMS: readonly CriteriaProgram[] = [
  // Open today; closed by a topoisomerase-I ADC such as Enhertu.
  fakeProgram('NCT91000001', {
    title: 'Study for people who never had T-DXd',
    hard: [
      BREAST,
      {
        id: 'x1',
        kind: 'EXCLUSION',
        span: 'Prior treatment with a topoisomerase I inhibitor ADC',
        op: 'exists',
        fact: 'prior_therapy_classes',
        value: ['ADC_TOPO1'],
      },
    ],
  }),
  // Closed today; opened by it.
  ...['NCT91000002', 'NCT91000003'].map((id, i) =>
    fakeProgram(id, {
      title: i === 0 ? 'Study after T-DXd' : 'Study of a next step after an ADC',
      hard: [
        BREAST,
        {
          id: 'i1',
          kind: 'INCLUSION',
          span: 'Progression after trastuzumab deruxtecan',
          op: 'exists',
          fact: 'prior_therapy_classes',
          value: ['ADC_TOPO1'],
        },
      ],
    }),
  ),
  // Open today; closed only if this is a new line of treatment.
  fakeProgram('NCT91000004', {
    title: 'Study for one prior line',
    hard: [
      BREAST,
      {
        id: 'l1',
        kind: 'INCLUSION',
        span: 'No more than one prior line of therapy for metastatic disease',
        op: 'lte',
        fact: 'prior_lines_metastatic',
        value: 1,
      },
    ],
  }),
  // Not affected.
  fakeProgram('NCT91000005', { title: 'Study of a pill for everyone', hard: [BREAST] }),
];

const FACTS = store(
  fact('primary_cancer', 'BREAST'),
  fact('ecog', 1, { observedAt: '2026-11-01' }),
  fact('prior_therapy_classes', ['TAXANE'], { complete: true }),
  fact('prior_lines_metastatic', 1),
);

const open = () => renderPatient('/door-check', { programs: PROGRAMS, state: { facts: FACTS } });

const result = () => screen.findByRole('region', { name: /^If you start / });
const column = (region: HTMLElement, heading: RegExp) =>
  within(region).getByRole('heading', { level: 3, name: heading }).parentElement as HTMLElement;
const quotes = (el: HTMLElement) =>
  [...el.querySelectorAll('blockquote')].map((q) => q.textContent);

describe('Door Check', () => {
  it('shows which trials a drug would close and open, and the rule behind each', async () => {
    await open();
    const check = await screen.findByRole('button', { name: 'Check' });
    expect(check).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Drug name your oncologist suggested'), {
      target: { value: 'Enhertu' },
    });
    fireEvent.click(check);

    const r = await result();
    expect(within(r).getByRole('heading', { level: 2 })).toHaveTextContent(
      /^If you start trastuzumab deruxtecan \(Antibody–drug conjugate, topoisomerase type/i,
    );
    const closes = column(r, /^Would close 2 of the 3 trials still open to you$/);
    expect(
      within(closes).getByRole('link', { name: 'Study for people who never had T-DXd' }),
    ).toHaveAttribute('href', '/trials/NCT91000001');
    expect(
      within(closes).getByRole('link', { name: 'Study for one prior line' }),
    ).toBeInTheDocument();
    expect(within(closes).getAllByText('Because of this rule:')).toHaveLength(2);
    expect(quotes(closes)).toEqual([
      'Prior treatment with a topoisomerase I inhibitor ADC',
      'No more than one prior line of therapy for metastatic disease',
    ]);

    const opens = column(r, /^Would open 2 trials$/);
    expect(within(opens).getByRole('link', { name: 'Study after T-DXd' })).toBeInTheDocument();
    expect(
      within(opens).getByRole('link', { name: 'Study of a next step after an ADC' }),
    ).toBeInTheDocument();
    expect(quotes(opens)).toEqual([
      'Progression after trastuzumab deruxtecan',
      'Progression after trastuzumab deruxtecan',
    ]);
    expect(within(r).queryByText('Study of a pill for everyone')).toBeNull();
    expect(
      within(r).getByText(/This is worth a conversation with your oncologist/),
    ).toBeInTheDocument();
  });

  it('does not count a new line when the treatment would not be one', async () => {
    await open();
    fireEvent.change(await screen.findByLabelText('Drug name your oncologist suggested'), {
      target: { value: 'trastuzumab deruxtecan' },
    });
    fireEvent.click(screen.getByLabelText('This would be a new treatment line'));
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    const closes = column(await result(), /^Would close 1 of the 3 trials still open to you$/);
    expect(within(closes).queryByRole('link', { name: 'Study for one prior line' })).toBeNull();
  });

  it('checks a drug type picked from the list', async () => {
    await open();
    fireEvent.change(await screen.findByLabelText('Or choose a drug type'), {
      target: { value: 'ADC_TOPO1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    const r = await result();
    expect(within(r).getByRole('heading', { level: 2 })).toHaveTextContent(
      'If you start Antibody–drug conjugate, topoisomerase type (like T-DXd)',
    );
    expect(column(r, /^Would open 2 trials$/)).toBeInTheDocument();
  });

  it('says when a treatment would close and open nothing', async () => {
    await open();
    fireEvent.change(await screen.findByLabelText('Or choose a drug type'), {
      target: { value: 'ENDOCRINE' },
    });
    fireEvent.click(screen.getByLabelText('This would be a new treatment line'));
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    const r = await result();
    expect(
      within(r).getByText('Would close none of the trials still open to you.'),
    ).toBeInTheDocument();
    expect(within(r).getByText('Would open no new trials.')).toBeInTheDocument();
  });

  it('says plainly when it does not know the drug name', async () => {
    await open();
    fireEvent.change(await screen.findByLabelText('Drug name your oncologist suggested'), {
      target: { value: 'Notarealmab' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(
      await screen.findByText(
        'We don’t know this drug name. Try the generic name, or choose a drug type.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /^If you start / })).toBeNull();
  });

  it('adds the result to the brief for the care team', async () => {
    await open();
    fireEvent.change(await screen.findByLabelText('Drug name your oncologist suggested'), {
      target: { value: 'Enhertu' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add to my brief' }));
    expect(screen.getByText('Added to your brief.')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('link', { name: 'Brief' })[0] as HTMLElement);
    const doc = await screen.findByRole('article', { name: 'Oncologist Brief' });
    expect(
      within(doc).getByText(
        /^Starting trastuzumab deruxtecan would close 2 and open 2 of these trials\.$/i,
      ),
    ).toBeInTheDocument();
  });

  it('opens Crossroads with the checked drug as path A', async () => {
    await open();
    fireEvent.change(await screen.findByLabelText('Drug name your oncologist suggested'), {
      target: { value: 'Enhertu' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await result();
    fireEvent.click(screen.getByRole('link', { name: 'Compare paths in Crossroads' }));
    const a = await screen.findByRole('article', { name: /^Path A:/ });
    expect(a).toHaveTextContent(/trastuzumab deruxtecan/i);
    expect(a).toHaveTextContent(/Closes \d+ of \d+ trials open today/);
    expect(screen.getByText('For a conversation with your oncologist')).toBeInTheDocument();
  });

  it('asks for facts first when there is nothing to compare', async () => {
    await renderPatient('/door-check', { programs: PROGRAMS });
    expect(await screen.findByText('Check trials first')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check' })).toBeNull();
  });
});
