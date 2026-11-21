// The weekly Symptom Story: one printable page (on the Daily Pulse and in the Oncologist Brief).
// The patient's own PRO-CTCAE ratings, day by day; no interpretation, no diagnosis.
import { FEVER_C, usePreferences, type SymptomStory } from '../../../application';
import { formatDate, formatNumber } from '../../lib/format';

export function SymptomStoryDocument({
  story,
  heading = 'h2',
}: {
  story: SymptomStory;
  heading?: 'h2' | 'h3';
}) {
  const { t, language } = usePreferences();
  const H = heading;
  const short = (iso: string) => formatDate(language, iso, { weekday: 'short', day: 'numeric' });
  const long = (iso: string) =>
    formatDate(language, iso, { day: 'numeric', month: 'long', year: 'numeric' });
  const c = (v: number) => `${formatNumber(language, v)} °C`;
  return (
    <section className="stack stack--sm" aria-labelledby="story-title">
      <H id="story-title" className="title-lg">
        {t('pulse.story.briefTitle')}
      </H>
      <p className="muted">
        {t('pulse.story.period', { from: long(story.from), to: long(story.to) })}
      </p>
      {story.logged === 0 ? (
        <p>{t('pulse.story.empty')}</p>
      ) : (
        <>
          <ul className="bullets">
            <li>{t('pulse.story.logged', { count: story.logged })}</li>
            <li>{t('pulse.story.redDays', { count: story.red })}</li>
            <li>{t('pulse.story.amberDays', { count: story.amber })}</li>
            <li>
              {story.temperature.max === null
                ? t('pulse.story.temperatureNone')
                : t('pulse.story.temperatureMax', { value: c(story.temperature.max) })}
            </li>
            <li>{t('pulse.story.feverDays', { count: story.temperature.feverDays })}</li>
          </ul>
          {story.symptoms.length === 0 ? (
            <p>{t('pulse.story.noSymptoms')}</p>
          ) : (
            <div className="scroll-x">
              <table className="story-table">
                <thead>
                  <tr>
                    <th scope="col">{t('pulse.story.symptom')}</th>
                    {story.days.map((d) => (
                      <th key={d} scope="col">
                        {short(d)}
                      </th>
                    ))}
                    <th scope="col">{t('pulse.story.worst')}</th>
                  </tr>
                </thead>
                <tbody>
                  {story.symptoms.map((s) => (
                    <tr key={s.symptom}>
                      <th scope="row">{t(`pulse.symptoms.${s.symptom}`)}</th>
                      {s.values.map((v, i) => (
                        <td
                          key={story.days[i]}
                          className={v !== null && v >= 2 ? `story-cell--${v}` : undefined}
                        >
                          {v === null ? '·' : formatNumber(language, v)}
                        </td>
                      ))}
                      <td>{formatNumber(language, s.worst)}</td>
                    </tr>
                  ))}
                  {story.temperature.max !== null && (
                    <tr>
                      <th scope="row">{t('pulse.trends.temperature')}</th>
                      {story.temperature.values.map((v, i) => (
                        <td
                          key={story.days[i]}
                          className={
                            v !== null && Math.round(v * 10) >= FEVER_C * 10
                              ? 'story-cell--4'
                              : undefined
                          }
                        >
                          {v === null ? '·' : formatNumber(language, v)}
                        </td>
                      ))}
                      <td>{c(story.temperature.max)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <p className="fine-print muted">{t('pulse.story.footer')}</p>
    </section>
  );
}
