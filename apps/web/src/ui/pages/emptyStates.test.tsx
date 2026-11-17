// A new account has no records yet. Every screen that has nothing to show says what is missing and
// offers the next step, instead of a blank or a bare sentence.
import { screen, within } from '@testing-library/react';
import { renderPatient } from '../../test/renderPatient';

const card = async (title: string) => {
  const heading = (await screen.findAllByText(title)).find((el) => el.closest('section')) ?? null;
  const section = heading?.closest('section');
  if (!section) throw new Error(`no section for ${title}`);
  return within(section);
};

describe('a new account with no data', () => {
  it.each([
    [
      '/facts',
      'No facts yet',
      [
        ['Add records', '/records'],
        ['Guided questions', '/interview'],
      ],
    ],
    [
      '/timeline',
      'No treatments to show yet',
      [
        ['Add records', '/records'],
        ['Your facts', '/facts'],
      ],
    ],
    [
      '/results',
      'Add your facts to check trials',
      [
        ['Add records', '/records'],
        ['Guided questions', '/interview'],
      ],
    ],
    ['/brief', 'Your brief starts with your facts', [['Add records', '/records']]],
    ['/door-check', 'Check trials first', [['Add records', '/records']]],
  ])('%s explains what is missing and links to the next step', async (path, title, links) => {
    await renderPatient(path, { account: true, uid: 'user-1' });
    const c = await card(title);
    for (const [name, href] of links as [string, string][]) {
      expect(c.getByRole('link', { name })).toHaveAttribute('href', href);
    }
  });

  it('asks to confirm facts that are waiting for review before checking trials', async () => {
    await renderPatient('/results', {
      account: true,
      uid: 'user-1',
      state: {
        facts: {
          age_years: {
            id: 'age_years',
            value: 52,
            method: 'DETERMINISTIC',
            source: { document: 'DEMOGRAPHICS', quote: 'birthDate: 1974-02-01' },
            status: 'EXTRACTED',
            updatedAt: '2026-11-17T08:00:00.000Z',
          },
        },
      },
    });
    const c = await card('Confirm your facts to check trials');
    expect(c.getByRole('link', { name: 'Review your facts' })).toHaveAttribute('href', '/facts');
  });

  it('hides Door Check’s form until there are results to compare with', async () => {
    await renderPatient('/door-check', { account: true, uid: 'user-1' });
    expect(await screen.findByRole('heading', { name: 'Check trials first' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Drug name your oncologist suggested')).toBeNull();
  });

  it('offers results and every trial when nothing is saved', async () => {
    await renderPatient('/saved', { account: true, uid: 'user-1' });
    const c = await card('Saved trials');
    expect(c.getByText('No saved trials yet')).toBeInTheDocument();
    expect(c.getByRole('link', { name: 'See your results' })).toHaveAttribute('href', '/results');
    expect(c.getByRole('link', { name: 'All trials' })).toHaveAttribute('href', '/browse');
  });
});
