import { useT } from '../../../application';
import { HowItWorks, SectionHeading } from '../../components';
import { SECTIONS } from '../../routing/paths';
import { Section } from './Section';

export function HowItWorksSection() {
  const t = useT();
  return (
    <Section id={SECTIONS.howItWorks} labelledBy="how-title">
      <SectionHeading
        id="how-title"
        eyebrow={t('landing.stepsEyebrow')}
        title={t('landing.stepsTitle')}
        lede={t('landing.stepsLede')}
      />
      <HowItWorks />
    </Section>
  );
}
