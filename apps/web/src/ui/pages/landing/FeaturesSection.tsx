import { useT } from '../../../application';
import { SectionHeading } from '../../components';
import { SECTIONS } from '../../routing/paths';
import { FeatureTile } from './FeatureTile';
import {
  BriefVisual,
  CalendarVisual,
  EvidenceVisual,
  FactVisual,
  WatchVisual,
} from './FeatureVisuals';
import { Section } from './Section';

export function FeaturesSection() {
  const t = useT();
  return (
    <Section id={SECTIONS.features} labelledBy="features-title">
      <SectionHeading
        id="features-title"
        eyebrow={t('landing.features.eyebrow')}
        title={t('landing.features.title')}
        lede={t('landing.features.lede')}
      />
      <ul className="bento">
        <FeatureTile
          className="bento__wide"
          icon="file"
          title={t('landing.features.evidenceTitle')}
          body={t('landing.features.evidenceBody')}
          visual={<EvidenceVisual />}
        />
        <FeatureTile
          icon="search"
          title={t('landing.features.factTitle')}
          body={t('landing.features.factBody')}
          visual={<FactVisual />}
        />
        <FeatureTile
          icon="calendar"
          title={t('landing.features.calendarTitle')}
          body={t('landing.features.calendarBody')}
          visual={<CalendarVisual />}
        />
        <FeatureTile
          icon="restart"
          title={t('landing.features.briefTitle')}
          body={t('landing.features.briefBody')}
          visual={<BriefVisual />}
        />
        <FeatureTile
          icon="bell"
          title={t('landing.features.watchTitle')}
          body={t('landing.features.watchBody')}
          visual={<WatchVisual />}
        />
      </ul>
    </Section>
  );
}
