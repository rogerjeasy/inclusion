// The Criteria Pressure Map opt-in on the Privacy page (ECO-02). Off by default; never in a demo.
import { Link } from 'react-router-dom';
import { useFeature, usePatient, usePreferences } from '../../../application';
import { formatDate } from '../../lib/format';
import { PATHS } from '../../routing/paths';
import { Icon } from '../Icon';
import { TurnedOff } from '../TurnedOff';

export function PressureOptIn() {
  const { t, language } = usePreferences();
  const { state, actions, isDemo } = usePatient();
  const enabled = useFeature('pressure_map');
  const on = state.pressureOptIn === true && !isDemo;
  return (
    <section className="card stack stack--sm" aria-labelledby="pressure-title">
      <h2 id="pressure-title" className="title-lg cluster cluster--sm">
        <Icon name="people" />
        {t('pressure.optTitle')}
      </h2>
      <p className="muted">{t('pressure.optBody')}</p>
      {!enabled ? (
        <TurnedOff />
      ) : isDemo ? (
        <p className="fine-print">{t('pressure.optDemo')}</p>
      ) : (
        <label className="check">
          <input
            type="checkbox"
            checked={on}
            onChange={(e) => actions.setPressureOptIn(e.target.checked)}
          />
          <span>{t('pressure.optLabel')}</span>
        </label>
      )}
      {on && state.pressureSentAt && (
        <p className="fine-print muted">
          {t('pressure.lastSent', {
            date: formatDate(language, state.pressureSentAt, { day: 'numeric', month: 'long' }),
          })}
        </p>
      )}
      <div>
        <Link to={PATHS.pressure}>{t('pressure.seeMap')}</Link>
      </div>
    </section>
  );
}
