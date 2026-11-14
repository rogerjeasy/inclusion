import { useShowcase, useT } from '../../../application';
import { Icon } from '../../components';

/**
 * What the phone screen shows: a synthetic patient checked against one trial, criterion by
 * criterion, ending in "Possible match" (never "eligible", invariant I7). Sample data.
 */
export function ScreeningPreview() {
  const t = useT();
  const showcase = useShowcase();
  const screening = showcase.status === 'ready' ? showcase.data.screening : null;

  return (
    <div className="flex flex-1 flex-col gap-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-sm font-bold">{t('landing.preview.title')}</span>
        <Icon name="lock" className="text-primary" />
      </div>

      <div className="flex items-center gap-3 rounded-md bg-surface p-3 shadow-sm">
        <svg className="preview-ring" viewBox="0 0 36 36" aria-hidden="true">
          <circle cx="18" cy="18" r="15.5" className="preview-ring__track" />
          <circle cx="18" cy="18" r="15.5" className="preview-ring__fill" />
        </svg>
        <div className="flex min-w-0 flex-col">
          <span className="text-muted">{t('landing.preview.checking')}</span>
          <span className="font-bold leading-tight">{screening?.trialTitle}</span>
        </div>
      </div>

      <ul className="flex list-none flex-col gap-1.5">
        {screening?.criteria.map((c) => (
          <li key={c.id} className="preview-row">
            <Icon
              name={c.result === 'met' ? 'circle-check' : 'circle-dashed'}
              className={c.result === 'met' ? 'text-primary' : 'text-accent-text'}
            />
            <span className="min-w-0 flex-1 leading-snug">{c.text}</span>
            <span className="font-bold text-muted">
              {c.result === 'met' ? t('landing.preview.met') : t('landing.preview.unknown')}
            </span>
          </li>
        ))}
      </ul>

      <div className="preview-result mt-auto">
        <Icon name="sparkles" />
        <div className="flex flex-col">
          <span className="font-display text-sm font-bold">{t('landing.preview.result')}</span>
          <span>{t('landing.preview.resultNote')}</span>
        </div>
      </div>
    </div>
  );
}
