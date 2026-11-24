// UX-06: when nothing is a possible match, Results says so plainly and every next step is a real
// link: widen the radius, settle the top unknowns, see what may open soon, talk to the care team.
import { screen, within } from '@testing-library/react';
import { fact, store } from '../../test/fakeFacts';
import { fakeProgram } from '../../test/fakePrograms';
import { renderPatient } from '../../test/renderPatient';

describe('Empty-result care path', () => {
  it('links all four next steps', async () => {
    // ECOG 3 fails every fake trial's "ECOG 0-1" rule: nothing is a possible match.
    await renderPatient('/results', {
      state: {
        facts: store(
          fact('primary_cancer', 'BREAST'),
          fact('ecog', 3, { observedAt: '2026-11-01' }),
        ),
      },
    });
    const card = (
      await screen.findByRole('heading', { name: 'No trial is a possible match yet' })
    ).closest('section') as HTMLElement;
    const links = within(card)
      .getAllByRole('link')
      .map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([
      ['Widen how far you can travel.', '/facts#travel'],
      ['Take the questions that settle the most trials to your care team.', '/brief#q-title'],
      ['Check the trials that may open soon.', '/browse'],
      ['Talk with your care team about other options.', '/brief#share-title'],
    ]);
  });

  it('points “may open soon” at the Coming up list when there is one', async () => {
    const washout = fakeProgram('NCT90000021', {
      title: 'Study after a chemotherapy break',
      hard: [
        {
          id: 'h1',
          kind: 'INCLUSION',
          span: 'At least 28 days since last chemotherapy',
          op: 'elapsedAtLeast',
          fact: 'last_systemic_therapy_date',
          value: { days: 28 },
        },
      ],
    });
    await renderPatient('/results', {
      programs: [washout],
      state: {
        facts: store(
          fact('primary_cancer', 'BREAST'),
          fact('last_systemic_therapy_date', '2026-11-05'),
        ),
      },
    });
    const link = await screen.findByRole('link', { name: 'Check the trials that may open soon.' });
    expect(link.getAttribute('href')).toMatch(/^\/results#(cal|near)-title$/);
  });
});
