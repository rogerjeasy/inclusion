import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { fakeAuth } from '../test/fakeAuth';
import { fakePatient } from '../test/fakePatient';
import { fakePreferences } from '../test/fakePreferences';
import { fakeShowcase } from '../test/fakeShowcase';
import { fakeTrials } from '../test/fakeTrials';
import { fakeUpdates } from '../test/fakeUpdates';
import { fakeConfig } from '../test/fakeConfig';
import { AppRoutes } from './App';

function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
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

describe('public site', () => {
  it('links the header to real pages, not home-page anchors', async () => {
    renderAt('/');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    const hrefs = within(nav)
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/how-it-works', '/features', '/explore', '/who-its-for', '/pressure']);
    expect(hrefs.some((h) => h?.includes('#'))).toBe(false);
  });

  it('opens each page with its own heading and marks it current in the header', async () => {
    renderAt('/');
    fireEvent.click(
      within(await screen.findByRole('navigation', { name: 'Main' })).getByRole('link', {
        name: 'Who it’s for',
      }),
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'One app for everyone in the room' }),
    ).toBeInTheDocument();
    expect(where()).toBe('/who-its-for');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Who it’s for' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('keeps privacy and help one click away in the footer', async () => {
    renderAt('/');
    const trust = await screen.findByRole('navigation', { name: 'Trust and help' });
    const hrefs = within(trust)
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/security', '/faq', '/who-its-for', '/privacy-policy', '/terms']);
  });

  it('tells the three steps in order, starting with the first', async () => {
    renderAt('/');
    const steps = await screen.findByRole('list', { name: 'Steps' });
    const items = within(steps).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveAttribute('aria-current', 'step');
  });

  it('flips the comparison between today and with Inclusion', async () => {
    renderAt('/');
    const compare = await screen.findByRole('group', { name: 'Compare' });
    fireEvent.click(within(compare).getByRole('button', { name: 'Without Inclusion' }));
    expect(within(compare).getByRole('button', { name: 'Without Inclusion' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(within(compare).getByRole('button', { name: 'With Inclusion' }));
    expect(within(compare).getByRole('button', { name: 'With Inclusion' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows what Inclusion does for the person chosen', async () => {
    renderAt('/');
    const people = await screen.findByRole('group', { name: 'Who are you?' });
    fireEvent.click(within(people).getByRole('button', { name: 'Oncologists' }));
    expect(screen.getByText('A short brief with only the open questions')).toBeInTheDocument();
  });

  it('filters the questions as the person types', async () => {
    renderAt('/faq');
    const search = await screen.findByRole('searchbox', { name: 'Search questions' });
    fireEvent.change(search, { target: { value: 'internet' } });
    expect(screen.getByText('Does it work without internet?')).toBeInTheDocument();
    expect(screen.queryByText('Do I need an account?')).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'zebra' } });
    expect(screen.getByText(/No question matches “zebra”/)).toBeInTheDocument();
  });

  it('shows real trials checked for the synthetic patient, with a tab only for each cancer present', async () => {
    renderAt('/explore');
    expect(
      await screen.findByText(
        /^Checked for Rosa, a synthetic patient, against 485 recruiting trials on /,
      ),
    ).toBeInTheDocument();
    const tabs = screen.getByRole('tablist', { name: 'Filter by cancer type' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['All', 'Breast', 'Lung']);
    expect(screen.getByRole('heading', { name: 'Test trial for triple-negative breast cancer' }));
    expect(
      screen.getByRole('link', { name: 'NCT00000001 on ClinicalTrials.gov (opens in a new tab)' }),
    ).toHaveAttribute('href', 'https://clinicaltrials.gov/study/NCT00000001');
    expect(screen.getByText('2 open questions')).toBeInTheDocument();
    expect(screen.queryByText(/SAMPLE-/)).not.toBeInTheDocument();
  });

  it('puts the synthetic patient’s real counts in the hero’s workspace window', async () => {
    renderAt('/');
    expect(await screen.findByText('Rosa’s workspace')).toBeInTheDocument();
    expect(screen.getByText('485')).toBeInTheDocument();
  });

  it('ends every public page at the doorway', async () => {
    renderAt('/features');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Step through the door' }),
    ).toBeInTheDocument();
  });

  it.each([
    ['/how-it-works', 'The cloud reads the trials. Your device reads you.'],
    ['/features', 'Built around the person, not the paperwork'],
    ['/explore', 'See what a result looks like'],
    ['/security', 'Your health data never reaches our servers'],
    ['/faq', 'Questions, answered plainly'],
  ])('%s has a breadcrumb back home', async (path, title) => {
    renderAt(path);
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  });

  it('offers the way back to the workspace to someone already signed in', async () => {
    renderAt('/features', fakeAuth({ status: 'demo', uid: 'demo-1' }));
    const [header] = await screen.findAllByRole('banner');
    if (!header) throw new Error('no header');
    expect(within(header).getByRole('link', { name: 'Open your workspace' })).toHaveAttribute(
      'href',
      '/dashboard',
    );
    expect(within(header).queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });
});

describe('sign-in screens', () => {
  it('switches between signing in and creating an account', async () => {
    renderAt('/sign-in');
    const tabs = await screen.findByRole('navigation', { name: 'Sign in or create an account' });
    expect(within(tabs).getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    fireEvent.click(within(tabs).getByRole('link', { name: 'Create an account' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Create an account' }),
    ).toBeInTheDocument();
  });

  it('shows and hides the password', async () => {
    renderAt('/sign-in');
    const password = await screen.findByLabelText('Password');
    expect(password).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password).toHaveAttribute('type', 'password');
  });

  it('rates a new password as it is typed', async () => {
    renderAt('/create-account');
    fireEvent.change(await screen.findByLabelText('Password'), {
      target: { value: 'Abcdefghijk1!' },
    });
    expect(screen.getByText('Password strength: Strong')).toBeInTheDocument();
  });

  it('shows where the phone sign-in is up to', async () => {
    renderAt('/sign-in/phone');
    const steps = await screen.findByRole('list', { name: 'Progress' });
    expect(within(steps).getByText('Your number').closest('li')).toHaveAttribute(
      'aria-current',
      'step',
    );
  });

  it('offers a way back to the website', async () => {
    renderAt('/sign-in');
    expect(await screen.findByRole('link', { name: 'Back to website' })).toHaveAttribute(
      'href',
      '/',
    );
  });
});

describe('workspace frame', () => {
  const demo = () => fakeAuth({ status: 'demo', uid: 'demo-1' });

  it('shows grouped sections in the sidebar and names the current page', async () => {
    renderAt('/facts', demo());
    const nav = await screen.findByRole('navigation', { name: 'Your workspace' });
    expect(within(nav).getByRole('link', { name: 'Your facts' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Results' })).not.toHaveAttribute('aria-current');
    expect(within(nav).getByText('Records')).toBeInTheDocument();
  });

  it('shows the four section tabs, marking the one the page belongs to', async () => {
    renderAt('/facts', demo());
    const tabs = await screen.findByRole('navigation', { name: 'Main sections' });
    const links = within(tabs).getAllByRole('link');
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['Today', '/dashboard'],
      ['Doors', '/results'],
      ['Records', '/records'],
      ['Circle', '/circle'],
    ]);
    // A page inside the section marks its tab; only the landing page itself is "page".
    expect(within(tabs).getByRole('link', { name: 'Records' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(within(tabs).getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current');
    fireEvent.click(within(tabs).getByRole('link', { name: 'Today' }));
    expect(
      await within(tabs).findByRole('link', { name: 'Today', current: 'page' }),
    ).toBeInTheDocument();
  });

  it('collapses the sidebar to a rail and back', async () => {
    renderAt('/dashboard', demo());
    const toggle = await screen.findByRole('button', { name: 'Collapse sidebar' });
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // Labels stay available to assistive tech in the rail.
    expect(screen.getByRole('link', { name: 'Your facts' })).toBeInTheDocument();
  });

  it('searches every trial from the topbar', async () => {
    renderAt('/dashboard', demo());
    const search = await screen.findByRole('searchbox', { name: 'Search trials' });
    fireEvent.change(search, { target: { value: 'HER2 Zurich' } });
    fireEvent.submit(search.closest('form') as HTMLFormElement);
    expect(where()).toBe('/browse?q=HER2%20Zurich');
  });
});
