import { useT, type MessageKey } from '../../../application';
import { Icon, SectionHeading, type IconName } from '../../components';
import { Section } from './Section';

const STEPS: readonly { icon: IconName; title: MessageKey; body: MessageKey }[] = [
  { icon: 'cloud', title: 'site.journey.s1Title', body: 'site.journey.s1Body' },
  { icon: 'file', title: 'site.journey.s2Title', body: 'site.journey.s2Body' },
  { icon: 'checklist', title: 'site.journey.s3Title', body: 'site.journey.s3Body' },
  { icon: 'device', title: 'site.journey.s4Title', body: 'site.journey.s4Body' },
  { icon: 'stethoscope', title: 'site.journey.s5Title', body: 'site.journey.s5Body' },
];

/** The five steps from public trial data to a brief, on a line that draws itself as you scroll. */
export function JourneySection() {
  const t = useT();
  return (
    <Section labelledBy="journey-title" className="section--tint">
      <SectionHeading
        id="journey-title"
        eyebrow={t('site.journey.eyebrow')}
        title={t('site.journey.title')}
      />
      <ol className="journey">
        {STEPS.map((s) => (
          <li key={s.title} className="journey__step reveal">
            <span className="journey__node">
              <Icon name={s.icon} className="icon--lg" />
            </span>
            <div className="journey__card">
              <h3 className="text-xl">{t(s.title)}</h3>
              <p className="muted">{t(s.body)}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}
