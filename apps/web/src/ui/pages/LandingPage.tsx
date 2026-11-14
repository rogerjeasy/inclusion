import { useT, type MessageKey } from '../../application';
import { AppShell, ButtonLink, DemoButton } from '../components';
import { PATHS } from '../routing/paths';

const POINTS: readonly { title: MessageKey; body: MessageKey }[] = [
  { title: 'landing.deviceTitle', body: 'landing.deviceBody' },
  { title: 'landing.noAccountTitle', body: 'landing.noAccountBody' },
  { title: 'landing.demoTitle', body: 'landing.demoBody' },
];

export function LandingPage() {
  const t = useT();
  return (
    <AppShell
      actions={
        <ButtonLink to={PATHS.signIn} variant="ghost">
          {t('auth.signInLink')}
        </ButtonLink>
      }
    >
      <div className="stack stack--lg">
        <section className="stack">
          <span className="eyebrow">{t('landing.eyebrow')}</span>
          <h1 className="title-xl">{t('landing.title')}</h1>
          <p className="lede">{t('landing.lede')}</p>
          <div className="cluster">
            <DemoButton />
            <ButtonLink to={PATHS.createAccount} variant="secondary">
              {t('auth.createLink')}
            </ButtonLink>
          </div>
        </section>
        <section className="grid" aria-label={t('landing.pointsLabel')}>
          {POINTS.map((p) => (
            <article key={p.title} className="card stack stack--sm">
              <h2 className="title-lg">{t(p.title)}</h2>
              <p className="muted">{t(p.body)}</p>
            </article>
          ))}
        </section>
      </div>
    </AppShell>
  );
}
