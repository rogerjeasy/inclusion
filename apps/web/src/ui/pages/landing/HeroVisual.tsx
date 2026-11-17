import { useT } from '../../../application';
import { FloatingCard } from './FloatingCard';
import { PhoneMockup } from './PhoneMockup';
import { ProductWindow } from './ProductWindow';
import { ScreeningPreview } from './ScreeningPreview';

/** The hero picture: the workspace on a laptop, the phone in front, both with a synthetic patient. */
export function HeroVisual() {
  const t = useT();
  return (
    <div className="hero-visual" role="img" aria-label={t('site.window.label')}>
      <div className="hero-visual__inner" aria-hidden="true">
        <ProductWindow />
        <div className="hero-visual__phone">
          <PhoneMockup>
            <ScreeningPreview />
          </PhoneMockup>
        </div>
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
