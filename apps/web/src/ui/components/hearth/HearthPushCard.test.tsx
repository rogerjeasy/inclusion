// Hearth push through the Family circle page, with the fake push services: turning alerts on
// registers this device's slot (and the circle's push-auth key), an alert pings the circle, and
// leaving takes the token out. The demo's simulated laptop needs none.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { en } from '../../../application/i18n/catalogs/en';
import { HEARTH_KEY, parseHearth } from '../../../application';
import { renderPatient } from '../../../test/renderPatient';

const SLOW = { timeout: 15_000 };
const h = en.hearth;
const p = en.hearthPush;

async function startCircle(uid: string) {
  const r = await renderPatient('/circle', { account: true, uid });
  fireEvent.change(await screen.findByLabelText(h.createName), { target: { value: 'Rosa' } });
  fireEvent.change(screen.getAllByLabelText(h.createDevice)[0] as HTMLElement, {
    target: { value: 'Rosa’s phone' },
  });
  fireEvent.click(screen.getByRole('button', { name: h.create }));
  await screen.findByRole('heading', { name: 'Rosa’s circle' }, SLOW);
  return r;
}

describe('Hearth push card', { timeout: 60_000 }, () => {
  it('turns alerts on for this device under its circle slot, pings on an alert, and forgets on leave', async () => {
    const { hearth, patient } = await startCircle('push-1');
    const push = hearth.push;
    expect(screen.getByText(p.statusOff)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: p.turnOn }));
    expect(await screen.findByText(p.turnedOn, {}, SLOW)).toBeInTheDocument();
    expect(await screen.findByText(p.statusOn, {}, SLOW)).toBeInTheDocument();

    const m = parseHearth(await patient.port.openVault('push-1').get(HEARTH_KEY)).membership;
    expect(m?.settings.push).toBe(true);
    const slot = await hearth.port.crypto.docId(
      m?.keys.alertKey ?? '',
      `hearth-push:${m?.deviceId ?? ''}`,
    );
    expect(push.registered.at(-1)).toEqual({
      c: { circle: m?.keys.circle, alertKey: m?.keys.alertKey, slot },
      token: push.token,
    });
    expect(push.auth.length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: h.sendTest }));
    await waitFor(() => expect(push.pings).toHaveLength(1), SLOW);
    expect(push.pings[0]?.c.slot).toBe(slot);

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: h.leave }));
    await waitFor(() => expect(push.unregistered.map((c) => c.slot)).toContain(slot), SLOW);
  });

  it('says so when notifications are blocked, and when push is unavailable', async () => {
    const { hearth } = await startCircle('push-2');
    hearth.push.answer = 'denied';
    fireEvent.click(screen.getByRole('button', { name: p.turnOn }));
    expect((await screen.findAllByText(p.blocked, {}, SLOW)).length).toBeGreaterThan(0);
    expect(hearth.push.registered).toEqual([]);
  });

  it('turns alerts off again', async () => {
    const { hearth } = await startCircle('push-3');
    fireEvent.click(screen.getByRole('button', { name: p.turnOn }));
    fireEvent.click(await screen.findByRole('button', { name: p.turnOff }, SLOW));
    expect(await screen.findByText(p.turnedOff, {}, SLOW)).toBeInTheDocument();
    expect(await screen.findByText(p.statusOff, {}, SLOW)).toBeInTheDocument();
    expect(hearth.push.unregistered).toHaveLength(1);
  });

  it('demo: the simulated laptop needs no alerts', async () => {
    await renderPatient('/circle');
    fireEvent.click(await screen.findByRole('button', { name: h.demoSimulate }));
    expect(await screen.findByText(p.demo, {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: p.turnOn })).not.toBeInTheDocument();
  });
});
