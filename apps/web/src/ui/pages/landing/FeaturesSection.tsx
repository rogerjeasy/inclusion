import { useT } from '../../../application';
import { SectionHeading } from '../../components';
import { PATHS } from '../../routing/paths';
import { FeatureTile } from './FeatureTile';
import {
  BriefVisual,
  CalendarVisual,
  EvidenceVisual,
  FactVisual,
  WatchVisual,
} from './FeatureVisuals';
import { MoreLink } from './MoreLink';
import { Section } from './Section';

/** Five features as glass tiles on the night sky, each traced by light on hover. */
export function FeaturesSection({ teaser = false }: { teaser?: boolean }) {
  const t = useT();
  return (
    <Section labelledBy="features-title" className="constellation">
      <div className="constellation__sky" aria-hidden="true">
        <span className="hero__orb hero__orb--a" />
        <span className="hero__orb hero__orb--b" />
        <span className="hero__grid-lines" />
      </div>
      <SectionHeading
        id="features-title"
        tone="band"
        eyebrow={t('landing.features.eyebrow')}
        title={t('landing.features.title')}
        lede={t('landing.features.lede')}
      />
      <ul className="bento2">
        <FeatureTile
          index={1}
          className="tile3--hero bento2__a"
          icon="file"
          title={t('landing.features.evidenceTitle')}
          body={t('landing.features.evidenceBody')}
          visual={<EvidenceVisual />}
        />
        <FeatureTile
          index={2}
          className="bento2__b"
          icon="search"
          title={t('landing.features.factTitle')}
          body={t('landing.features.factBody')}
          visual={<FactVisual />}
        />
        <FeatureTile
          index={3}
          className="bento2__c"
          icon="calendar"
          title={t('landing.features.calendarTitle')}
          body={t('landing.features.calendarBody')}
          visual={<CalendarVisual />}
        />
        <FeatureTile
          index={4}
          className="bento2__d"
          icon="restart"
          title={t('landing.features.briefTitle')}
          body={t('landing.features.briefBody')}
          visual={<BriefVisual />}
        />
        <FeatureTile
          index={5}
          className="bento2__e"
          icon="bell"
          title={t('landing.features.watchTitle')}
          body={t('landing.features.watchBody')}
          visual={<WatchVisual />}
        />
      </ul>
      {teaser && (
        <MoreLink
          to={PATHS.features}
          label={t('site.learnMore')}
          className="more-link--band self-center"
        />
      )}
    </Section>
  );
}
