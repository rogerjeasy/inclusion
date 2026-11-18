// Model Report Card (OPS-03) on the Privacy page: the published benchmark results per judge
// backend. Only measured rows show numbers; the others say "Not measured yet".
import { usePreferences, WEB_BACKEND, type ReportCard as Card } from '../../../application';
import { formatDate, formatNumber } from '../../lib/format';
import { Icon } from '../Icon';

export function ReportCard({ card }: { card: Card | null }) {
  const { t, language } = usePreferences();
  const pct = (x: number) =>
    new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 }).format(x);
  return (
    <section className="card stack stack--sm" aria-labelledby="report-card-title">
      <h2 id="report-card-title" className="title-lg cluster cluster--sm">
        <Icon name="checklist" />
        {t('reportCard.title')}
      </h2>
      <p className="muted">{t('reportCard.lede')}</p>
      {!card || card.rows.length === 0 ? (
        <p className="muted">{t('reportCard.none')}</p>
      ) : (
        <>
          <p className="fine-print">
            {t('reportCard.benchmark', {
              benchmark: card.benchmark,
              count: formatNumber(language, card.benchmarkSize),
            })}
          </p>
          <div className="scroll-x card ledger-card">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th scope="col">{t('reportCard.backend')}</th>
                  <th scope="col">{t('reportCard.agreement')}</th>
                  <th scope="col">{t('reportCard.unsafe')}</th>
                  <th scope="col">{t('reportCard.unknown')}</th>
                  <th scope="col">{t('reportCard.measured')}</th>
                </tr>
              </thead>
              <tbody>
                {card.rows.map((r) => (
                  <tr key={r.backend}>
                    <th scope="row">
                      <span className="stack stack--sm">
                        <span>{t(`reportCard.backends.${r.backend}`)}</span>
                        <span className="fine-print muted">{r.model}</span>
                        {r.backend === WEB_BACKEND && (
                          <span className="chip">{t('reportCard.thisDevice')}</span>
                        )}
                      </span>
                    </th>
                    {r.status === 'measured' ? (
                      <>
                        <td>{pct(r.agreement)}</td>
                        <td>{pct(r.unsafeErrorRate)}</td>
                        <td>{pct(r.unknownRate)}</td>
                        <td>
                          {formatDate(language, r.measuredAt, {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}{' '}
                          <span className="fine-print muted">
                            {t('reportCard.n', { count: formatNumber(language, r.n) })}
                          </span>
                        </td>
                      </>
                    ) : (
                      <td colSpan={4} className="muted">
                        {t('reportCard.notMeasured')}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="fine-print muted">{t('reportCard.how')}</p>
        </>
      )}
    </section>
  );
}
