import { fireEvent, screen, within } from '@testing-library/react';
import { renderPatient } from '../../test/renderPatient';
import { fakeProgram } from '../../test/fakePrograms';

describe('Glossary', () => {
  it('lists every term and finds one by its abbreviation', async () => {
    await renderPatient('/glossary');
    expect(await screen.findByRole('heading', { name: 'Glossary', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Words found: 42')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Find a word'), { target: { value: 'washout' } });
    expect(screen.getByText('Words found: 1')).toBeInTheDocument();
    expect(screen.getByText('Washout period')).toBeInTheDocument();
  });

  it('says plainly when nothing matches', async () => {
    await renderPatient('/glossary');
    fireEvent.change(await screen.findByLabelText('Find a word'), { target: { value: 'zzz' } });
    expect(screen.getByText('No word matches “zzz”.')).toBeInTheDocument();
  });

  it('explains a term in a rule on the trial page', async () => {
    await renderPatient('/trials/NCT90000001', {
      programs: [
        fakeProgram('NCT90000001', { plainSummary: 'A study for HER2-low breast cancer.' }),
      ],
    });
    const term = await screen.findByRole('button', { name: 'What “HER2-low” means' });
    fireEvent.click(term);
    const pop = await screen.findByRole('dialog');
    expect(
      within(pop).getByText(/IHC 1\+, or IHC 2\+ with a negative ISH test/),
    ).toBeInTheDocument();
    expect(within(pop).getByRole('link', { name: 'See all words' })).toHaveAttribute(
      'href',
      '/glossary#term-her2Low',
    );
  });
});
