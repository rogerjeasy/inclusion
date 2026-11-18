// One row for a family of near-duplicate trials (TRI-08): "{label}: {n} similar studies", which
// expands into the members' own rows. Used by Results and Browse.
import { useId, useState, type ReactNode } from 'react';
import { usePreferences, type TrialFamily } from '../../../application';
import { formatNumber } from '../../lib/format';
import { Button } from '../Button';
import { Icon } from '../Icon';

export function FamilyRow({
  family,
  count,
  badge,
  level = 3,
  children,
}: {
  family: TrialFamily;
  /** Members shown in this list. */
  count: number;
  /** Shown before the title (the best group among the members, on Results). */
  badge?: ReactNode;
  /** The title's heading level: the same as the list's own trial rows. */
  level?: 2 | 3;
  /** The members' rows (<li> elements). */
  children: ReactNode;
}) {
  const { t, language } = usePreferences();
  const [open, setOpen] = useState(false);
  const id = useId();
  const n = formatNumber(language, count);
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <li className="trial-row card stack stack--sm">
      <div className="cluster cluster--between">
        {badge ?? <span />}
        <span className="chip">
          <Icon name="columns" />
          {t('family.chip')}
        </span>
      </div>
      <Heading className="trial-row__title">
        {t('family.title', { label: family.label ?? t('family.defaultLabel'), count: n })}
      </Heading>
      <p className="muted trial-row__summary">{t('family.lede')}</p>
      <div>
        <Button
          variant="secondary"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="chevron-down" />
          {open ? t('family.hide') : t('family.show', { count: n })}
        </Button>
      </div>
      {open && (
        <ul id={id} className="stack stack--sm">
          {children}
        </ul>
      )}
    </li>
  );
}
