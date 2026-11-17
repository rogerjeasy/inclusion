import { IconGridSection, type IconGridItem } from '../landing/IconGridSection';
import { PrivacySection } from '../landing/PrivacySection';
import { SitePage } from './SitePage';

const PRINCIPLES: readonly IconGridItem[] = [
  { icon: 'key', title: 'site.principles.sealedTitle', body: 'site.principles.sealedBody' },
  { icon: 'lock', title: 'site.principles.denyTitle', body: 'site.principles.denyBody' },
  { icon: 'history', title: 'site.principles.ledgerTitle', body: 'site.principles.ledgerBody' },
  { icon: 'trash', title: 'site.principles.wipeTitle', body: 'site.principles.wipeBody' },
  { icon: 'plane', title: 'site.principles.airplaneTitle', body: 'site.principles.airplaneBody' },
  { icon: 'fingerprint', title: 'site.principles.checkTitle', body: 'site.principles.checkBody' },
];

export function SecurityPage() {
  return (
    <SitePage copy="security">
      <PrivacySection />
      <IconGridSection
        id="principles-title"
        eyebrow="site.principles.eyebrow"
        title="site.principles.title"
        items={PRINCIPLES}
        tint
      />
    </SitePage>
  );
}
