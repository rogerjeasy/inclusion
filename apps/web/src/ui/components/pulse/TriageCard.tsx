// Today's triage, as the deterministic engine decided it. RED always shows the clinic's after-hours
// number first; every line cites the public source it comes from. Never "you're fine".
import type { ClinicContact, MessageKey, TriageProgram, TriageResult } from '../../../application';
import { usePreferences } from '../../../application';
import { telHref } from '../../lib/format';
import { Icon } from '../Icon';

export function TriageCard({
  result,
  clinic,
  program,
}: {
  result: TriageResult;
  clinic: ClinicContact | undefined;
  program: TriageProgram;
}) {
  const { t } = usePreferences();
  const sources = new Map(program.sources.map((s) => [s.id, s]));
  const level = result.level;
  const name = clinic?.name ?? t('pulse.result.clinicFallback');
  // RED: the after-hours number, always first. AMBER: office hours if known, else after hours.
  const phone =
    level === 'RED' ? clinic?.afterHours : (clinic?.daytime ?? clinic?.afterHours ?? undefined);
  const title: MessageKey =
    level === 'RED'
      ? 'pulse.result.redTitle'
      : level === 'AMBER'
        ? 'pulse.result.amberTitle'
        : 'pulse.result.greenTitle';

  return (
    <section
      className={`card stack stack--sm pulse-result pulse-result--${level.toLowerCase()}`}
      aria-labelledby="pulse-result-title"
      role={level === 'RED' ? 'alert' : 'status'}
    >
      {level !== 'GREEN' &&
        (phone ? (
          <a className="btn btn--primary btn--lg btn--block pulse-call" href={telHref(phone)}>
            <Icon name="phone" />
            {t(level === 'RED' ? 'pulse.result.callAfterHours' : 'pulse.result.callDaytime', {
              name,
              phone,
            })}
          </a>
        ) : (
          <p className="fine-print">{t('pulse.result.noClinic')}</p>
        ))}
      <h2 id="pulse-result-title" className="title-lg pulse-result__title">
        <Icon name={level === 'GREEN' ? 'check' : 'alert'} />
        {t(title)}
      </h2>
      {level === 'GREEN' ? (
        <p>{t('pulse.result.greenBody')}</p>
      ) : (
        <ul className="stack stack--sm">
          {result.fired.map((f) => (
            <li key={f.id} className="stack stack--sm">
              <p>{t(`pulse.rule.${f.message}` as MessageKey)}</p>
              <details>
                <summary className="fine-print">{t('pulse.result.why')}</summary>
                <ul className="stack stack--sm">
                  {f.cites.map((c) => {
                    const s = sources.get(c.source);
                    return (
                      <li key={`${c.source}:${c.span}`} className="pulse-cite fine-print">
                        {t('pulse.result.source', { publisher: s?.publisher ?? '', span: c.span })}{' '}
                        {s && (
                          <a href={s.url} target="_blank" rel="noreferrer">
                            {t('pulse.result.openSource')}
                          </a>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      )}
      {level === 'RED' && <p className="fine-print">{t('pulse.result.emergency')}</p>}
      <p className="fine-print muted">
        {t('pulse.result.rulesVersion', { revision: result.revision })}
      </p>
    </section>
  );
}
