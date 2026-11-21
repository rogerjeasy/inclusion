// A path's horizontal timeline: today, the start, the day it is assumed to stop working, and the
// dates doors open afterwards. The bar is decoration (SVG positions are attributes, not styles);
// the same events are listed in words underneath, so nothing depends on seeing it.
import { usePreferences, type CrossroadsEvent, type PathColumn } from '../../../application';
import { formatDate } from '../../lib/format';

const short = { day: 'numeric', month: 'short', year: 'numeric' } as const;

export function Timeline({ column, span }: { column: PathColumn; span: number }) {
  const { t, language } = usePreferences();
  const events = column.outcome.timeline;
  const at = (e: CrossroadsEvent) =>
    `${Math.round((Math.min(e.day, span) / Math.max(1, span)) * 96 + 2)}%`;
  const start = events.find((e) => e.kind === 'START');
  const stop = events.find((e) => e.kind === 'STOP');
  const d = (iso: string) => formatDate(language, iso, short);
  const line = (e: CrossroadsEvent): string => {
    switch (e.kind) {
      case 'TODAY':
        return t('crossroads.today');
      case 'START':
        return e.day === 0
          ? t('crossroads.startToday')
          : t('crossroads.startOn', { date: d(e.date) });
      case 'STOP':
        return column.kind === 'WATCH'
          ? t('crossroads.checkOn', { date: d(e.date) })
          : t('crossroads.stopOn', { date: d(e.date) });
      case 'OPENS':
        return t('crossroads.opensOn', { nctId: e.nctId ?? '', date: d(e.date) });
    }
  };
  return (
    <div className="stack stack--sm">
      <svg
        className="crossroads-timeline"
        viewBox="0 0 100 12"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <rect className="crossroads-timeline__track" x="0" y="5" width="100%" height="2" rx="1" />
        {start && stop && (
          <rect
            className={`crossroads-timeline__span crossroads-timeline__span--${column.kind === 'WATCH' ? 'watch' : 'path'}`}
            x={at(start)}
            y="4"
            width={`${Math.max(1, parseFloat(at(stop)) - parseFloat(at(start)))}%`}
            height="4"
            rx="2"
          />
        )}
        {events.map((e, i) => (
          <circle
            key={i}
            className={`crossroads-timeline__dot crossroads-timeline__dot--${e.kind.toLowerCase()}`}
            cx={at(e)}
            cy="6"
            r="2.2"
          />
        ))}
      </svg>
      <ol
        className="crossroads-events fine-print"
        aria-label={t('crossroads.timelineLabel', { letter: column.letter })}
      >
        {events
          .filter((e) => e.kind !== 'TODAY')
          .map((e, i) => (
            <li key={i}>{line(e)}</li>
          ))}
      </ol>
    </div>
  );
}
