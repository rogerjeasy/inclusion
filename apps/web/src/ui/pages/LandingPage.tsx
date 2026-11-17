import { AppShell } from '../components';
import { AudienceSection } from './landing/AudienceSection';
import { FaqSection } from './landing/FaqSection';
import { FeaturesSection } from './landing/FeaturesSection';
import { HeroSection } from './landing/HeroSection';
import { PrivacySection } from './landing/PrivacySection';
import { ProofBar } from './landing/ProofBar';
import { StepsShowcase } from './landing/StepsShowcase';
import { TrustMarquee } from './landing/TrustMarquee';
import { WhySection } from './landing/WhySection';

/** The home page: the front door. Each section tells one part of the story and links onward. */
export function LandingPage() {
  return (
    <AppShell variant="site" bleed overlay>
      <HeroSection />
      <ProofBar />
      <TrustMarquee />
      <WhySection />
      <StepsShowcase teaser />
      <FeaturesSection teaser />
      <PrivacySection teaser />
      <AudienceSection teaser />
      <FaqSection teaser />
    </AppShell>
  );
}
