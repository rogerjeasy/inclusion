import type { ReactNode } from 'react';
import { needsUpdate, useAppUpdate, useAppVersion, useSettings, useT } from '../../application';
import { AppShell } from './AppShell';
import { Button } from './Button';
import { Icon } from './Icon';

/**
 * Remote Config `min_app_version_web` (OPS-05): below it, nothing else is shown, only a plain
 * "Please update" screen. Reloading picks up the new version (the waiting service worker first).
 */
export function UpdateGate({ children }: { children: ReactNode }) {
  const t = useT();
  const settings = useSettings();
  const version = useAppVersion();
  const update = useAppUpdate();
  if (!needsUpdate(version, settings.minAppVersionWeb)) return <>{children}</>;
  const reload = () => {
    if (update.ready) void update.apply();
    else window.location.reload();
  };
  return (
    <AppShell>
      <section className="card stack stack--sm page" aria-labelledby="update-title">
        <h1 id="update-title" className="title-xl cluster cluster--sm">
          <Icon name="alert" />
          {t('config.updateTitle')}
        </h1>
        <p>{t('config.updateBody')}</p>
        <p className="fine-print muted">
          {t('config.updateVersion', { current: version, minimum: settings.minAppVersionWeb })}
        </p>
        <div>
          <Button onClick={reload}>{t('config.updateButton')}</Button>
        </div>
      </section>
    </AppShell>
  );
}
