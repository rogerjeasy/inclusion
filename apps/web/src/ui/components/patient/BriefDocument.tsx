// The Oncologist Brief (CARE-01) as a printable page. Used on the patient's Brief screen and, after
// decryption, in the clinician's viewer.
import {
  usePreferences,
  type Brief,
  type Language,
  type BriefQuestion,
  type Translate,
} from '../../../application';
import { briefSourceLabel, factLabel, formatFactValue, tDynamic } from '../../lib/facts';
import { formatDate, formatNumber, pluralOf } from '../../lib/format';
import { enumLabel } from '../../lib/facts';
import { criteriaLine } from '../../lib/briefPdf';
import { KeepDoorsOpenSection } from '../crossroads/KeepDoorsOpenSection';
import { AgendaList } from './AgendaList';
import { SymptomStoryDocument } from '../pulse/SymptomStoryDocument';

/** Why a question is on the list: the trials it would settle, or that the records disagree. */
export function questionNote(t: Translate, language: Language, q: BriefQuestion): string {
  if (q.disputed) return t('briefPlus.questionDisputed');
  const count = q.settles > 0 ? q.settles : (q.openIn ?? 0);
  const one = pluralOf(language, count) === 'one';
  const n = formatNumber(language, count);
  return q.settles > 0
    ? t(one ? 'brief.questionSettlesOne' : 'brief.questionSettlesOther', { count: n })
    : t(one ? 'brief.questionOpenInOne' : 'brief.questionOpenInOther', { count: n });
}

export function BriefDocument({ brief }: { brief: Brief }) {
  const { t, language } = usePreferences();
  const n = (x: number) => formatNumber(language, x);
  return (
    <article className="brief-doc stack stack--md" aria-labelledby="brief-doc-title">
      <header className="stack stack--sm">
        <h2 id="brief-doc-title" className="title-lg">
          {t('brief.briefTitle')}
        </h2>
        <p className="fine-print muted">
          {t('brief.briefFor', {
            date: formatDate(language, brief.createdAt, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            }),
          })}
        </p>
      </header>
      <section className="stack stack--sm">
        <h3 className="title-md">{t('brief.briefFacts')}</h3>
        <div className="scroll-x">
          <table className="brief-table">
            <tbody>
              {brief.facts.map((f) => (
                <tr key={f.id}>
                  <th scope="row">{factLabel(t, f.id)}</th>
                  <td>{formatFactValue(t, language, f.id, f)}</td>
                  <td className="muted">{briefSourceLabel(t, f.source)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {(brief.agenda?.length ?? 0) > 0 && (
        <section className="stack stack--sm" aria-label={t('visitLoop.briefAgendaTitle')}>
          <h3 className="title-md">{t('visitLoop.briefAgendaTitle')}</h3>
          {brief.visitDate !== undefined && (
            <p className="fine-print muted">
              {t('visitLoop.briefVisitOn', {
                date: formatDate(language, brief.visitDate, {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                }),
              })}
            </p>
          )}
          <AgendaList items={brief.agenda ?? []} />
        </section>
      )}
      {brief.questions.length > 0 && (
        <section className="stack stack--sm">
          <h3 className="title-md">{t('brief.questions')}</h3>
          <ol className="numbered">
            {brief.questions.map((q) => (
              <li key={q.fact}>
                {t('brief.question', { fact: factLabel(t, q.fact) })}{' '}
                <span className="muted">{questionNote(t, language, q)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {(brief.disputes?.length ?? 0) > 0 && (
        <section className="stack stack--sm">
          <h3 className="title-md">{t('briefPlus.disputesTitle')}</h3>
          <ul className="stack stack--sm">
            {brief.disputes?.map((d) => (
              <li key={d.fact} className="brief-trial">
                <p>
                  <strong>{factLabel(t, d.fact)}</strong>
                  {d.current !== undefined &&
                    ` · ${t('briefPlus.disputeCurrent', {
                      value: formatFactValue(t, language, d.fact, { value: d.current }),
                    })}`}
                </p>
                <ul className="fine-print bullets">
                  {d.values.map((v, i) => (
                    <li key={i}>
                      {formatFactValue(t, language, d.fact, { value: v.value })} (
                      {briefSourceLabel(t, v.source)}
                      {v.date
                        ? `, ${formatDate(language, v.date, { day: 'numeric', month: 'short', year: 'numeric' })}`
                        : ''}
                      )
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}
      {brief.trials.length > 0 && (
        <section className="stack stack--sm">
          <h3 className="title-md">{t('brief.briefTrials')}</h3>
          <ul className="stack stack--sm">
            {brief.trials.map((tr) => (
              <li key={tr.nctId} className="brief-trial">
                <p>
                  <strong>{tr.nctId}</strong> · {t(`groups.${tr.group}`)} ·{' '}
                  {tr.phase.map((p) => tDynamic(t, `phases.${p}`, p)).join('/')}
                  {tr.distanceKm !== null &&
                    ` · ${t('common.km', { km: n(Math.round(tr.distanceKm)) })}`}
                </p>
                <p>{tr.title}</p>
                {tr.criteria && (
                  <p className="fine-print">{criteriaLine(t, language, tr.criteria)}</p>
                )}
                {tr.site && !tr.nearby && (
                  <p className="fine-print muted">
                    {tr.site.facility}, {tr.site.city}
                    {tr.site.state ? `, ${tr.site.state}` : ''}
                    {tr.site.phone ? ` · ${tr.site.phone}` : ''}
                  </p>
                )}
                {tr.nearby && tr.nearby.length > 0 && (
                  <>
                    <p className="fine-print">{t('briefPlus.nearby')}</p>
                    <ul className="fine-print bullets">
                      {tr.nearby.map((s, i) => (
                        <li key={i}>
                          {s.facility}, {s.city}
                          {s.state ? `, ${s.state}` : ''}
                          {s.km !== null ? ` · ${t('common.km', { km: n(s.km) })}` : ''}
                          {s.phone ? ` · ${s.phone}` : ''}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {tr.open.length > 0 && (
                  <>
                    <p className="fine-print">{t('brief.briefOpen')}</p>
                    <ul className="fine-print bullets">
                      {tr.open.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {brief.calendar.length > 0 && (
        <section className="stack stack--sm">
          <h3 className="title-md">{t('brief.briefCalendar')}</h3>
          <ul className="bullets">
            {brief.calendar.map((c) => (
              <li key={c.nctId}>
                {c.nctId}:{' '}
                {t('calendar.entry', {
                  date: formatDate(language, c.date, {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  }),
                })}
              </li>
            ))}
          </ul>
        </section>
      )}
      {brief.doorChecks.length > 0 && (
        <section className="stack stack--sm">
          <h3 className="title-md">{t('brief.briefDoor')}</h3>
          <ul className="bullets">
            {brief.doorChecks.map((d) => (
              <li key={d.therapyClass}>
                {t('brief.briefDoorLine', {
                  drug: d.label === d.therapyClass ? enumLabel(t, d.label) : d.label,
                  closes: n(d.closes.length),
                  opens: n(d.opens.length),
                })}
              </li>
            ))}
          </ul>
        </section>
      )}
      {brief.crossroads && <KeepDoorsOpenSection section={brief.crossroads} />}
      {brief.symptomStory && <SymptomStoryDocument story={brief.symptomStory} heading="h3" />}
      <p className="fine-print muted">{t('brief.briefDisclaimer')}</p>
    </article>
  );
}
