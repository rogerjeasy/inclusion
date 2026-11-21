// A narrative report, read on this device (RBC-04): the "what changed since last time" sentences
// first, copied verbatim and highlighted; the impression and comparison; every term linked to the
// glossary; the full report behind a disclosure. Nothing here is the model's own words.
import { Popover } from 'radix-ui';
import { Fragment, useMemo } from 'react';
import {
  reportSegments,
  usePreferences,
  type ReadReport,
  type ReportTerm,
} from '../../../application';
import { formatDate, formatNumber, pluralOf } from '../../lib/format';
import { Icon } from '../Icon';
import { GlossaryTermButton } from '../patient/GlossaryText';

function ReportTermButton({ term, children }: { term: ReportTerm; children: string }) {
  const { t } = usePreferences();
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className="term" aria-label={t('glossary.open', { term: children })}>
          {children}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="term-pop" sideOffset={6} collisionPadding={12}>
          <p className="term-pop__name">{t(`resultsGlossary.terms.${term}.name`)}</p>
          <p>{t(`resultsGlossary.terms.${term}.body`)}</p>
          <Popover.Arrow className="term-pop__arrow" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** A report sentence with its glossary terms tappable. */
export function ReportText({ text }: { text: string }) {
  const segments = useMemo(() => reportSegments(text), [text]);
  return (
    <>
      {segments.map((s, i) =>
        !s.term ? (
          <Fragment key={i}>{s.text}</Fragment>
        ) : 'glossary' in s.term ? (
          <GlossaryTermButton key={i} term={s.term.glossary}>
            {s.text}
          </GlossaryTermButton>
        ) : (
          <ReportTermButton key={i} term={s.term.report}>
            {s.text}
          </ReportTermButton>
        ),
      )}
    </>
  );
}

export function ReportReading({ report }: { report: ReadReport }) {
  const { t, language } = usePreferences();
  const r = report.reading;
  const changed = new Set(r.changes);
  const others = r.impression.filter((s) => !changed.has(s));
  return (
    <article className="card stack stack--sm report-reading">
      <header className="stack stack--sm">
        <div className="cluster cluster--sm">
          <h4 className="title-md">{report.title}</h4>
          <span className="capability capability--device">
            <Icon name="device" />
            <span>{t('inbox.reports.badge')}</span>
          </span>
        </div>
        <p className="fine-print">{formatDate(language, report.date, { dateStyle: 'medium' })}</p>
      </header>
      {r.method === 'NONE' ? (
        <p className="muted">{t('inbox.reports.noReading')}</p>
      ) : (
        <>
          {r.changes.length > 0 && (
            <section className="stack stack--sm" aria-label={t('inbox.reports.changedTitle')}>
              <h5 className="eyebrow">{t('inbox.reports.changedTitle')}</h5>
              <ul className="stack stack--sm">
                {r.changes.map((s) => (
                  <li key={s}>
                    <mark className="verbatim">
                      <ReportText text={s} />
                    </mark>
                  </li>
                ))}
              </ul>
              <p className="fine-print">{t('inbox.reports.changedHint')}</p>
            </section>
          )}
          {others.length > 0 && (
            <section className="stack stack--sm">
              <h5 className="eyebrow">{t('inbox.reports.impression')}</h5>
              <ul className="stack stack--sm">
                {others.map((s) => (
                  <li key={s}>
                    <blockquote className="rule-quote">
                      <ReportText text={s} />
                    </blockquote>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {r.comparison.length > 0 && (
            <section className="stack stack--sm">
              <h5 className="eyebrow">{t('inbox.reports.comparison')}</h5>
              {r.comparison.map((s) => (
                <blockquote key={s} className="rule-quote">
                  <ReportText text={s} />
                </blockquote>
              ))}
            </section>
          )}
          {r.dropped > 0 && (
            <p className="fine-print">
              {t(
                `inbox.reports.dropped${pluralOf(language, r.dropped) === 'one' ? 'One' : 'Other'}`,
                {
                  count: formatNumber(language, r.dropped),
                },
              )}
            </p>
          )}
        </>
      )}
      <details className="report-reading__full">
        <summary>{t('inbox.reports.fullReport')}</summary>
        <p className="report-reading__text">
          <ReportText text={report.text} />
        </p>
      </details>
    </article>
  );
}
