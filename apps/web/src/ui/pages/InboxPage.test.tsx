// Results Before the Call in the demo: the synthetic portal delivers Rosa's nadir CBC, then her
// recovered CBC and a CT report; the report is read verbatim on the device, the public test
// explainer says which mode ran, calm mode holds results, and adding values updates the doors.
import { fireEvent, screen, within } from '@testing-library/react';
import type { FhirResource } from 'fhir/r4';
import { NO_RESULTS_SERVICES, type ResultsServices } from '../../application';
import { forge } from '../../records/facts';
import { mapFhir } from '../../records/fhir';
import { samplePatient } from '../../records/samples';
import { renderPatient } from '../../test/renderPatient';

function rosaState() {
  const s = samplePatient('rosa');
  if (!s) throw new Error('no rosa');
  const resources = (s.bundle.entry ?? []).flatMap((e) =>
    e.resource ? [e.resource as FhirResource] : [],
  );
  return {
    sampleId: 'rosa',
    facts: forge({}, mapFhir(resources, '2026-11-21').candidates, '2026-11-21T00:00:00Z'),
  };
}

const check = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /Check the synthetic portal/ }));
  await screen.findByText('New results arrived. They are below.');
};

describe('Results inbox (demo)', () => {
  it('asks how to show results, then delivers new results with trends and a verbatim report', async () => {
    await renderPatient('/new-results', { state: rosaState() });
    expect(
      await screen.findByRole('heading', { name: 'How do you want to see new results?' }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Show me results with explanations/ }));
    await check();
    expect(screen.getAllByText('Absolute neutrophil count (ANC)').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Below the lab’s range').length).toBeGreaterThan(0);
    await check();
    expect(await screen.findByText('What changed since last time')).toBeVisible();
    const marks = document.querySelectorAll('mark.verbatim');
    expect(marks[0]?.textContent).toBe(
      'New 6 mm nodule in the left upper lobe, too small to characterize.',
    );
    expect(screen.getAllByText('Read on this device only').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Up from 0\.9/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Questions for your care team', { selector: 'h3' }).length).toBe(2);
  });

  it('shows the glossary entry with its badge when no model answers the public question', async () => {
    await renderPatient('/new-results', {
      state: {
        ...rosaState(),
        results: { v: 1, calm: 'EXPLAIN', labs: [], reports: [], deliveries: [] },
      },
    });
    await check();
    fireEvent.click(
      screen.getAllByRole('button', { name: 'About the CEA test' })[0] as HTMLElement,
    );
    expect(await screen.findByText('From the built-in glossary')).toBeVisible();
    expect(screen.getByText(/CEA is a protein that some cancers make/)).toBeVisible();
  });

  it('shows the badge of the source that answered, and a demo never allows the cloud', async () => {
    const asked: (boolean | undefined)[] = [];
    const results: ResultsServices = {
      ...NO_RESULTS_SERVICES,
      explainer: {
        explain: async (_prompt, options) => {
          asked.push(options?.allowCloud);
          return { text: 'A CEA test measures a protein in the blood.', source: 'IN_CLOUD' };
        },
      },
    };
    await renderPatient('/new-results', {
      state: {
        ...rosaState(),
        results: { v: 1, calm: 'EXPLAIN', labs: [], reports: [], deliveries: [] },
      },
      results,
    });
    await check();
    fireEvent.click(
      screen.getAllByRole('button', { name: 'About the CEA test' })[0] as HTMLElement,
    );
    expect(await screen.findByText('Public question, answered in the cloud')).toBeVisible();
    expect(asked).toEqual([false]);
  });

  it('calm mode holds results until the team has called', async () => {
    await renderPatient('/new-results', {
      state: {
        ...rosaState(),
        results: { v: 1, calm: 'AFTER_CALL', labs: [], reports: [], deliveries: [] },
      },
    });
    await check();
    const held = await screen.findByRole('heading', { name: 'Results are waiting for you' });
    expect(screen.queryByText('Lab values')).toBeNull();
    fireEvent.click(
      within(held.closest('section') as HTMLElement).getByRole('button', {
        name: /My team has called/,
      }),
    );
    expect(await screen.findByText('Lab values')).toBeVisible();
  });

  it('adding the values updates the facts and reports the doors', async () => {
    const { patient } = await renderPatient('/new-results', {
      state: {
        ...rosaState(),
        results: { v: 1, calm: 'EXPLAIN', labs: [], reports: [], deliveries: [] },
      },
    });
    await check();
    fireEvent.click(screen.getByRole('button', { name: 'Add these values to my facts' }));
    expect(await screen.findByRole('link', { name: /See your trials/ })).toBeVisible();
    expect(screen.getByText('Added to your facts')).toBeVisible();
    void patient;
  });

  it('leaving the inbox marks what it showed as opened', async () => {
    await renderPatient('/new-results', {
      state: {
        ...rosaState(),
        results: { v: 1, calm: 'EXPLAIN', labs: [], reports: [], deliveries: [] },
      },
    });
    await check();
    expect(screen.getByText('New', { selector: '.badge' })).toBeVisible();
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Main sections' })).getByRole('link', {
        name: 'Today',
      }),
    );
    expect(await screen.findByText('Nothing new since you last looked.')).toBeVisible();
  });
});
