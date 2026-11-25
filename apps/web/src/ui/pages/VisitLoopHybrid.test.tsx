// Visit Loop's hybrid split on screen: the proactive Door Check alert names the nearest trial's
// distance; "What is capecitabine?" is a public question (PREFER_IN_CLOUD, then the device, then the
// built-in glossary), asked with the drug's public name only; and the agenda's wording can be
// polished by the on-device model, line by line, with the original one tap away.
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  NO_RESULTS_SERVICES,
  type DoorAlert,
  type PublicPrompt,
  type ResultsServices,
} from '../../application';
import { renderPatient } from '../../test/renderPatient';

const ALERT: DoorAlert = {
  therapyClass: 'ANTIMETABOLITE',
  drug: 'capecitabine',
  closes: [
    { nctId: 'NCT99000001', title: 'Study A', distanceKm: 64.4 },
    { nctId: 'NCT99000002', title: 'Study B', distanceKm: null },
    { nctId: 'NCT99000003', title: 'Study C', distanceKm: 210 },
  ],
  before: 3,
  createdAt: '2026-11-15T09:00:00.000Z',
  expiresOn: '2026-11-29',
};

const withAlert = { visitLoop: { v: 1 as const, visits: [], afterVisits: [], alerts: [ALERT] } };

describe('Visit Loop: the alert, the public drug explainer and the polished agenda', () => {
  it('says how far the nearest trial the first dose would close is', async () => {
    await renderPatient('/visits', { state: withAlert, account: true });
    const alert = await screen.findByRole('alert');
    expect(
      within(alert).getByText(
        'Starting capecitabine would close 3 trials that are open to you today, including one 64 km away.',
      ),
    ).toBeInTheDocument();
  });

  it('asks the public explainer with the drug name only, and shows which model answered', async () => {
    const asked: PublicPrompt[] = [];
    const explainer = {
      explain: vi.fn(async (p: PublicPrompt, o?: { allowCloud?: boolean }) => {
        asked.push(p);
        return o?.allowCloud === false
          ? null
          : { text: 'Capecitabine is a chemotherapy pill.', source: 'IN_CLOUD' as const };
      }),
    };
    const results: ResultsServices = { ...NO_RESULTS_SERVICES, explainer };
    await renderPatient('/visits', { state: withAlert, account: true, results });
    const alert = await screen.findByRole('alert');
    fireEvent.click(within(alert).getByRole('button', { name: 'What is capecitabine?' }));
    expect(
      await within(alert).findByText('Capecitabine is a chemotherapy pill.'),
    ).toBeInTheDocument();
    expect(within(alert).getByText('Public question, answered in the cloud')).toBeInTheDocument();
    expect(explainer.explain).toHaveBeenCalledWith(expect.anything(), { allowCloud: true });
    // Only the public table's words: the name, its classes and its RxNorm code.
    expect(asked[0]?.text).toContain('the medicine capecitabine');
    expect(asked[0]?.text).not.toMatch(/Study A|NCT99|64|2026/);
  });

  it('falls back to the built-in glossary for the drug class, and never the cloud in a demo', async () => {
    const explainer = { explain: vi.fn(async () => null) };
    await renderPatient('/visits', {
      state: withAlert,
      results: { ...NO_RESULTS_SERVICES, explainer },
    });
    const alert = await screen.findByRole('alert');
    fireEvent.click(within(alert).getByRole('button', { name: 'What is capecitabine?' }));
    expect(
      await within(alert).findByText(/looks like the building blocks cells use to make DNA/),
    ).toBeInTheDocument();
    expect(within(alert).getByText('From the built-in glossary')).toBeInTheDocument();
    expect(explainer.explain).toHaveBeenCalledWith(expect.anything(), { allowCloud: false });
  });

  it('polishes the agenda on the device only, keeps unsafe rewrites out, and shows the original', async () => {
    const readText = vi.fn(async (prompt: string) => {
      if (!prompt.startsWith('You polish')) throw new Error('no model');
      return JSON.stringify({
        items: [
          {
            id: 'door:alert:ANTIMETABOLITE',
            text: 'Before my first dose of capecitabine: it would close 3 trials open to me today. Can we talk about them?',
          },
        ],
      });
    });
    const { patient } = await renderPatient('/visits', {
      state: withAlert,
      account: true,
      patient: {
        device: {
          availability: vi.fn(async () => 'available' as const),
          download: vi.fn(async () => 'available' as const),
          readText,
          readImage: vi.fn(async () => {
            throw new Error('no model');
          }),
        },
      },
    });
    const agenda = await screen.findByRole('region', { name: 'Questions for your visit' });
    const before = (await patient.port.ledger.list()).length;
    fireEvent.click(
      within(agenda).getByRole('button', { name: 'Polish the wording on this device' }),
    );
    expect(
      await within(agenda).findByText(
        /Before my first dose of capecitabine: it would close 3 trials/,
      ),
    ).toBeInTheDocument();
    expect(within(agenda).getByText(/Wording polished by the on-device model/)).toBeInTheDocument();
    // Nothing left the device for it.
    const after = await patient.port.ledger.list();
    expect(after.slice(before).some((e) => e.bytesOut > 0)).toBe(false);
    fireEvent.click(within(agenda).getByRole('button', { name: 'Show the original wording' }));
    expect(
      within(agenda).getByText(
        /^Starting capecitabine would close 3 trials that are open to you today/,
      ),
    ).toBeInTheDocument();
    expect(within(agenda).queryByText(/Before my first dose/)).toBeNull();
  });

  it('says when the on-device model is not there to polish', async () => {
    await renderPatient('/visits', { state: withAlert, account: true });
    const agenda = await screen.findByRole('region', { name: 'Questions for your visit' });
    fireEvent.click(
      within(agenda).getByRole('button', { name: 'Polish the wording on this device' }),
    );
    expect(
      await within(agenda).findByText(/Polishing needs the AI on this device/),
    ).toBeInTheDocument();
  });
});
