// The privacy policy and the terms of use: public pages anyone can read before signing in or starting
// the demo, linked from the footer and from every sign-in and demo door.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { fakeAuth } from '../test/fakeAuth';
import { fakeConfig } from '../test/fakeConfig';
import { fakePatient } from '../test/fakePatient';
import { fakePreferences } from '../test/fakePreferences';
import { fakeShowcase } from '../test/fakeShowcase';
import { fakeTrials } from '../test/fakeTrials';
import { fakeUpdates } from '../test/fakeUpdates';
import { AppRoutes } from './App';

function Where() {
  const { pathname } = useLocation();
  return <output data-testid="where">{pathname}</output>;
}

function renderAt(path: string, auth = fakeAuth()) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes
        services={{
          auth: auth.port,
          updates: fakeUpdates().port,
          config: fakeConfig().port,
          preferences: fakePreferences().port,
          showcase: fakeShowcase().port,
          trials: fakeTrials().port,
          patient: fakePatient().port,
        }}
      />
      <Where />
    </MemoryRouter>,
  );
}

const where = () => screen.getByTestId('where').textContent;
const AGREE =
  'By signing in or trying the demo, you agree to the terms of use and the privacy policy.';

/** The notice beside a sign-in or demo door links to both pages. */
async function expectNoticeLinks() {
  const notice = (await screen.findByText(AGREE)).parentElement as HTMLElement;
  expect(within(notice).getByRole('link', { name: 'Privacy policy' })).toHaveAttribute(
    'href',
    '/privacy-policy',
  );
  expect(within(notice).getByRole('link', { name: 'Terms of use' })).toHaveAttribute(
    'href',
    '/terms',
  );
}

describe('legal pages', () => {
  it.each([
    ['/privacy-policy', 'Your health data stays on your device'],
    ['/terms', 'The rules for using Inclusion'],
  ])('%s opens without a session', async (path, title) => {
    renderAt(path);
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(where()).toBe(path);
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  });

  it('stays open to someone in a demo', async () => {
    renderAt('/terms', fakeAuth({ status: 'demo', uid: 'demo-1' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'The rules for using Inclusion' }),
    ).toBeInTheDocument();
    expect(where()).toBe('/terms');
  });

  it('marks the operator details as a draft until the owner fills them in', async () => {
    renderAt('/privacy-policy');
    expect(await screen.findByText('Draft: some details are missing')).toBeInTheDocument();
    const contact = screen.getByRole('region', { name: 'Contact' });
    const details = within(contact).getByLabelText('Who runs Inclusion');
    expect(within(details).getAllByText('Not filled in yet')).toHaveLength(4);
  });

  it('lists every section in the contents, each linked to its anchor', async () => {
    renderAt('/privacy-policy');
    const toc = await screen.findByRole('navigation', { name: 'On this page' });
    const name = 'Cloud AI backup: only if you turn it on';
    const id = within(toc).getByRole('link', { name }).getAttribute('href')?.slice(1) ?? '';
    expect(document.getElementById(id)).toHaveAccessibleName(name);
    expect(within(toc).getAllByRole('link')).toHaveLength(18);
  });

  it('says it is not medical advice and only the study team can confirm a match', async () => {
    renderAt('/terms');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Not medical advice' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Not a medical device' })).toBeVisible();
    expect(screen.getByText(/only the study team can confirm/)).toBeInTheDocument();
    expect(screen.getByText(/You must be 18 or older/)).toBeInTheDocument();
    expect(screen.getByText(/Apache License 2\.0/)).toBeInTheDocument();
  });

  it('is reachable from the footer', async () => {
    renderAt('/');
    const legal = await screen.findByRole('navigation', { name: 'Legal' });
    fireEvent.click(within(legal).getByRole('link', { name: 'Privacy policy' }));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Your health data stays on your device',
      }),
    ).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Legal' })).getByRole('link', {
        name: 'Terms of use',
      }),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'The rules for using Inclusion' }),
    ).toBeInTheDocument();
  });

  it('is linked beside the demo door on the home page', async () => {
    renderAt('/');
    await expectNoticeLinks();
  });

  it.each(['/sign-in', '/create-account', '/sign-in/phone'])(
    'is linked from the sign-in screen %s',
    async (path) => {
      renderAt(path);
      await expectNoticeLinks();
    },
  );
});
