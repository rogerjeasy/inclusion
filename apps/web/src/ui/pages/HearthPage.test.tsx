// Hearth, the family circle (PRV-14), through the UI with fakes: the real circle protocol and Web
// Crypto over an in-memory mailbox.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import {
  admit,
  announce,
  createCircle,
  HEARTH_KEY,
  parseHearth,
  PROFILES_KEY,
  answerInvite,
  normalizePairCode,
  publish,
  readAnswer,
  readView,
  readWelcome,
  type HearthMembership,
  type Joining,
  startInvite,
  type MailItem,
  type ProfilesIndex,
} from '../../application';
import { en } from '../../application/i18n/catalogs/en';
import { renderPatient } from '../../test/renderPatient';

// Key generation and sealing in jsdom are slow: allow a few seconds for each step.
const SLOW = { timeout: 15_000 };

const h = en.hearth;

describe('Hearth page', { timeout: 60_000 }, () => {
  it('starts a circle stored encrypted in this profile’s vault, and invites with a code and QR', async () => {
    const { patient } = await renderPatient('/circle', { account: true, uid: 'u1' });
    fireEvent.change(await screen.findByLabelText(h.createName), { target: { value: 'Rosa' } });
    fireEvent.change(screen.getAllByLabelText(h.createDevice)[0] as HTMLElement, {
      target: { value: 'Rosa’s phone' },
    });
    fireEvent.click(screen.getByRole('button', { name: h.create }));
    expect(await screen.findByRole('heading', { name: 'Rosa’s circle' }, SLOW)).toBeInTheDocument();
    await waitFor(async () => {
      const m = parseHearth(await patient.port.openVault('u1').get(HEARTH_KEY)).membership;
      expect(m?.keys.role).toBe('owner');
    }, SLOW);

    fireEvent.click(screen.getByRole('button', { name: h.invite }));
    expect(await screen.findByRole('img', { name: h.inviteCode }, SLOW)).toBeInTheDocument();
    expect(
      screen.getByText(/^[0-9A-Z]{4} [0-9A-Z]{4} [0-9A-Z]{4} [0-9A-Z]{4}$/),
    ).toBeInTheDocument();
    // The ladder is on the page, with nothing sent to a cloud model.
    expect(screen.getByText(h.zeroCloud)).toBeInTheDocument();
  });

  it('a profile switch in the middle of pairing saves the circle into neither workspace', async () => {
    const { patient, hearth } = await renderPatient('/circle', { account: true, uid: 'u3' });
    // The owner's device, on the same (fake) mailbox.
    const deps = { crypto: hearth.port.crypto, mailbox: hearth.mailbox, now: () => new Date() };
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Rosa’s phone'));
    const invite = await startInvite(deps, owner, 'caregiver');
    fireEvent.change(await screen.findByLabelText(h.joinCode), { target: { value: invite.code } });
    fireEvent.change(screen.getAllByLabelText(h.createDevice)[1] as HTMLElement, {
      target: { value: 'Ana’s laptop' },
    });
    fireEvent.click(screen.getByRole('button', { name: h.join }));
    fireEvent.click(await screen.findByRole('button', { name: h.sasMatch }, SLOW));
    // Before the owner lets this device in, the person opens another profile.
    fireEvent.click(screen.getByRole('link', { name: en.shell.people }));
    fireEvent.change(await screen.findByLabelText('What do you call them?'), {
      target: { value: 'Mom' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add and open' }));
    await screen.findByText('You’re looking at Mom’s workspace.', {}, SLOW);
    const items = await new Promise<readonly MailItem[]>((resolve) => {
      const stop = hearth.mailbox.watch(invite.pairId, 'hearthPair', null, (x) => {
        stop();
        resolve(x);
      });
    });
    const joiner = await readAnswer(deps, owner, invite, items);
    owner = await admit(deps, owner, invite, joiner as NonNullable<typeof joiner>);
    await new Promise((r) => setTimeout(r, 1500));
    const idx = (await patient.port.openVault('u3').get(PROFILES_KEY)) as ProfilesIndex;
    expect(await patient.port.openVault('u3').get(HEARTH_KEY)).toBeUndefined();
    expect(await patient.port.openVault(`u3.p.${idx.active}`).get(HEARTH_KEY)).toBeUndefined();
    expect(owner.roster).toBeDefined();
  });

  it('a caregiver gets a quiet notice for a new alert, and a tap opens the alerts', async () => {
    const { patient, hearth } = await renderPatient('/circle', { account: true, uid: 'u4' });
    const deps = { crypto: hearth.port.crypto, mailbox: hearth.mailbox, now: () => new Date() };
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Rosa’s phone'));
    const invite = await startInvite(deps, owner, 'caregiver');
    fireEvent.change(await screen.findByLabelText(h.joinCode), { target: { value: invite.code } });
    fireEvent.change(screen.getAllByLabelText(h.createDevice)[1] as HTMLElement, {
      target: { value: 'Ana’s phone' },
    });
    fireEvent.click(screen.getByRole('button', { name: h.join }));
    fireEvent.click(await screen.findByRole('button', { name: h.sasMatch }, SLOW));
    const items = await new Promise<readonly MailItem[]>((resolve) => {
      const stop = hearth.mailbox.watch(invite.pairId, 'hearthPair', null, (x) => {
        if (!x.some((i) => i.id === 'answer')) return;
        stop();
        resolve(x);
      });
    });
    const joiner = await readAnswer(deps, owner, invite, items);
    owner = await admit(deps, owner, invite, joiner as NonNullable<typeof joiner>);
    expect(await screen.findByRole('heading', { name: 'Rosa’s circle' }, SLOW)).toBeInTheDocument();
    // Rosa's red Daily Pulse check-in raises the circle's alert.
    await publish(deps, owner, 'alerts', {
      redflag00001: {
        kind: 'RED_FLAG',
        key: 'hearth.alertMsg.redFlag',
        params: {},
        at: new Date().toISOString(),
      },
    });
    const show = patient.port.notifier.show as ReturnType<typeof vi.fn>;
    await waitFor(
      () =>
        expect(show).toHaveBeenCalledWith(h.notifyTitle, 'Rosa may need a call.', {
          tag: 'inclusion-hearth',
          onClick: expect.any(Function),
        }),
      SLOW,
    );
    // Away from the circle, a tap on the notice brings back its alerts and the clinic button.
    fireEvent.click(screen.getByRole('link', { name: en.shell.people }));
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: h.alertsTitle })).not.toBeInTheDocument(),
    );
    const options = show.mock.calls.at(-1)?.[2] as { onClick: () => void };
    act(() => options.onClick());
    expect(await screen.findByRole('heading', { name: h.alertsTitle }, SLOW)).toBeInTheDocument();
    expect(
      await screen.findByText(
        'Rosa may need a call. Check in, and call the care team if anything is worse.',
        {},
        SLOW,
      ),
    ).toBeInTheDocument();
  });

  it('a viewer sees alerts only: no shared facts and no lending its AI', async () => {
    const { hearth } = await renderPatient('/circle', { account: true, uid: 'u5' });
    const deps = { crypto: hearth.port.crypto, mailbox: hearth.mailbox, now: () => new Date() };
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Rosa’s phone'));
    owner = await publish(deps, owner, 'facts', { ecog: { value: 1 } });
    const invite = await startInvite(deps, owner, 'viewer');
    fireEvent.change(await screen.findByLabelText(h.joinCode), { target: { value: invite.code } });
    fireEvent.change(screen.getAllByLabelText(h.createDevice)[1] as HTMLElement, {
      target: { value: 'Neighbour’s tablet' },
    });
    fireEvent.click(screen.getByRole('button', { name: h.join }));
    fireEvent.click(await screen.findByRole('button', { name: h.sasMatch }, SLOW));
    const items = await new Promise<readonly MailItem[]>((resolve) => {
      const stop = hearth.mailbox.watch(invite.pairId, 'hearthPair', null, (x) => {
        if (!x.some((i) => i.id === 'answer')) return;
        stop();
        resolve(x);
      });
    });
    const joiner = await readAnswer(deps, owner, invite, items);
    await admit(deps, owner, invite, joiner as NonNullable<typeof joiner>);
    expect(await screen.findByRole('heading', { name: 'Rosa’s circle' }, SLOW)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: h.alertsTitle })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Shared by Rosa' })).not.toBeInTheDocument();
    expect(screen.queryByText(h.hostToggle)).not.toBeInTheDocument();
    expect(screen.queryByText(h.hostNoModel)).not.toBeInTheDocument();
  });

  it('the patient’s Daily Pulse reaches a caregiver as levels and ratings, not words', async () => {
    const pulse = {
      v: 1,
      checkins: [
        {
          date: '2026-11-15',
          at: '2026-11-15T09:00:00.000Z',
          ratings: { mouth_sores: { severity: 3 } },
          note: 'cannot eat much',
          triage: { level: 'AMBER', rules: ['mouthSores'], revision: 1 },
        },
      ],
    };
    const { hearth } = await renderPatient('/circle', {
      account: true,
      uid: 'u6',
      state: { pulse } as never,
    });
    fireEvent.change(await screen.findByLabelText(h.createName), { target: { value: 'Rosa' } });
    fireEvent.change(screen.getAllByLabelText(h.createDevice)[0] as HTMLElement, {
      target: { value: 'Rosa’s phone' },
    });
    fireEvent.click(screen.getByRole('button', { name: h.create }));
    expect(await screen.findByRole('heading', { name: 'Rosa’s circle' }, SLOW)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: h.invite }));
    const code = (
      await screen.findByText(/^[0-9A-Z]{4} [0-9A-Z]{4} [0-9A-Z]{4} [0-9A-Z]{4}$/, {}, SLOW)
    ).textContent as string;
    // The page's own clock (the invite expires 15 minutes after it, on that clock).
    const deps = { crypto: hearth.port.crypto, mailbox: hearth.mailbox, now: hearth.port.now };
    const joining = (await answerInvite(
      deps,
      normalizePairCode(code) as string,
      'Ana’s phone',
    )) as Joining;
    fireEvent.click(await screen.findByRole('button', { name: h.sasMatch }, SLOW));
    const ana = await new Promise<HearthMembership>((resolve) => {
      const stop = hearth.mailbox.watch(joining.pairId, 'hearthPair', null, (x) => {
        void readWelcome(deps, joining, x).then((m) => {
          if (!m) return;
          stop();
          resolve(m);
        });
      });
    });
    // Ana's device reads the circle: one day of Daily Pulse, its level and rating only.
    await waitFor(async () => {
      const items = await new Promise<readonly MailItem[]>((resolve) => {
        const stop = hearth.mailbox.watch(ana.keys.circle, 'hearthDocs', null, (x) => {
          stop();
          resolve(x);
        });
      });
      const view = await readView(deps, ana, items);
      expect(view.merged.pulse?.['2026-11-15']?.v).toEqual({
        level: 'AMBER',
        worst: { mouth_sores: 3 },
      });
    }, SLOW);
  });

  it('the patient turns off Daily Pulse: the days are withdrawn from the circle, and back on they return', async () => {
    const pulse = {
      v: 1,
      checkins: [
        {
          date: '2026-11-15',
          at: '2026-11-15T09:00:00.000Z',
          ratings: { mouth_sores: { severity: 3 } },
          triage: { level: 'AMBER', rules: ['mouthSores'], revision: 1 },
        },
      ],
    };
    const { patient, hearth } = await renderPatient('/circle', {
      account: true,
      uid: 'u7',
      state: { pulse } as never,
    });
    fireEvent.change(await screen.findByLabelText(h.createName), { target: { value: 'Rosa' } });
    fireEvent.change(screen.getAllByLabelText(h.createDevice)[0] as HTMLElement, {
      target: { value: 'Rosa’s phone' },
    });
    fireEvent.click(screen.getByRole('button', { name: h.create }));
    expect(await screen.findByRole('heading', { name: h.shareTitle }, SLOW)).toBeInTheDocument();
    // Both switches start on, and alerts are never part of them.
    expect(screen.getByLabelText(h.shareRecords)).toBeChecked();
    expect(screen.getByLabelText(h.sharePulse)).toBeChecked();
    expect(screen.getByText(h.shareAlertsNote)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: h.invite }));
    const code = (
      await screen.findByText(/^[0-9A-Z]{4} [0-9A-Z]{4} [0-9A-Z]{4} [0-9A-Z]{4}$/, {}, SLOW)
    ).textContent as string;
    const deps = { crypto: hearth.port.crypto, mailbox: hearth.mailbox, now: hearth.port.now };
    const joining = (await answerInvite(
      deps,
      normalizePairCode(code) as string,
      'Ana’s phone',
    )) as Joining;
    fireEvent.click(await screen.findByRole('button', { name: h.sasMatch }, SLOW));
    const ana = await new Promise<HearthMembership>((resolve) => {
      const stop = hearth.mailbox.watch(joining.pairId, 'hearthPair', null, (x) => {
        void readWelcome(deps, joining, x).then((m) => {
          if (!m) return;
          stop();
          resolve(m);
        });
      });
    });
    const anaSees = async () => {
      const items = await new Promise<readonly MailItem[]>((resolve) => {
        const stop = hearth.mailbox.watch(ana.keys.circle, 'hearthDocs', null, (x) => {
          stop();
          resolve(x);
        });
      });
      return (await readView(deps, ana, items)).merged;
    };
    const day = { level: 'AMBER', worst: { mouth_sores: 3 } };
    await waitFor(
      async () => expect((await anaSees()).pulse?.['2026-11-15']?.v).toEqual(day),
      SLOW,
    );

    fireEvent.click(screen.getByLabelText(h.sharePulse));
    await waitFor(async () => {
      const merged = await anaSees();
      expect(merged.pulse?.['2026-11-15']?.v).toBeNull();
      expect(merged.circle?.sharePulse?.v).toBe(false);
      expect(merged.circle?.shareRecords).toBeUndefined();
    }, SLOW);
    await waitFor(async () => {
      const m = parseHearth(await patient.port.openVault('u7').get(HEARTH_KEY)).membership;
      expect(m?.settings).toMatchObject({ share: true, sharePulse: false });
    }, SLOW);

    fireEvent.click(screen.getByLabelText(h.sharePulse));
    await waitFor(async () => {
      const merged = await anaSees();
      expect(merged.pulse?.['2026-11-15']?.v).toEqual(day);
      expect(merged.circle?.sharePulse?.v).toBe(true);
    }, SLOW);
  });

  it('a caregiver sees a plain line for what the patient isn’t sharing, and the alerts still', async () => {
    const { hearth } = await renderPatient('/circle', { account: true, uid: 'u8' });
    const deps = { crypto: hearth.port.crypto, mailbox: hearth.mailbox, now: () => new Date() };
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Rosa’s phone'));
    const invite = await startInvite(deps, owner, 'caregiver');
    fireEvent.change(await screen.findByLabelText(h.joinCode), { target: { value: invite.code } });
    fireEvent.change(screen.getAllByLabelText(h.createDevice)[1] as HTMLElement, {
      target: { value: 'Ana’s phone' },
    });
    fireEvent.click(screen.getByRole('button', { name: h.join }));
    fireEvent.click(await screen.findByRole('button', { name: h.sasMatch }, SLOW));
    const items = await new Promise<readonly MailItem[]>((resolve) => {
      const stop = hearth.mailbox.watch(invite.pairId, 'hearthPair', null, (x) => {
        if (!x.some((i) => i.id === 'answer')) return;
        stop();
        resolve(x);
      });
    });
    const joiner = await readAnswer(deps, owner, invite, items);
    owner = await admit(deps, owner, invite, joiner as NonNullable<typeof joiner>);
    owner = await publish(deps, owner, 'facts', { ecog: { value: 1 } });
    expect(await screen.findByText('Shared facts: 1.', {}, SLOW)).toBeInTheDocument();
    // Rosa turns off facts and results: her device says so and withdraws them.
    owner = await publish(deps, owner, 'circle', { shareRecords: false });
    owner = await publish(deps, owner, 'facts', { ecog: null });
    expect(
      await screen.findByText('Rosa isn’t sharing facts and results right now.', {}, SLOW),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Shared facts:/)).not.toBeInTheDocument();
    expect(screen.queryByText(h.sharedEmpty)).not.toBeInTheDocument();
    expect(screen.queryByText('Rosa isn’t sharing Daily Pulse right now.')).not.toBeInTheDocument();
    // An alert still reaches the circle.
    await publish(deps, owner, 'alerts', {
      redflag00002: {
        kind: 'RED_FLAG',
        key: 'hearth.alertMsg.redFlag',
        params: {},
        at: new Date().toISOString(),
      },
    });
    expect(
      await screen.findByText(
        'Rosa may need a call. Check in, and call the care team if anything is worse.',
        {},
        SLOW,
      ),
    ).toBeInTheDocument();
    // The switches are the patient's: a caregiver has none.
    expect(screen.queryByRole('heading', { name: h.shareTitle })).not.toBeInTheDocument();
  });

  it('refuses a code that is not one', async () => {
    await renderPatient('/circle', { account: true, uid: 'u2' });
    fireEvent.change(await screen.findByLabelText(h.joinCode), { target: { value: 'nope' } });
    fireEvent.change(screen.getAllByLabelText(h.createDevice)[1] as HTMLElement, {
      target: { value: 'Laptop' },
    });
    fireEvent.click(screen.getByRole('button', { name: h.join }));
    expect(await screen.findByText(h.joinNotFound, {}, SLOW)).toBeInTheDocument();
  });

  it('demo: pairs a simulated family laptop, and the badge says AI on Ana’s laptop', async () => {
    await renderPatient('/circle');
    fireEvent.click(await screen.findByRole('button', { name: h.demoSimulate }, SLOW));
    expect(await screen.findByText(h.demoNoModel, {}, SLOW)).toBeInTheDocument();
    const members = await screen.findByRole('heading', { name: h.membersTitle }, SLOW);
    const list = members.nextElementSibling as HTMLElement;
    await waitFor(() => expect(within(list).getByText('Ana’s laptop')).toBeInTheDocument(), SLOW);
    await waitFor(
      () =>
        expect(
          screen.getAllByText('AI on Ana’s laptop: end-to-end encrypted, never the cloud').length,
        ).toBeGreaterThan(0),
      SLOW,
    );
    // Rung 2 is in use on the ladder.
    expect(screen.getByText(`${h.rung.FAMILY_DEVICE} (Ana’s laptop)`)).toBeInTheDocument();
  });

  it('demo: the simulated laptop is reached over a direct link, and the screen says so', async () => {
    await renderPatient('/circle', { hearthDirect: true });
    fireEvent.click(await screen.findByRole('button', { name: h.demoSimulate }, SLOW));
    const members = await screen.findByRole('heading', { name: h.membersTitle }, SLOW);
    const list = members.nextElementSibling as HTMLElement;
    await waitFor(
      () => expect(within(list).getByText(en.hearthDirect.route.DIRECT)).toBeInTheDocument(),
      SLOW,
    );
    expect(screen.getByText(en.hearthDirect.routeHint)).toBeInTheDocument();
  });

  it('demo: a test alert shows with its quiet text and a Call the clinic button once a number is set', async () => {
    await renderPatient('/circle');
    fireEvent.click(await screen.findByRole('button', { name: h.demoSimulate }, SLOW));
    fireEvent.change(await screen.findByLabelText(h.clinicPhone, {}, SLOW), {
      target: { value: '+1 555 0100' },
    });
    fireEvent.click(screen.getByRole('button', { name: h.save }));
    fireEvent.click(screen.getByRole('button', { name: h.sendTest }));
    expect(
      await screen.findByText('This is a test alert from Rosa’s circle.', {}, SLOW),
    ).toBeInTheDocument();
    const call = await screen.findByRole('link', { name: h.callClinic }, SLOW);
    expect(call).toHaveAttribute('href', 'tel:+15550100');
  });
});
