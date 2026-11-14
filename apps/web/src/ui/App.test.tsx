import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthError } from '../application';
import { fakeAuth } from '../test/fakeAuth';
import { AppRoutes } from './App';

function renderAt(path: string, auth = fakeAuth()) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes auth={auth.port} />
    </MemoryRouter>,
  );
  return auth;
}

describe('access control', () => {
  it('sends signed-out visitors from the dashboard to the landing page', async () => {
    renderAt('/dashboard');
    expect(
      await screen.findByRole('heading', { name: /cloud reads the trials/i }),
    ).toBeInTheDocument();
  });

  it('sends a signed-in user from the landing page to the dashboard', async () => {
    renderAt('/', fakeAuth({ status: 'demo', uid: 'demo-1' }));
    expect(await screen.findByText(/synthetic patient/i)).toBeInTheDocument();
  });
});

describe('demo', () => {
  it('opens the dashboard straight away, without an account', async () => {
    const auth = renderAt('/');
    fireEvent.click(screen.getByRole('button', { name: 'Try the demo' }));
    expect(await screen.findByText(/synthetic patient/i)).toBeInTheDocument();
    expect(auth.port.startDemo).toHaveBeenCalledTimes(1);
    expect(auth.current()).toEqual({ status: 'demo', uid: 'demo-1' });
  });

  it('starts a new, separate instance on every restart', async () => {
    const auth = renderAt('/');
    fireEvent.click(screen.getByRole('button', { name: 'Try the demo' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Restart demo' }));
    expect(auth.current()).toEqual({ status: 'demo', uid: 'demo-2' });
  });

  it('ends the demo and returns to the landing page', async () => {
    const auth = renderAt('/dashboard', fakeAuth({ status: 'demo', uid: 'demo-1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'End demo' }));
    expect(auth.port.signOut).toHaveBeenCalled();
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
