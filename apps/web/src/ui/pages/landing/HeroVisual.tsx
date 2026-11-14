import { useT } from '../../../application';
import { FloatingCard } from './FloatingCard';
import { PhoneMockup } from './PhoneMockup';
import { ScreeningPreview } from './ScreeningPreview';

/** The hero picture: a phone stepping out of a lit doorway, screening a synthetic patient. */
export function HeroVisual() {
  const t = useT();
  return (
    <div className="hero-visual" role="img" aria-label={t('landing.preview.label')}>
      <div className="hero-visual__inner" aria-hidden="true">
        <div className="hero-arch">
          <div className="hero-arch__rays" />
        </div>
        <PhoneMockup>
          <ScreeningPreview />
        </PhoneMockup>
        <FloatingCard
          className="float-card--a"
          icon="cloud"
          title={t('landing.preview.floatChecklist')}
          note={t('landing.preview.floatChecklistNote')}
        />
        <FloatingCard
          className="float-card--b"
          icon="shield"
          title={t('landing.preview.floatPrivateValue')}
          note={t('landing.preview.floatPrivate')}
        />
        <FloatingCard
          className="float-card--c"
          icon="plane"
          title={t('landing.preview.floatOffline')}
        />
      </div>
    </div>
  );
}
