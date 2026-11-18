// Trial families (TRI-08): near-duplicate trials read as one row that expands, in Results and Browse.
import { fireEvent, screen, within } from '@testing-library/react';
import { BREAST_FACTS } from '../../test/fakeFacts';
import { fakeProgram } from '../../test/fakePrograms';
import { renderPatient } from '../../test/renderPatient';

const family = { id: 'fam-adc1', label: 'Antibody–drug conjugates for HER2-low', size: 2 };
const PROGRAMS = [
  fakeProgram('NCT90000011', { title: 'Sister study one', family }),
  fakeProgram('NCT90000012', { title: 'Sister study two', family }),
  fakeProgram('NCT90000013', { title: 'A study of its own' }),
];

describe('Trial families', () => {
  it('collapses a family in the results into one row that expands', async () => {
    await renderPatient('/results', { programs: PROGRAMS, state: { facts: BREAST_FACTS } });
    const row = (
      await screen.findByRole('heading', {
        name: 'Antibody–drug conjugates for HER2-low: 2 similar studies',
      })
    ).closest('li') as HTMLElement;
    expect(screen.getByRole('link', { name: 'A study of its own' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sister study one' })).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Show all 2' }));
    expect(within(row).getByRole('link', { name: 'Sister study one' })).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Sister study two' })).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Hide them' }));
    expect(screen.queryByRole('link', { name: 'Sister study one' })).toBeNull();
  });

  it('collapses a family in Browse too', async () => {
    await renderPatient('/browse', { programs: PROGRAMS });
    const heading = await screen.findByRole('heading', {
      level: 2,
      name: 'Antibody–drug conjugates for HER2-low: 2 similar studies',
    });
    expect(screen.getByText('Trials found: 3')).toBeInTheDocument();
    fireEvent.click(
      within(heading.closest('li') as HTMLElement).getByRole('button', { name: 'Show all 2' }),
    );
    expect(screen.getByRole('link', { name: 'Sister study two' })).toBeInTheDocument();
  });

  it('shows a lone member as a plain row when a filter hides its sisters', async () => {
    await renderPatient('/browse?q=one', { programs: PROGRAMS });
    expect(await screen.findByRole('link', { name: 'Sister study one' })).toBeInTheDocument();
    expect(screen.queryByText(/similar studies/)).toBeNull();
  });
});
