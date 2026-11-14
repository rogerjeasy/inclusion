import type { ReactNode } from 'react';
import { useT, type MessageKey } from '../../application';
import { AppShell } from './AppShell';
import { Icon } from './Icon';
import { ThresholdScene } from './ThresholdScene';

const REASSURANCE: readonly MessageKey[] = ['dashboard.privacyChecks', 'dashboard.privacyShare'];

/**
 * Frame for sign-in screens: the form card, with a lit doorway and the privacy promise beside it
 * on wide screens. On phones only the form shows, with a one-line promise under it.
 */
export function AuthLayout({ labelledBy, children }: { labelledBy: string; children: ReactNode }) {
  const t = useT();
  return (
    <AppShell variant="site">
      <div className="auth page">
        <aside className="band auth__aside">
          <ThresholdScene size="sm" />
          <div className="stack">
            <h2 className="privacy-band__title">{t('landing.deviceTitle')}</h2>
            <ul className="checklist">
              {REASSURANCE.map((key) => (
                <li key={key}>
                  <Icon name="check" />
                  <span>{t(key)}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
        <div className="stack">
          <section className="card card--elevated auth__card stack" aria-labelledby={labelledBy}>
            {children}
          </section>
          <p className="fine-print cluster auth__trust">
            <Icon name="lock" />
            {t('landing.deviceTitle')}
          </p>
        </div>
      </div>
    </AppShell>
  );
}
