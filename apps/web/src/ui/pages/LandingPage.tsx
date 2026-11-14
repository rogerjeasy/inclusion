import { AppShell } from '../components';
import { useScrollToHash } from '../hooks/useScrollToHash';
import { AudienceSection } from './landing/AudienceSection';
import { FaqSection } from './landing/FaqSection';
import { FeaturesSection } from './landing/FeaturesSection';
import { FinalCtaSection } from './landing/FinalCtaSection';
import { HeroSection } from './landing/HeroSection';
import { HowItWorksSection } from './landing/HowItWorksSection';
import { PrivacySection } from './landing/PrivacySection';
import { StatsStrip } from './landing/StatsStrip';
import { TrialsSection } from './landing/TrialsSection';

/** The home page: composed from one component per section, top to bottom. */
export function LandingPage() {
  useScrollToHash();
  return (
    <AppShell variant="site" bleed>
      <HeroSection />
      <StatsStrip />
      <HowItWorksSection />
      <TrialsSection />
      <FeaturesSection />
      <PrivacySection />
      <AudienceSection />
      <FaqSection />
      <FinalCtaSection />
    </AppShell>
  );
}
