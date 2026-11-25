// Results Before the Call: "Four trials' blood-count rules now pass. The Doors tab pulses." When
// added results moved trial doors, the Doors tab (and its sidebar heading on wide screens) shows how
// many trials changed, until the patient opens the Doors section. The number is visible text and
// its meaning is read out with the tab's name, so it never rests on colour; the pulse ring is
// switched off with prefers-reduced-motion.
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { usePreferences, useResultsOptional } from '../../../application';
import { formatNumber, pluralOf } from '../../lib/format';
import { activeTab } from './workspaceNav';

/** The trials whose doors moved since the Doors section was last opened (empty without an inbox). */
export const useDoorNews = (): readonly string[] => useResultsOptional()?.doorNews ?? [];

/** Opening any screen of the Doors section reads the door news. */
export function useDoorNewsSeen(): void {
  const results = useResultsOptional();
  const { pathname } = useLocation();
  const inDoors = activeTab(pathname) === 'doors';
  const pending = (results?.doorNews.length ?? 0) > 0;
  useEffect(() => {
    if (inDoors && pending) results?.actions.doorsSeen();
  }, [inDoors, pending]);
}

export function DoorNewsBadge({ count }: { count: number }) {
  const { t, language } = usePreferences();
  if (count === 0) return null;
  return (
    <span className="door-news-badge">
      <span aria-hidden="true">{formatNumber(language, count)}</span>
      <span className="visually-hidden">
        {t(pluralOf(language, count) === 'one' ? 'inbox.doorNews.one' : 'inbox.doorNews.other', {
          count: formatNumber(language, count),
        })}
      </span>
    </span>
  );
}
