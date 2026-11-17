import { GroupsSection } from '../landing/GroupsSection';
import { TrialsSection } from '../landing/TrialsSection';
import { SitePage } from './SitePage';

export function ExplorePage() {
  return (
    <SitePage copy="explore">
      <TrialsSection />
      <GroupsSection />
    </SitePage>
  );
}
