import { useT, type MessageKey } from '../../../application';
import { Icon, SectionHeading, type IconName } from '../../components';
import { SECTIONS } from '../../routing/paths';
import { PrivacyLedger } from './PrivacyLedger';

const POINTS: readonly { icon: IconName; title: MessageKey; body: MessageKey }[] = [
  { icon: 'shield', title: 'landing.deviceTitle', body: 'landing.deviceBody' },
  { icon: 'door', title: 'landing.noAccountTitle', body: 'landing.noAccountBody' },
  { icon: 'checklist', title: 'landing.demoTitle', body: 'landing.demoBody' },
];

export function PrivacySection() {
  const t = useT();
  return (
    <section id={SECTIONS.privacy} aria-labelledby="privacy-title" className="section">
      <div className="container">
        <div className="band grid gap-10 md:grid-cols-2 md:items-center">
          <div className="flex flex-col gap-8">
            <SectionHeading
              id="privacy-title"
              align="start"
              tone="band"
              eyebrow={t('landing.privacy.eyebrow')}
              title={t('landing.privacy.title')}
              lede={t('landing.privacy.body')}
            />
            <ul className="flex list-none flex-col gap-5">
              {POINTS.map((p) => (
                <li key={p.title} className="point">
                  <span className="icon-tile icon-tile--dawn">
                    <Icon name={p.icon} className="icon--lg" />
                  </span>
                  <div className="point__text flex flex-col gap-1">
                    <h3 className="text-lg text-band-text">{t(p.title)}</h3>
                    <p className="text-band-muted">{t(p.body)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <PrivacyLedger />
        </div>
      </div>
    </section>
  );
}
