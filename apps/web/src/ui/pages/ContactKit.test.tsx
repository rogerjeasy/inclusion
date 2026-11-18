// Contact Kit with selective disclosure (CARE-05) on the trial page: the person ticks exactly which
// confirmed facts go into the message, and registry contact data (untrusted) can never add hidden
// recipients or turn the phone link into something else.
import { fireEvent, screen, within } from '@testing-library/react';
import type { CriteriaProgram } from '../../application';
import { fact, store } from '../../test/fakeFacts';
import { fakeProgram } from '../../test/fakePrograms';
import { renderPatient } from '../../test/renderPatient';

const SITE = fakeProgram('x').sites[0] as CriteriaProgram['sites'][number];

const trial = (contact: { email?: string; phone?: string }) =>
  fakeProgram('NCT90000010', {
    title: 'Study of a new pill for HER2-low breast cancer',
    sites: [{ ...SITE, contact }],
  });

const FACTS = store(
  fact('primary_cancer', 'BREAST'),
  fact('stage', 'IV'),
  fact('her2_status', 'LOW'),
  fact('ecog', 1, { observedAt: '2026-11-01' }),
  // Not confirmed: never offered, never shared.
  fact('er_status', 'POSITIVE', { status: 'EXTRACTED' }),
);

async function openKit(contact: { email?: string; phone?: string } = {}) {
  await renderPatient('/trials/NCT90000010', {
    programs: [trial(contact)],
    state: { facts: FACTS },
  });
  const kit = await screen.findByRole('region', { name: 'Contact this study' });
  return within(kit);
}

const preview = (kit: ReturnType<typeof within>) =>
  kit.getByText(/^Hello, I am interested in the study NCT90000010/).textContent ?? '';

/** The recipient, subject and body of the "Write an email" link. */
function mail(kit: ReturnType<typeof within>) {
  const href = kit.getByRole('link', { name: 'Write an email' }).getAttribute('href') ?? '';
  expect(href.startsWith('mailto:')).toBe(true);
  const rest = href.slice('mailto:'.length);
  const q = rest.indexOf('?');
  const params = new URLSearchParams(rest.slice(q + 1));
  return {
    href,
    to: decodeURIComponent(rest.slice(0, q)),
    subject: params.get('subject'),
    body: params.get('body') ?? '',
    keys: [...params.keys()],
  };
}

describe('Contact Kit', () => {
  it('offers only confirmed facts, with the key ones ticked to start', async () => {
    const kit = await openKit();
    expect(kit.getAllByRole('checkbox').map((b) => b.closest('label')?.textContent)).toEqual([
      'Cancer type',
      'Stage',
      'HER2',
      'Daily activity level (ECOG)',
    ]);
    expect(kit.getByRole('checkbox', { name: 'Cancer type' })).toBeChecked();
    expect(kit.getByRole('checkbox', { name: 'Stage' })).toBeChecked();
    expect(kit.getByRole('checkbox', { name: 'HER2' })).toBeChecked();
    expect(kit.getByRole('checkbox', { name: 'Daily activity level (ECOG)' })).not.toBeChecked();
    expect(kit.queryByRole('checkbox', { name: 'Estrogen receptor (ER)' })).toBeNull();
  });

  it('puts only the ticked facts in the preview and in the email', async () => {
    const kit = await openKit({ email: 'trials@synthetic-cancer.org' });
    const text = preview(kit);
    expect(text).toContain('Some facts about me:');
    expect(text).toContain('- Cancer type: Breast cancer');
    expect(text).toContain('- Stage: Stage IV');
    expect(text).toContain('- HER2: Low');
    expect(text).not.toContain('ECOG');
    expect(text).not.toContain('Estrogen');

    const m = mail(kit);
    expect(m.to).toBe('trials@synthetic-cancer.org');
    expect(m.subject).toBe('Question about study NCT90000010');
    // The email says exactly what the preview shows.
    expect(m.body).toBe(text);
    expect(m.keys).toEqual(['subject', 'body']);
  });

  it('removes a fact when it is unticked, and adds one when it is ticked', async () => {
    const kit = await openKit();
    fireEvent.click(kit.getByRole('checkbox', { name: 'HER2' }));
    expect(preview(kit)).not.toContain('- HER2:');
    expect(mail(kit).body).not.toContain('- HER2:');

    fireEvent.click(kit.getByRole('checkbox', { name: 'Daily activity level (ECOG)' }));
    expect(preview(kit)).toContain('- Daily activity level (ECOG): 1 ECOG');
    expect(mail(kit).body).toContain('- Daily activity level (ECOG): 1 ECOG');
  });

  it('sends no facts at all when nothing is ticked', async () => {
    const kit = await openKit();
    for (const name of ['Cancer type', 'Stage', 'HER2'])
      fireEvent.click(kit.getByRole('checkbox', { name }));
    const text = preview(kit);
    expect(text).not.toContain('Some facts about me:');
    expect(text).not.toMatch(/^- /m);
    expect(text).toContain('Could you tell me whether I might be able to take part?');
    expect(mail(kit).body).toBe(text);
  });

  it.each([
    'a@b.com?bcc=x@y.com',
    'a@b.com,x@y.com',
    'a@b.com\r\nBcc: x@y.com',
    'a%40b.com',
    'a@b.com&cc=x@y.com',
  ])('never uses an unsafe site email as the recipient: %j', async (email) => {
    const kit = await openKit({ email });
    const m = mail(kit);
    expect(m.href.startsWith('mailto:?subject=')).toBe(true);
    expect(m.to).toBe('');
    expect(m.keys).toEqual(['subject', 'body']);
    expect(m.href).not.toContain('x%40y.com');
    expect(m.href).not.toContain('x@y.com');
    expect(kit.queryByText(email.trim())).toBeNull();
  });

  it('shows a plain site email next to the button', async () => {
    const kit = await openKit({ email: '  trials@synthetic-cancer.org ' });
    expect(kit.getByText('trials@synthetic-cancer.org')).toBeInTheDocument();
    expect(mail(kit).to).toBe('trials@synthetic-cancer.org');
  });

  it('dials only digits and a plus sign from the registry phone number', async () => {
    const kit = await openKit({ phone: '(614) 555-0100' });
    expect(kit.getByRole('link', { name: 'Call (614) 555-0100' })).toHaveAttribute(
      'href',
      'tel:6145550100',
    );
  });

  it('cannot be tricked into another kind of link by the phone field', async () => {
    const kit = await openKit({ phone: '+1 614 555 0100"><a href="javascript:alert(1)' });
    const href = kit.getByRole('link', { name: /^Call / }).getAttribute('href') ?? '';
    expect(href).toMatch(/^tel:[\d+]+$/);
    expect(href.startsWith('tel:+16145550100')).toBe(true);
  });

  it('shows no call button when the site has no phone', async () => {
    const kit = await openKit();
    expect(kit.queryByRole('link', { name: /^Call / })).toBeNull();
  });
});
