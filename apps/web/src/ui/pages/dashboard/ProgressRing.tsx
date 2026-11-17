import { usePreferences } from '../../../application';

const R = 52;
const C = 2 * Math.PI * R;

/** A ring that fills to `value` (0–1). The percentage is written in the middle, never colour alone. */
export function ProgressRing({ value, label }: { value: number; label: string }) {
  const { language } = usePreferences();
  const pct = new Intl.NumberFormat(language, { style: 'percent' }).format(value);
  const filled = Math.max(0, Math.min(1, value)) * C;
  return (
    <div className="progress-ring" role="img" aria-label={label}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <defs>
          <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" className="progress-ring__stop-a" />
            <stop offset="100%" className="progress-ring__stop-b" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r={R} className="progress-ring__track" />
        <circle
          cx="60"
          cy="60"
          r={R}
          className="progress-ring__fill"
          strokeDasharray={`${filled} ${C}`}
          transform="rotate(-90 60 60)"
        />
      </svg>
      <span className="progress-ring__value" aria-hidden="true">
        {pct}
      </span>
    </div>
  );
}
