import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useT, type MessageKey } from '../../../application';
import { Brand, Icon, LegalNotice } from '../../components';
import { MAIN_ID } from '../../components/AppShell';
import { HeaderPreferences } from '../../components/preferences/HeaderPreferences';
import { useScrollToTop } from '../../hooks/useScrollToTop';
import { PATHS } from '../../routing/paths';
import { ProductWindow } from '../landing/ProductWindow';

const POINTS: readonly MessageKey[] = [
  'signin.asidePoint1',
  'signin.asidePoint2',
  'signin.asidePoint3',
];

/**
 * Full-screen frame for every sign-in screen. The form sits on the left with a slim top bar (brand,
 * language, appearance, back to the website); on wide screens the night sky on the right shows
 * the privacy promise and the workspace with a synthetic patient.
 */
export function AuthLayout({ labelledBy, children }: { labelledBy: string; children: ReactNode }) {
  const t = useT();
  useScrollToTop();
  return (
    <div className="authx">
      <a className="skip-link" href={`#${MAIN_ID}`}>
        {t('app.skip')}
      </a>
      <div className="authx__side">
        <header className="authx__top">
          <Brand />
          <div className="authx__tools">
            <HeaderPreferences />
            <Link to={PATHS.home} className="authx__back">
              <Icon name="arrow-left" />
              <span>{t('signin.backToSite')}</span>
            </Link>
          </div>
        </header>
        <main id={MAIN_ID} tabIndex={-1} className="authx__main">
          <section className="authx__card" aria-labelledby={labelledBy}>
            {children}
          </section>
        </main>
        <footer className="authx__foot">
          <p>
            <Icon name="lock" />
            {t('signin.secured')}
          </p>
          <p>{t('footer.disclaimer')}</p>
          <LegalNotice />
        </footer>
      </div>
      <aside className="authx__aside" aria-labelledby="authx-aside-title">
        <div className="hero__sky" aria-hidden="true">
          <span className="hero__orb hero__orb--a" />
          <span className="hero__orb hero__orb--b" />
          <span className="hero__orb hero__orb--c" />
          <span className="hero__grid-lines" />
        </div>
        <div className="authx__story">
          <span className="eyebrow">{t('signin.asideEyebrow')}</span>
          <h2 id="authx-aside-title" className="authx__story-title">
            {t('signin.asideTitle')}
          </h2>
          <p className="authx__story-body">{t('signin.asideBody')}</p>
          <ul className="authx__points">
            {POINTS.map((k) => (
              <li key={k}>
                <span className="authx__tick">
                  <Icon name="check" />
                </span>
                {t(k)}
              </li>
            ))}
          </ul>
        </div>
        <div className="authx__visual" aria-hidden="true">
          <ProductWindow />
          <div className="authx__badge">
            <span className="authx__badge-icon">
              <Icon name="shield" />
            </span>
            <span className="flex flex-col leading-tight">
              <strong>{t('landing.preview.floatPrivateValue')}</strong>
              <span>{t('landing.preview.floatPrivate')}</span>
            </span>
          </div>
        </div>
      </aside>
    </div>
  );
}
