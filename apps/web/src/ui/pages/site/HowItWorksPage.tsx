import { AudienceSection } from '../landing/AudienceSection';
import { JourneySection } from '../landing/JourneySection';
import { StepsShowcase } from '../landing/StepsShowcase';
import { SitePage } from './SitePage';

export function HowItWorksPage() {
  return (
    <SitePage copy="howItWorks">
      <StepsShowcase />
      <JourneySection />
      <AudienceSection teaser />
    </SitePage>
  );
}
