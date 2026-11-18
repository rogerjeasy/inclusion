import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthError } from '../application';
import { fakeAuth } from '../test/fakeAuth';
import { fakePreferences } from '../test/fakePreferences';
import { fakeShowcase } from '../test/fakeShowcase';
import { fakeTrials } from '../test/fakeTrials';
import { fakeUpdates } from '../test/fakeUpdates';
import { fakeConfig } from '../test/fakeConfig';
import { fakePatient } from '../test/fakePatient';
import { AppRoutes } from './App';

function renderAt(
  path: string,
  auth = fakeAuth(),
  updates = fakeUpdates(),
  preferences = fakePreferences(),
) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes
        services={{
          auth: auth.port,
          updates: updates.port,
          config: fakeConfig().port,
          preferences: preferences.port,
          showcase: fakeShowcase().port,
          trials: fakeTrials().port,
          patient: fakePatient().port,
        }}
      />
    </MemoryRouter>,
  );
  return auth;
}

describe('access control', () => {
  it('sends signed-out visitors from the dashboard to the landing page', async () => {
    renderAt('/dashboard');
    expect(
      await screen.findByRole('heading', { name: /find the trial that fits/i }),
    ).toBeInTheDocument();
  });

  it('sends someone with an account from the sign-in page to the dashboard', async () => {
    renderAt(
      '/sign-in',
      fakeAuth({
        status: 'account',
        uid: 'u1',
        email: 'rosa@example.com',
        displayName: null,
        emailVerified: true,
        providers: ['password'],
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
  });

  it('lets a demo user open "Create an account" from the demo banner', async () => {
    renderAt('/dashboard', fakeAuth({ status: 'demo', uid: 'demo-1' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Create an account' }));
    expect(await screen.findByRole('heading', { name: 'Create an account' })).toBeInTheDocument();
  });
});

describe('demo', () => {
  it('opens the dashboard straight away, without an account', async () => {
    const auth = renderAt('/');
    fireEvent.click(screen.getByRole('button', { name: 'Try the demo' }));
    // "End demo" exists only on the dashboard (the landing page also mentions a synthetic patient).
    // The workspace mounts a lot at once; allow it more than the default second under load.
    expect(
      await screen.findByRole('button', { name: 'End demo' }, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/You’re seeing a synthetic patient/)).toBeInTheDocument();
    expect(auth.port.startDemo).toHaveBeenCalledTimes(1);
    expect(auth.current()).toEqual({ status: 'demo', uid: 'demo-1' });
  });

  it('starts a new, separate instance on every restart', async () => {
    const auth = renderAt('/');
    fireEvent.click(screen.getByRole('button', { name: 'Try the demo' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Restart demo' }, { timeout: 4000 }));
    expect(auth.current()).toEqual({ status: 'demo', uid: 'demo-2' });
  });

  it('ends the demo and returns to the landing page', async () => {
    const auth = renderAt('/dashboard', fakeAuth({ status: 'demo', uid: 'demo-1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'End demo' }));
    // The demo's vault is erased first, then the anonymous user is signed out.
    await waitFor(() => expect(auth.port.signOut).toHaveBeenCalled());
    expect(await screen.findByRole('button', { name: 'Try the demo' })).toBeInTheDocument();
  });
});

describe('sign-in form', () => {
  it('checks the fields before calling Firebase', async () => {
    const auth = renderAt('/sign-in');
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(screen.getByText(/valid email/i)).toBeInTheDocument();
    expect(auth.port.signInWithEmail).not.toHaveBeenCalled();
  });

  it('shows a readable message when sign-in fails', async () => {
    const auth = fakeAuth();
    auth.port.signInWithEmail.mockRejectedValueOnce(new AuthError('invalid-credentials'));
    renderAt('/sign-in', auth);
    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'rosa@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/don’t match/);
  });

  it('creates an account and opens the dashboard', async () => {
    const auth = renderAt('/create-account');
    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'ana@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'long-enough-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(auth.port.createAccountWithEmail).toHaveBeenCalledWith(
      'ana@example.com',
      'long-enough-1',
    );
  });

  it('offers Apple next to Google', async () => {
    renderAt('/sign-in');
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue with Apple' })).toBeInTheDocument();
  });
});

describe('phone sign-in', () => {
  it('sends a code to the normalized number, then signs in with it', async () => {
    const auth = renderAt('/sign-in/phone');
    fireEvent.change(await screen.findByLabelText('Phone number'), {
      target: { value: '+1 (555) 123-4567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByLabelText('Code')).toBeInTheDocument();
    expect(auth.port.sendPhoneCode).toHaveBeenCalledWith('+15551234567', 'phone-recaptcha');
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
  });

  it('asks for the country code before sending anything', async () => {
    const auth = renderAt('/sign-in/phone');
    fireEvent.change(await screen.findByLabelText('Phone number'), {
      target: { value: '555 1234' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText(/country code/)).toBeInTheDocument();
    expect(auth.port.sendPhoneCode).not.toHaveBeenCalled();
  });

  it('explains a wrong code', async () => {
    renderAt('/sign-in/phone');
    fireEvent.change(await screen.findByLabelText('Phone number'), {
      target: { value: '+41791234567' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    fireEvent.change(await screen.findByLabelText('Code'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/code isn’t right/);
  });
});

describe('email link sign-in', () => {
  it('sends a link that returns to the finish page', async () => {
    const auth = renderAt('/sign-in');
    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'rosa@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Email me a sign-in link' }));
    expect(await screen.findByText(/We sent a sign-in link/)).toBeInTheDocument();
    expect(auth.port.sendEmailLink).toHaveBeenCalledWith(
      'rosa@example.com',
      `${window.location.origin}/finish-sign-in`,
    );
  });

  it('finishes on its own on the device that asked for the link', async () => {
    const auth = fakeAuth();
    auth.remember('rosa@example.com');
    window.history.replaceState(null, '', '/finish-sign-in?oobCode=abc');
    renderAt('/finish-sign-in', auth);
    expect(await screen.findByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
    expect(auth.port.completeEmailLink).toHaveBeenCalledTimes(1);
  });

  it('asks for the email on another device', async () => {
    const auth = fakeAuth();
    window.history.replaceState(null, '', '/finish-sign-in?oobCode=abc');
    renderAt('/finish-sign-in', auth);
    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'rosa@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
  });

  // Security: completing a link ends the current session, so a link someone else sent must not
  // be able to sign a person out (or into another account) without their say-so.
  it('never replaces a signed-in session without asking', async () => {
    const auth = fakeAuth({
      status: 'account',
      uid: 'u1',
      email: 'rosa@example.com',
      displayName: null,
      emailVerified: true,
      providers: ['password'],
    });
    auth.remember('rosa@example.com');
    window.history.replaceState(null, '', '/finish-sign-in?oobCode=abc');
    renderAt('/finish-sign-in', auth);
    expect(await screen.findByText(/already signed in/)).toBeInTheDocument();
    expect(auth.port.completeEmailLink).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(auth.port.completeEmailLink).toHaveBeenCalledTimes(1));
  });

  it('lets a demo user keep the demo', async () => {
    const auth = fakeAuth({ status: 'demo', uid: 'demo-1' });
    auth.remember('rosa@example.com');
    window.history.replaceState(null, '', '/finish-sign-in?oobCode=abc');
    renderAt('/finish-sign-in', auth);
    expect(await screen.findByText(/ends the demo/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    expect(await screen.findByRole('button', { name: 'End demo' })).toBeInTheDocument();
    expect(auth.port.completeEmailLink).not.toHaveBeenCalled();
    expect(auth.current()).toEqual({ status: 'demo', uid: 'demo-1' });
  });

  it('warns on another device to use only links the person asked for', async () => {
    window.history.replaceState(null, '', '/finish-sign-in?oobCode=abc');
    renderAt('/finish-sign-in');
    expect(await screen.findByText(/Only continue if you asked for this link/)).toBeInTheDocument();
  });

  it('rejects a link that isn’t a sign-in link', async () => {
    window.history.replaceState(null, '', '/finish-sign-in');
    renderAt('/finish-sign-in');
    expect(await screen.findByText(/isn’t a valid sign-in link/)).toBeInTheDocument();
  });
});

describe('new version', () => {
  it('stays hidden until a new version is ready', async () => {
    renderAt('/');
    await screen.findByRole('button', { name: 'Try the demo' });
    expect(screen.queryByText(/new version/)).not.toBeInTheDocument();
  });

  it('offers the update and applies it only when the person chooses', async () => {
    const updates = fakeUpdates();
    renderAt('/', fakeAuth(), updates);
    await screen.findByRole('button', { name: 'Try the demo' });
    act(() => updates.announce());
    expect(screen.getByText(/new version of Inclusion is ready/)).toBeInTheDocument();
    expect(updates.port.applyUpdate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Update now' }));
    await waitFor(() => expect(updates.port.applyUpdate).toHaveBeenCalledTimes(1));
  });

  it('can be put off until later', async () => {
    const updates = fakeUpdates();
    renderAt('/', fakeAuth(), updates);
    await screen.findByRole('button', { name: 'Try the demo' });
    act(() => updates.announce());
    fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    expect(screen.queryByText(/new version/)).not.toBeInTheDocument();
    expect(updates.port.applyUpdate).not.toHaveBeenCalled();
  });
});

describe('language and theme', () => {
  // Radix menus open from the keyboard in jsdom (it has no pointer events).
  const openMenu = async (name: string | RegExp) =>
    fireEvent.keyDown(await screen.findByRole('button', { name }), { key: 'ArrowDown' });

  it('changes the language from the header menu', async () => {
    const preferences = fakePreferences();
    renderAt('/', fakeAuth(), fakeUpdates(), preferences);
    await openMenu('Language: English');
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Italiano' }));
    expect(preferences.stored()).toEqual({ language: 'it', theme: 'system' });
  });

  it('changes the appearance from the header menu', async () => {
    const preferences = fakePreferences();
    renderAt('/', fakeAuth(), fakeUpdates(), preferences);
    await openMenu('Appearance: Match device');
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'Dark' }));
    expect(preferences.stored()).toEqual({ language: null, theme: 'dark' });
  });

  it('follows the device language and theme by default', async () => {
    const preferences = fakePreferences(undefined, ['de-CH', 'en']);
    const auth = fakeAuth();
    renderAt('/', auth, fakeUpdates(), preferences);
    await screen.findByRole('button', { name: 'Demo ausprobieren' });
    expect(preferences.port.apply).toHaveBeenLastCalledWith('de', 'system');
    expect(auth.port.setLanguage).toHaveBeenLastCalledWith('de');
    expect(screen.getByLabelText('Sprache')).toHaveValue('device');
    expect(screen.getByRole('option', { name: 'Gerätesprache (Deutsch)' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Wie das Gerät' })).toBeChecked();
  });

  it('offers all five languages, each named in itself', async () => {
    renderAt('/');
    await screen.findByLabelText('Language');
    for (const name of ['English', 'Français', 'Español', 'Deutsch', 'Italiano'])
      expect(screen.getByRole('option', { name })).toBeInTheDocument();
  });

  it('applies and remembers a chosen language, and can return to the device language', async () => {
    const preferences = fakePreferences();
    const auth = fakeAuth();
    renderAt('/', auth, fakeUpdates(), preferences);
    fireEvent.change(await screen.findByLabelText('Language'), { target: { value: 'it' } });
    expect(preferences.stored()).toEqual({ language: 'it', theme: 'system' });
    expect(preferences.port.apply).toHaveBeenLastCalledWith('it', 'system');
    expect(auth.port.setLanguage).toHaveBeenLastCalledWith('it');
    expect(screen.getByRole('button', { name: 'Prova la demo' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Lingua'), { target: { value: 'device' } });
    expect(preferences.stored().language).toBeNull();
    expect(preferences.port.apply).toHaveBeenLastCalledWith('en', 'system');
  });

  it('applies and remembers a light or dark choice', async () => {
    const preferences = fakePreferences();
    renderAt('/', fakeAuth(), fakeUpdates(), preferences);
    fireEvent.click(await screen.findByRole('radio', { name: 'Dark' }));
    expect(preferences.stored()).toEqual({ language: null, theme: 'dark' });
    expect(preferences.port.apply).toHaveBeenLastCalledWith('en', 'dark');
  });

  it('starts from a saved choice', async () => {
    const preferences = fakePreferences({ language: 'fr', theme: 'light' });
    renderAt('/', fakeAuth(), fakeUpdates(), preferences);
    expect(await screen.findByLabelText('Langue')).toHaveValue('fr');
    expect(screen.getByRole('radio', { name: 'Clair' })).toBeChecked();
    expect(preferences.port.apply).toHaveBeenLastCalledWith('fr', 'light');
  });
});
