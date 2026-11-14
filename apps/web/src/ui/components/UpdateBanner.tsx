import { useAppUpdate, useT } from '../../application';
import { useAsyncAction } from '../hooks/useAsyncAction';
import { Button } from './Button';
import { Icon } from './Icon';

const updateFailed = () => 'update.failed' as const;

/**
 * Shown when a new version has been downloaded. It sits in the page flow (not fixed), so it never
 * covers content; the person chooses when to reload.
 */
export function UpdateBanner() {
  const t = useT();
  const { ready, apply, dismiss } = useAppUpdate();
  const { run, busy } = useAsyncAction(updateFailed);
  if (!ready) return null;
  return (
    <div className="update-banner" role="status">
      <div className="container cluster cluster--between">
        <span className="update-banner__text">
          <Icon name="restart" />
          {t('update.ready')}
        </span>
        <div className="cluster cluster--sm">
          <Button variant="accent" busy={busy} onClick={() => run(apply)}>
            {t('update.now')}
          </Button>
          <Button variant="ghost" onClick={dismiss} disabled={busy}>
            {t('update.later')}
          </Button>
        </div>
      </div>
    </div>
  );
}
