// A lab's history against the lab's own reference range (RBC-03). Pure SVG drawn from the trend the
// domain computed; the shaded band is the range, each value a marked point (its shape, not only its
// colour, says whether it is outside the range). A table with the same values follows for screen
// readers (AGENTS.md §3.7).
import type { Trend } from '../../../application';
import { usePreferences } from '../../../application';
import { formatDate, formatNumber } from '../../lib/format';

const W = 320;
const H = 120;
const PAD = { top: 12, right: 14, bottom: 22, left: 14 };

export function TrendChart({ trend, label }: { trend: Trend; label: string }) {
  const { t, language } = usePreferences();
  const pts = trend.points;
  if (pts.length === 0) return null;
  const values = [
    ...pts.map((p) => p.value),
    ...(trend.range?.low !== undefined ? [trend.range.low] : []),
    ...(trend.range?.high !== undefined ? [trend.range.high] : []),
  ];
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (max === min) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  min -= span * 0.1;
  max += span * 0.1;
  const x = (i: number) =>
    pts.length === 1 ? W / 2 : PAD.left + (i * (W - PAD.left - PAD.right)) / (pts.length - 1);
  const y = (v: number) => PAD.top + ((max - v) * (H - PAD.top - PAD.bottom)) / (max - min);
  const lo = trend.range?.low ?? min;
  const hi = trend.range?.high ?? max;
  const n = (v: number) => formatNumber(language, v);
  const d = (iso: string) => formatDate(language, iso, { day: 'numeric', month: 'short' });
  const path = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`)
    .join(' ');
  const first = pts[0];
  const last = pts[pts.length - 1];

  return (
    <figure className="trend">
      <svg className="trend__svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {trend.range && (
          <rect
            className="trend__band"
            x={PAD.left}
            width={W - PAD.left - PAD.right}
            y={y(hi)}
            height={Math.max(1, y(lo) - y(hi))}
          />
        )}
        <path className="trend__line" d={path} />
        {pts.map((p, i) =>
          p.flag === 'LOW' || p.flag === 'HIGH' ? (
            <rect
              key={p.date}
              className="trend__point trend__point--out"
              x={x(i) - 4.5}
              y={y(p.value) - 4.5}
              width={9}
              height={9}
              transform={`rotate(45 ${x(i)} ${y(p.value)})`}
            />
          ) : (
            <circle key={p.date} className="trend__point" cx={x(i)} cy={y(p.value)} r={4.5} />
          ),
        )}
        {first && (
          <text className="trend__axis" x={PAD.left} y={H - 6}>
            {d(first.date)}
          </text>
        )}
        {last && pts.length > 1 && (
          <text className="trend__axis" x={W - PAD.right} y={H - 6} textAnchor="end">
            {d(last.date)}
          </text>
        )}
      </svg>
      <div className="visually-hidden">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{t('inbox.labs.date')}</th>
              <th scope="col">{t('inbox.labs.value')}</th>
            </tr>
          </thead>
          <tbody>
            {pts.map((p) => (
              <tr key={p.date}>
                <td>{d(p.date)}</td>
                <td>
                  {n(p.value)} {trend.unit} ({t(`inbox.labs.flag.${p.flag}`)})
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
