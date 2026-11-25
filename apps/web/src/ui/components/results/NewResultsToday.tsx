// New results on the Today page: how many are waiting to be read, and the way to the inbox.
// It never shows a value here: results are read on their own page, with calm mode respected.
import { usePreferences, useResults } from '../../../application';
import { formatNumber, pluralOf } from '../../lib/format';
import { PATHS } from '../../routing/paths';
import { ButtonLink } from '../Button';
import { Icon } from '../Icon';

export function NewResultsToday() {
  const { t, language } = usePreferences();
  const { ready, unread, held } = useResults();
  if (!ready) return null;
  const count = (n: number) => formatNumber(language, n);
  const one = (n: number) => pluralOf(language, n) === 'one';
  return (
    <section className="card stack stack--sm" aria-labelledby="new-results-today-title">
      <h2 id="new-results-today-title" className="title-md cluster cluster--sm">
        <Icon name="trend" />
        {t('inbox.nav')}
      </h2>
      {unread === 0 && held === 0 && <p>{t('inbox.today.none')}</p>}
      {unread > 0 && (
        <p>
          <strong>
            {t(one(unread) ? 'inbox.today.newOne' : 'inbox.today.newOther', {
              count: count(unread),
            })}
          </strong>
        </p>
      )}
      {held > 0 && (
        <p className="cluster cluster--sm">
          <Icon name="bell" />
          {t('inbox.held.title')}
        </p>
      )}
      <div>
        <ButtonLink to={PATHS.inbox} variant="secondary">
          {t('inbox.today.open')}
        </ButtonLink>
      </div>
    </section>
  );
}
