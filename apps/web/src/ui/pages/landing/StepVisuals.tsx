// The picture beside each step of the tour. Decorative: the tab's words carry the meaning.
import { useShowcase, useT } from '../../../application';
import { Icon } from '../../components';
import { PhoneMockup } from './PhoneMockup';
import { ScreeningPreview } from './ScreeningPreview';

function TrialsVisual() {
  const t = useT();
  const showcase = useShowcase();
  const trials = showcase.status === 'ready' ? showcase.data.trials.slice(0, 3) : [];
  return (
    <div className="sv sv--cloud">
      <div className="sv__head">
        <Icon name="cloud" />
        {t('home2.v1Title')}
      </div>
      <ul className="sv__rows">
        {trials.map((trial) => (
          <li key={trial.id} className="sv__row">
            <span className="sv__doc" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className="sv__row-text">{trial.title}</span>
            <span className="sv__chip">
              <Icon name="checklist" />
              {t('home2.v1Row')}
            </span>
          </li>
        ))}
      </ul>
      <p className="sv__note">
        <Icon name="lock" />
        {t('home2.v1Note')}
      </p>
    </div>
  );
}

function DeviceVisual() {
  const t = useT();
  return (
    <div className="sv sv--device">
      <PhoneMockup>
        <ScreeningPreview />
      </PhoneMockup>
      <p className="sv__note sv__note--float">
        <Icon name="wifi-off" />
        {t('home2.v2Note')}
      </p>
    </div>
  );
}

function BriefVisual() {
  const t = useT();
  const showcase = useShowcase();
  const open =
    showcase.status === 'ready'
      ? (showcase.data.screening?.criteria.filter((c) => c.result === 'unknown') ?? [])
      : [];
  return (
    <div className="sv sv--brief">
      <div className="sv__paper">
        <div className="sv__head sv__head--paper">
          <Icon name="stethoscope" />
          {t('home2.v3Title')}
        </div>
        <span className="sv__line" />
        <span className="sv__line sv__line--short" />
        <ul className="sv__rows">
          {open.map((c) => (
            <li key={c.id} className="sv__question">
              <Icon name="ask" />
              <span className="flex flex-col">
                <span className="sv__q-label">{t('home2.v3Row')}</span>
                <span>{c.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="sv__note sv__note--float">
        <Icon name="shield" />
        {t('home2.v3Note')}
      </p>
    </div>
  );
}

export const STEP_VISUALS = [TrialsVisual, DeviceVisual, BriefVisual] as const;
