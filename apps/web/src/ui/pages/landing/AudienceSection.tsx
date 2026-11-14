import { useT, type MessageKey } from '../../../application';
import { SectionHeading, type IconName } from '../../components';
import { AudienceCard } from './AudienceCard';
import { Section } from './Section';

const PEOPLE: readonly { icon: IconName; title: MessageKey; body: MessageKey }[] = [
  { icon: 'heart', title: 'landing.audience.patientTitle', body: 'landing.audience.patientBody' },
  {
    icon: 'people',
    title: 'landing.audience.caregiverTitle',
    body: 'landing.audience.caregiverBody',
  },
  {
    icon: 'stethoscope',
    title: 'landing.audience.clinicianTitle',
    body: 'landing.audience.clinicianBody',
  },
  { icon: 'flask', title: 'landing.audience.studyTitle', body: 'landing.audience.studyBody' },
];

export function AudienceSection() {
  const t = useT();
  return (
    <Section labelledBy="audience-title">
      <SectionHeading
        id="audience-title"
        eyebrow={t('landing.audience.eyebrow')}
        title={t('landing.audience.title')}
      />
      <ul className="grid [--grid-min:14rem]">
        {PEOPLE.map((p) => (
          <AudienceCard key={p.title} icon={p.icon} title={t(p.title)} body={t(p.body)} />
        ))}
      </ul>
    </Section>
  );
}
