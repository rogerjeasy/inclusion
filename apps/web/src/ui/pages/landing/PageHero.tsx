import { Link } from 'react-router-dom';
import { useT } from '../../../application';
import { Icon } from '../../components';
import { PATHS } from '../../routing/paths';

/** The opening band of every public page: breadcrumb, eyebrow, title and lede on the night sky. */
export function PageHero({
  eyebrow,
  title,
  lede,
}: {
  eyebrow: string;
  title: string;
  lede: string;
}) {
  const t = useT();
  return (
    <section className="page-hero" aria-labelledby="page-title">
      <div className="hero__sky" aria-hidden="true">
        <span className="hero__orb hero__orb--a" />
        <span className="hero__orb hero__orb--b" />
        <span className="hero__grid-lines" />
        <span className="hero__horizon" />
      </div>
      <div className="container page-hero__inner">
        <nav aria-label={t('site.breadcrumb')}>
          <ol className="crumbs">
            <li>
              <Link to={PATHS.home}>{t('site.home')}</Link>
              <Icon name="chevron-right" />
            </li>
            <li aria-current="page">{eyebrow}</li>
          </ol>
        </nav>
        <span className="eyebrow">{eyebrow}</span>
        <h1 id="page-title" className="page-hero__title">
          {title}
        </h1>
        <p className="page-hero__lede">{lede}</p>
      </div>
    </section>
  );
}
