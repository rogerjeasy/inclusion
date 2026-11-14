import { usePreferences, useTrials } from '../../application';
import { formatDate, formatNumber, pluralOf } from '../lib/format';
import { Alert } from './Alert';

/** Where the on-device trial list stands: loading, ready (with version and age), or why not. */
export function TrialListStatus() {
  const { t, language } = usePreferences();
  const state = useTrials();

  return (
    <section className="card stack stack--sm" aria-labelledby="trials-title">
      <h2 id="trials-title" className="title-lg">
        {t('trials.title')}
      </h2>
      {state.status === 'loading' && (
        <p className="muted" role="status">
          {t('trials.loading')}
        </p>
      )}
      {state.status === 'ready' && (
        <>
          <p role="status">
            {t(
              pluralOf(language, state.bundle.trials) === 'one'
                ? 'trials.readyOne'
                : 'trials.readyOther',
              {
                count: formatNumber(language, state.bundle.trials),
              },
            )}
          </p>
          <p className="muted">
            {t('trials.version', {
              version: formatNumber(language, state.bundle.version),
              date: formatDate(language, state.bundle.builtAt, {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              }),
            })}
          </p>
          {state.stale && <Alert>{t('trials.stale')}</Alert>}
        </>
      )}
      {state.status === 'unavailable' && <Alert tone="error">{t(`trials.${state.reason}`)}</Alert>}
    </section>
  );
}
