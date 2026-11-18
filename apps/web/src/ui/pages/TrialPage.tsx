import { useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  haversineKm,
  usePatient,
  usePreferences,
  type CriteriaProgram,
  type CriterionResult,
  type ProblemReport,
} from '../../application';
import { Alert, Button, ButtonLink, Icon } from '../components';
import { AmendmentSection } from '../components/patient/Amendment';
import { GroupPill, PageHeader, PhaseText } from '../components/patient/bits';
import { GlossaryText } from '../components/patient/GlossaryText';
import { TrialQa } from '../components/patient/TrialQa';
import { PatientShell } from '../components/patient/PatientShell';
import { BURDEN_ITEMS, burdenValue } from '../lib/burden';
import { factLabel, formatFactValue, tDynamic } from '../lib/facts';
import { formatDate, formatNumber } from '../lib/format';
import { PATHS } from '../routing/paths';

/** A plain email address: no spaces, commas, query or percent characters. */
const SAFE_EMAIL = /^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}$/;

const OUTCOME_ICON = { PASS: 'circle-check', FAIL: 'alert', OPEN: 'circle-dashed' } as const;

function Criterion({ c, program }: { c: CriterionResult; program: CriteriaProgram }) {
  const { t, language } = usePreferences();
  const { state } = usePatient();
  const [open, setOpen] = useState(false);
  const soft = c.source === 'SOFT' ? program.soft.find((q) => q.id === c.id) : undefined;
  const outcome =
    c.outcome === 'PASS'
      ? t('trial.pass')
      : c.outcome === 'FAIL'
        ? t('trial.fail')
        : t('trial.open');
  const panel = `crit-${c.id}`;
  return (
    <li className={`criterion criterion--${c.outcome.toLowerCase()}`}>
      <button
        type="button"
        className="criterion__toggle"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={`criterion__mark criterion__mark--${c.outcome.toLowerCase()}`}>
          <Icon name={OUTCOME_ICON[c.outcome]} />
          <span>{outcome}</span>
        </span>
        <span className="criterion__text">{soft ? soft.plainQuestion : c.span}</span>
        <Icon name="chevron-down" className="criterion__chevron" />
      </button>
      {open && (
        <div id={panel} className="criterion__panel stack stack--sm">
          <p className="fine-print">
            <strong>{t('trial.rule')}:</strong>
          </p>
          <blockquote className="rule-quote">
            <GlossaryText text={c.span} />
          </blockquote>
          {soft && <p className="fine-print muted">{t('trial.softLabel')}</p>}
          {c.facts.length > 0 && (
            <>
              <p className="fine-print">
                <strong>{t('trial.factsUsed')}:</strong>
              </p>
              <ul className="stack stack--sm">
                {c.facts.map((id) => {
                  const f = state.facts[id];
                  return (
                    <li key={id} className="evidence">
                      <span className="fact-row__label">{factLabel(t, id)}</span>
                      {f && f.status === 'CONFIRMED' ? (
                        <>
                          <span>{formatFactValue(t, language, id, f)}</span>
                          <span className="fine-print muted">
                            {tDynamic(t, `documents.${f.source.document}`, f.source.document)}
                            {f.source.date
                              ? `, ${formatDate(language, f.source.date, { day: 'numeric', month: 'short', year: 'numeric' })}`
                              : ''}
                          </span>
                          {f.source.quote && (
                            <blockquote className="evidence-quote">
                              <Icon name="quote" />
                              <mark>{f.source.quote}</mark>
                            </blockquote>
                          )}
                        </>
                      ) : (
                        <span className="muted">{t('trial.noFact')}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {c.unknownReasons.length > 0 && (
            <ul className="stack stack--sm">
              {c.unknownReasons.map((r) => (
                <li key={r} className="fine-print cluster cluster--sm">
                  <Icon name="info" />
                  {t(`trial.unknownReasons.${r}`)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

function ContactKit({
  program,
  site,
}: {
  program: CriteriaProgram;
  site: CriteriaProgram['sites'][number] | undefined;
}) {
  const { t, language } = usePreferences();
  const { state, actions } = usePatient();
  const confirmed = Object.values(state.facts).filter((f) => f.status === 'CONFIRMED');
  // ECO-04: a tally only (no trial ID), and only when the person opted in.
  const counted = () => actions.recordImpact('contact_tap');
  const [chosen, setChosen] = useState<string[]>(() =>
    confirmed
      .filter((f) =>
        [
          'primary_cancer',
          'stage',
          'her2_status',
          'egfr_status',
          'prior_lines_metastatic',
        ].includes(f.id),
      )
      .map((f) => f.id),
  );
  const lines = confirmed
    .filter((f) => chosen.includes(f.id))
    .map((f) => `- ${factLabel(t, f.id)}: ${formatFactValue(t, language, f.id, f)}`);
  const body = [
    t('trial.contactIntro', { id: program.nctId, title: program.title }),
    '',
    ...(lines.length > 0 ? [t('trial.contactFacts'), ...lines, ''] : []),
    t('trial.contactOutro'),
  ].join('\n');
  // Registry data is untrusted: only a plain address may become the recipient, so nothing in it
  // can add hidden recipients (?bcc=…) or headers to a message that carries the patient's facts.
  const rawEmail = site?.contact?.email?.trim();
  const email = rawEmail && SAFE_EMAIL.test(rawEmail) ? rawEmail : undefined;
  const phone = site?.contact?.phone;
  const mailto = `mailto:${email ? encodeURIComponent(email).replace('%40', '@') : ''}?subject=${encodeURIComponent(t('trial.contactSubject', { id: program.nctId }))}&body=${encodeURIComponent(body)}`;
  return (
    <section className="card stack stack--sm" aria-labelledby="contact-title">
      <h2 id="contact-title" className="title-lg cluster cluster--sm">
        <Icon name="mail" />
        {t('trial.contact')}
      </h2>
      <p className="muted">{t('trial.contactLede')}</p>
      <fieldset className="stack stack--sm">
        <legend className="visually-hidden">{t('trial.contactFacts')}</legend>
        <div className="grid set-editor__grid">
          {confirmed.map((f) => (
            <label key={f.id} className="check">
              <input
                type="checkbox"
                checked={chosen.includes(f.id)}
                onChange={(e) =>
                  setChosen((xs) =>
                    e.target.checked ? [...xs, f.id] : xs.filter((x) => x !== f.id),
                  )
                }
              />
              <span>{factLabel(t, f.id)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <pre className="message-preview">{body}</pre>
      <div className="cluster cluster--sm">
        <a className="btn btn--primary" href={mailto} onClick={counted}>
          <Icon name="mail" />
          {t('trial.contactEmail')}
        </a>
        {email && <span className="muted nct">{email}</span>}
        {phone && (
          <a
            className="btn btn--secondary"
            href={`tel:${phone.replace(/[^\d+]/g, '')}`}
            onClick={counted}
          >
            {t('trial.contactPhone', { phone })}
          </a>
        )}
      </div>
    </section>
  );
}

function ReportProblem({ nctId }: { nctId: string }) {
  const { t } = usePreferences();
  const { actions } = usePatient();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ProblemReport['category']>('RULE');
  const [comment, setComment] = useState('');
  const [status, setStatus] = useState<'idle' | 'busy' | 'sent' | 'failed'>('idle');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setStatus('busy');
    try {
      await actions.sendReport({ nctId, category, ...(comment.trim() && { comment }) });
      setStatus('sent');
    } catch {
      setStatus('failed');
    }
  };
  if (!open)
    return (
      <div>
        <Button variant="ghost" onClick={() => setOpen(true)}>
          <Icon name="alert" />
          {t('trial.report')}
        </Button>
      </div>
    );
  return (
    <form className="card stack stack--sm" onSubmit={submit}>
      <h2 className="title-lg">{t('trial.report')}</h2>
      <p className="muted">{t('trial.reportBody')}</p>
      <div className="field">
        <label className="field__label" htmlFor="report-cat">
          {t('trial.reportCategory')}
        </label>
        <select
          id="report-cat"
          className="field__input"
          value={category}
          onChange={(e) => setCategory(e.target.value as ProblemReport['category'])}
        >
          <option value="RULE">{t('trial.reportRule')}</option>
          <option value="SITE">{t('trial.reportSite')}</option>
          <option value="OTHER">{t('trial.reportOther')}</option>
        </select>
      </div>
      <div className="field">
        <label className="field__label" htmlFor="report-comment">
          {t('trial.reportComment')}
        </label>
        <textarea
          id="report-comment"
          className="field__input field__textarea"
          maxLength={500}
          rows={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </div>
      {status === 'sent' && <Alert>{t('trial.reportSent')}</Alert>}
      {status === 'failed' && <Alert tone="error">{t('trial.reportFailed')}</Alert>}
      {status !== 'sent' && (
        <div>
          <Button type="submit" busy={status === 'busy'}>
            {t('trial.reportSend')}
          </Button>
        </div>
      )}
    </form>
  );
}

export function TrialPage() {
  const { nctId = '' } = useParams();
  const { t, language } = usePreferences();
  const { programsById, insights, state, actions, now } = usePatient();
  const program = programsById.get(nctId);
  const result = insights?.results.trials.find((r) => r.nctId === nctId);
  const [note, setNote] = useState(state.trialNotes[nctId] ?? '');

  const sites = useMemo(() => {
    if (!program) return [];
    const withKm = program.sites.map((s, i) => ({
      s,
      i,
      km: state.travel ? haversineKm(state.travel.lat, state.travel.lon, s.lat, s.lon) : null,
    }));
    return withKm
      .sort(
        (a, b) =>
          Number(b.s.status === 'RECRUITING') - Number(a.s.status === 'RECRUITING') ||
          (a.km ?? 0) - (b.km ?? 0),
      )
      .slice(0, 8);
  }, [program, state.travel]);

  if (!program) {
    return (
      <PatientShell>
        <Alert tone="error">{t('trial.notFound')}</Alert>
        <div>
          <ButtonLink to={PATHS.results} variant="secondary">
            {t('trial.back')}
          </ButtonLink>
        </div>
      </PatientShell>
    );
  }

  const staleMonths = program.lastUpdated
    ? (Date.parse(now) - Date.parse(program.lastUpdated)) / (30.4 * 86_400_000)
    : 0;
  const nearest = result?.nearestSite != null ? program.sites[result.nearestSite] : sites[0]?.s;
  const criteria = result?.criteria ?? [];
  const inclusion = criteria.filter((c) => c.kind === 'INCLUSION');
  const exclusion = criteria.filter((c) => c.kind === 'EXCLUSION');
  const saved = state.saved.includes(nctId);
  const burdenByItem = new Map(program.burden.map((b) => [b.item, b]));

  return (
    <PatientShell>
      <div>
        <Link to={PATHS.results} className="cluster cluster--sm">
          ← {t('trial.back')}
        </Link>
      </div>
      <div className="cluster cluster--sm">
        {result && <GroupPill group={result.group} />}
        <span className="nct">{program.nctId}</span>
      </div>
      <PageHeader
        eyebrow={t('trial.summary')}
        title={program.title}
        lede={<GlossaryText text={program.plainSummary} />}
      />
      <p className="cluster cluster--sm">
        <Icon name="info" />
        <strong>{t('common.onlyTeam')}</strong>
      </p>
      <div className="cluster cluster--sm">
        <Button
          variant={saved ? 'secondary' : 'primary'}
          onClick={() => actions.toggleSaved(nctId)}
        >
          <Icon name="check" />
          {saved ? t('results.unsave') : t('results.save')}
        </Button>
        <a
          className="btn btn--ghost"
          href={`https://clinicaltrials.gov/study/${program.nctId}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('common.nctLink', { id: program.nctId })}
        </a>
        <ButtonLink to={PATHS.glossary} variant="ghost">
          <Icon name="book" />
          {t('glossary.nav')}
        </ButtonLink>
      </div>
      {staleMonths > 12 && program.lastUpdated && (
        <Alert>
          {t('trial.stale', {
            date: formatDate(language, program.lastUpdated, { month: 'long', year: 'numeric' }),
          })}
        </Alert>
      )}

      <AmendmentSection program={program} change={state.changes.find((c) => c.nctId === nctId)} />

      <section className="card stack stack--sm" aria-labelledby="phase-title">
        <h2 id="phase-title" className="title-lg">
          {t('trial.phase')}: <PhaseText phases={program.phase} />
        </h2>
        {program.phase.map((p) => (
          <p key={p} className="muted">
            {tDynamic(t, `phaseHelp.${p}`, '')}
          </p>
        ))}
      </section>

      <section className="card stack stack--sm" aria-labelledby="burden-title">
        <h2 id="burden-title" className="title-lg">
          {t('trial.burden')}
        </h2>
        <dl className="burden">
          {BURDEN_ITEMS.map((item) => {
            const b = burdenByItem.get(item);
            return (
              <div key={item} className="burden__item">
                <dt>{t(`burden.${item}`)}</dt>
                <dd>
                  {b ? (
                    <>
                      {burdenValue(t, b.value)}{' '}
                      <span className="fine-print muted">({t('burden.asStated')})</span>
                    </>
                  ) : (
                    <span className="muted">{t('burden.notStated')}</span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      </section>

      <TrialQa key={program.nctId} nctId={program.nctId} />

      {result && (
        <section className="stack stack--sm" aria-labelledby="check-title">
          <h2 id="check-title" className="title-lg">
            {t('trial.checklist')}
          </h2>
          <p className="muted">{t('trial.checklistLede')}</p>
          {inclusion.length > 0 && (
            <>
              <h3 className="title-md">{t('trial.inclusion')}</h3>
              <ul className="criteria">
                {inclusion.map((c) => (
                  <Criterion key={c.id} c={c} program={program} />
                ))}
              </ul>
            </>
          )}
          {exclusion.length > 0 && (
            <>
              <h3 className="title-md">{t('trial.exclusion')}</h3>
              <ul className="criteria">
                {exclusion.map((c) => (
                  <Criterion key={c.id} c={c} program={program} />
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <section className="stack stack--sm" aria-labelledby="sites-title">
        <h2 id="sites-title" className="title-lg">
          {state.travel ? t('trial.sitesNearest') : t('trial.sites')}
        </h2>
        <ul className="grid sites-grid">
          {sites.map(({ s, i, km }) => (
            <li key={i} className="card stack stack--sm">
              <strong>{s.facility}</strong>
              <span className="muted">
                {s.city}
                {s.state ? `, ${s.state}` : ''}
              </span>
              <span className="chip">{t(`trial.siteStatus.${s.status}`)}</span>
              {km !== null && (
                <span className="fine-print">
                  {t('common.km', { km: formatNumber(language, Math.round(km)) })}
                </span>
              )}
              {s.contact?.phone && (
                <a href={`tel:${s.contact.phone.replace(/[^\d+]/g, '')}`}>{s.contact.phone}</a>
              )}
            </li>
          ))}
        </ul>
      </section>

      <ContactKit program={program} site={nearest} />

      <section className="card stack stack--sm" aria-labelledby="notes-title">
        <h2 id="notes-title" className="title-lg">
          {t('trial.notes')}
        </h2>
        <label className="fine-print muted" htmlFor="trial-note">
          {t('trial.notesHint')}
        </label>
        <textarea
          id="trial-note"
          className="field__input field__textarea"
          rows={4}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => actions.setTrialNote(nctId, note)}
        />
      </section>

      <ReportProblem nctId={nctId} />
    </PatientShell>
  );
}
