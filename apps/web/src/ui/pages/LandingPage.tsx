import { AppShell, ButtonLink, DemoButton } from '../components';
import { PATHS } from '../routing/paths';

const POINTS = [
  {
    title: 'Your records stay on this device',
    body: 'Inclusion checks your records against recruiting trials on your phone or computer. Nothing is uploaded.',
  },
  {
    title: 'No account needed',
    body: 'Try it right away. Create an account only if you want one.',
  },
  {
    title: 'A safe demo',
    body: 'The demo uses a synthetic patient. Each demo is private to you and starts fresh.',
  },
];

export function LandingPage() {
  return (
    <AppShell
      actions={
        <ButtonLink to={PATHS.signIn} variant="ghost">
          Sign in
        </ButtonLink>
      }
    >
      <div className="stack stack--lg">
        <section className="stack">
          <span className="eyebrow">Clinical-trial matching</span>
          <h1 className="title-xl">The cloud reads the trials. Your phone reads you.</h1>
          <p className="lede">
            Find recruiting cancer trials that may fit you, without handing your medical records to
            anyone.
          </p>
          <div className="cluster">
            <DemoButton />
            <ButtonLink to={PATHS.createAccount} variant="secondary">
              Create an account
            </ButtonLink>
          </div>
        </section>
        <section className="grid" aria-label="Why Inclusion">
          {POINTS.map((p) => (
            <article key={p.title} className="card stack stack--sm">
              <h2 className="title-lg">{p.title}</h2>
              <p className="muted">{p.body}</p>
            </article>
          ))}
        </section>
      </div>
    </AppShell>
  );
}
