import { FeaturesSection } from '../landing/FeaturesSection';
import { IconGridSection, type IconGridItem } from '../landing/IconGridSection';
import { SitePage } from './SitePage';

const MORE: readonly IconGridItem[] = [
  { icon: 'door', title: 'site.more.doorTitle', body: 'site.more.doorBody' },
  { icon: 'columns', title: 'site.more.compareTitle', body: 'site.more.compareBody' },
  { icon: 'book', title: 'site.more.glossaryTitle', body: 'site.more.glossaryBody' },
  { icon: 'interview', title: 'site.more.interviewTitle', body: 'site.more.interviewBody' },
  { icon: 'people', title: 'site.more.peopleTitle', body: 'site.more.peopleBody' },
  { icon: 'trend', title: 'site.more.pressureTitle', body: 'site.more.pressureBody' },
  { icon: 'languages', title: 'site.more.languagesTitle', body: 'site.more.languagesBody' },
  { icon: 'wifi-off', title: 'site.more.offlineTitle', body: 'site.more.offlineBody' },
];

export function FeaturesPage() {
  return (
    <SitePage copy="features">
      <FeaturesSection />
      <IconGridSection
        id="more-title"
        eyebrow="site.more.eyebrow"
        title="site.more.title"
        items={MORE}
        tint
      />
    </SitePage>
  );
}
