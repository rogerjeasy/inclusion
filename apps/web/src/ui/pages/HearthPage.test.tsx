// Hearth, the family circle (PRV-14), through the UI with fakes: the real circle protocol and Web
// Crypto over an in-memory mailbox.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HEARTH_KEY, parseHearth } from '../../application';
import { en } from '../../application/i18n/catalogs/en';
import { renderPatient } from '../../test/renderPatient';

// Key generation and sealing in jsdom are slow: allow a few seconds for each step.
const SLOW = { timeout: 8000 };

const h = en.hearth;

describe('Hearth page', { timeout: 30_000 }, () => {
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
    fireEvent.click(await screen.findByRole('button', { name: h.demoSimulate }));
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

  it('demo: a test alert shows with its quiet text and a Call the clinic button once a number is set', async () => {
    await renderPatient('/circle');
    fireEvent.click(await screen.findByRole('button', { name: h.demoSimulate }));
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
