import { useT, type MessageKey } from '../../../application';
import { Icon, type IconName } from '../../components';

const ITEMS: readonly { icon: IconName; label: MessageKey }[] = [
  { icon: 'sparkles', label: 'site.trust.aiLogic' },
  { icon: 'device', label: 'site.trust.onDevice' },
  { icon: 'file', label: 'site.trust.fhir' },
  { icon: 'globe', label: 'site.trust.ctgov' },
  { icon: 'key', label: 'site.trust.encrypted' },
  { icon: 'wifi-off', label: 'site.trust.offline' },
  { icon: 'languages', label: 'site.trust.languages' },
  { icon: 'check', label: 'site.trust.wcag' },
];

/** The standards Inclusion is built on, gliding past. Stops for reduced motion and on hover. */
export function TrustMarquee() {
  const t = useT();
  const row = (hidden: boolean) => (
    <ul className="marquee__row" aria-hidden={hidden || undefined}>
      {ITEMS.map((i) => (
        <li key={i.label} className="marquee__item">
          <Icon name={i.icon} />
          {t(i.label)}
        </li>
      ))}
    </ul>
  );
  return (
    <section className="marquee" aria-label={t('site.trustLabel')}>
      <p className="marquee__label">{t('site.trustLabel')}</p>
      <div className="marquee__track">
        {row(false)}
        {row(true)}
      </div>
    </section>
  );
}
