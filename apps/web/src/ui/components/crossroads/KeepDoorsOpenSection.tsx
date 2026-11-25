// The Keep-doors-open brief (Crossroads) as a section of the printable brief and the clinician's
// viewer. It lists what each path leaves open; it never names a preferred path.
import { usePreferences, type KeepDoorsOpenBrief } from '../../../application';
import { briefPathLine, durationText, pathName } from '../../lib/crossroads';
import { formatDate, formatNumber } from '../../lib/format';

export function KeepDoorsOpenSection({ section }: { section: KeepDoorsOpenBrief }) {
  const { t, language } = usePreferences();
  const n = (x: number) => formatNumber(language, x);
  const d = (iso: string) =>
    formatDate(language, iso, { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <section className="stack stack--sm" aria-labelledby="brief-crossroads">
      <h3 id="brief-crossroads" className="title-md">
        {t('crossroads.briefTitle')}
      </h3>
      <p className="fine-print">{t('crossroads.briefIntro')}</p>
      <ul className="stack stack--sm">
        {section.paths.map((p) => (
          <li key={p.letter} className="brief-trial stack stack--sm">
            <p>
              <strong>{t('crossroads.pathLabel', { letter: p.letter })}</strong>: {pathName(t, p)}
            </p>
            <p className="fine-print">{briefPathLine(t, language, p, section.stopAfterMonths)}</p>
            {p.km !== null && (
              <p className="fine-print muted">
                {p.monthlyMinutes === null
                  ? t('crossroads.travelKmOnly', { km: n(p.km) })
                  : t('crossroads.travelLine', {
                      km: n(p.km),
                      duration: durationText(language, p.monthlyMinutes),
                    })}
              </p>
            )}
            {p.closed.length > 0 && (
              <>
                <p className="fine-print">{t('crossroads.briefClosed')}</p>
                <ul className="fine-print bullets">
                  {p.closed.map((c) => (
                    <li key={c.nctId}>
                      {c.nctId}
                      {c.spans.length > 0 ? `: ${c.spans.join('; ')}` : ''}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {p.opensOn.length > 0 && (
              <>
                <p className="fine-print">{t('crossroads.briefDates')}</p>
                <ul className="fine-print bullets">
                  {p.opensOn.map((o) => (
                    <li key={o.nctId}>
                      {o.nctId}: {d(o.date)}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="fine-print muted">{t('crossroads.notAdvice')}</p>
    </section>
  );
}
