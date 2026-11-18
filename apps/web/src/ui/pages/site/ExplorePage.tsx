import { useT } from '../../../application';
import { ButtonLink, Icon } from '../../components';
import { PATHS } from '../../routing/paths';
import { GroupsSection } from '../landing/GroupsSection';
import { TrialsSection } from '../landing/TrialsSection';
import { SitePage } from './SitePage';

export function ExplorePage() {
  const t = useT();
  return (
    <SitePage copy="explore">
      <TrialsSection />
      <div className="container flex justify-center">
        <ButtonLink to={PATHS.exploreTrials} variant="primary" size="lg">
          <Icon name="search" />
          {t('publicBrowse.cta')}
        </ButtonLink>
      </div>
      <GroupsSection />
    </SitePage>
  );
}
