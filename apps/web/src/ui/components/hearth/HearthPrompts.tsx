// The host's consent prompt (PRV-14): a family member asks this device to answer their de-identified
// trial questions with its on-device AI. Shown on every workspace screen until answered.
import { useHearthOptional, usePreferences } from '../../../application';
import { formatNumber } from '../../lib/format';
import { Button } from '../Button';
import { Icon } from '../Icon';

export function HearthPrompts() {
  const { t, language } = usePreferences();
  const hearth = useHearthOptional();
  if (!hearth || hearth.requests.length === 0) return null;
  return (
    <div className="stack stack--sm">
      {hearth.requests.map((r) => (
        <div
          key={r.id}
          className="confirm-box stack stack--sm"
          role="alertdialog"
          aria-labelledby={`req-${r.id}`}
        >
          <h2 id={`req-${r.id}`} className="title-md cluster cluster--sm">
            <Icon name="heart" />
            {t('hearth.requestTitle', { name: r.name })}
          </h2>
          <p>{t('hearth.requestBody', { count: formatNumber(language, r.questions.length) })}</p>
          <div className="cluster cluster--sm">
            <Button onClick={() => void hearth.actions.answerRequest(r.id, true)}>
              {t('hearth.requestYes')}
            </Button>
            <Button variant="ghost" onClick={() => void hearth.actions.answerRequest(r.id, false)}>
              {t('hearth.requestNo')}
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
