import { useT, type MessageKey } from '../../../application';
import { Icon, SectionHeading, type IconName } from '../../components';
import { useInView } from '../../hooks/useInView';
import { cn } from '../../lib/utils';
import { PATHS } from '../../routing/paths';
import { DataFlow } from './DataFlow';
import { MoreLink } from './MoreLink';
import { PrivacyLedger } from './PrivacyLedger';

const POINTS: readonly { icon: IconName; title: MessageKey; body: MessageKey }[] = [
  { icon: 'shield', title: 'landing.deviceTitle', body: 'landing.deviceBody' },
  { icon: 'door', title: 'landing.noAccountTitle', body: 'landing.noAccountBody' },
  { icon: 'checklist', title: 'landing.demoTitle', body: 'landing.demoBody' },
];

/**
 * The promise as a number and a picture: a zero that rolls into place, and the two lanes between
 * device and cloud. The full page adds the live privacy ledger.
 */
export function PrivacySection({ teaser = false }: { teaser?: boolean }) {
  const t = useT();
  const { ref, seen } = useInView<HTMLParagraphElement>(0.5);
  return (
    <section aria-labelledby="privacy-title" className="vault3">
      <div className="vault3__sky" aria-hidden="true">
        <span className="hero__orb hero__orb--a" />
        <span className="hero__orb hero__orb--c" />
        <span className="hero__grid-lines" />
      </div>
      <div className="container vault3__inner">
        <div className="vault3__grid">
          <div className="vault3__copy">
            <SectionHeading
              id="privacy-title"
              align="start"
              tone="band"
              eyebrow={t('landing.privacy.eyebrow')}
              title={t('landing.privacy.title')}
              lede={t('landing.privacy.body')}
            />
            <p ref={ref} className={cn('odo', seen && 'odo--go')}>
              <span className="odo__reel" aria-hidden="true">
                <span>9</span>
                <span>7</span>
                <span>4</span>
                <span>2</span>
                <span>1</span>
                <span>0</span>
              </span>
              <span className="visually-hidden">{t('home2.privacyZero')}</span>
              <span className="odo__label">{t('home2.privacyZeroLabel')}</span>
            </p>
          </div>
          <DataFlow />
        </div>
        <ul className="vault3__points">
          {POINTS.map((p) => (
            <li key={p.title} className="vault3__point reveal">
              <span className="vault3__point-icon">
                <Icon name={p.icon} />
              </span>
              <h3 className="vault3__point-title">{t(p.title)}</h3>
              <p className="vault3__point-body">{t(p.body)}</p>
            </li>
          ))}
        </ul>
        {teaser ? (
          <MoreLink
            to={PATHS.security}
            label={t('site.learnMore')}
            className="more-link--band self-center"
          />
        ) : (
          <PrivacyLedger />
        )}
      </div>
    </section>
  );
}
