import { useState } from 'react';
import { Link } from 'react-router-dom';
import { groupFamilies, usePatient, usePreferences, type TrialResult } from '../../application';
import { Alert, Button, ButtonLink, EmptyState, Icon } from '../components';
import { CalendarList, ImpactList, NearMissList } from '../components/patient/insights';
import { GroupPill, PageHeader, TrialRow } from '../components/patient/bits';
import { FamilyRow } from '../components/patient/FamilyRow';
import { ReminderOptions } from '../components/patient/Reminders';
import { GlossaryText } from '../components/patient/GlossaryText';
import { PatientShell } from '../components/patient/PatientShell';
import { useScrollToHash } from '../hooks/useScrollToHash';
import { formatDate, formatNumber, pluralOf } from '../lib/format';
import { comparePath, PATHS, trialPath } from '../routing/paths';

function ScreeningPanel() {
  const { t, language } = usePreferences();
  const { screening, actions, state, programs, counts, isDemo, insights } = usePatient();
  const rechecked = insights?.rechecked;
  const n = (x: number) => formatNumber(language, x);
  const e = screening.event;
  const progress = e?.phase === 'JUDGE' ? Math.round((e.done / Math.max(1, e.total)) * 100) : null;
  const canRun = programs.length > 0 && counts.confirmed > 0;

  return (
    <section
      className="card stack stack--sm"
      aria-labelledby="screen-title"
      aria-busy={screening.running}
    >
      <div className="cluster cluster--between">
        <h2 id="screen-title" className="title-lg cluster cluster--sm">
          <Icon name="activity" />
          {screening.running
            ? t('common.loading')
            : state.lastScreening
              ? t('results.rerun')
              : t('results.run')}
        </h2>
        {screening.running ? (
          <Button variant="secondary" onClick={actions.cancelScreening}>
            {t('results.cancel')}
          </Button>
        ) : (
          <Button size="lg" disabled={!canRun} onClick={() => void actions.runScreening()}>
            {state.lastScreening ? t('results.rerun') : t('results.run')}
          </Button>
        )}
      </div>
      {programs.length === 0 && <p className="muted">{t('results.noTrials')}</p>}
      {programs.length > 0 &&
        counts.confirmed === 0 &&
        (counts.total > 0 ? (
          <EmptyState
            bare
            icon="checklist"
            title={t('empty.resultsReviewTitle')}
            body={t('empty.resultsReviewBody')}
            actions={[{ to: PATHS.facts, icon: 'checklist', label: t('empty.reviewFacts') }]}
          />
        ) : (
          <EmptyState
            bare
            icon="flask"
            title={t('empty.resultsTitle')}
            body={t('empty.resultsBody')}
            actions={[
              { to: PATHS.records, icon: 'file', label: t('facts.addRecords') },
              { to: PATHS.interview, icon: 'interview', label: t('shell.interview') },
            ]}
          />
        ))}
      <div aria-live="polite" className="stack stack--sm">
        {e?.phase === 'RULES' && (
          <p>
            {t('results.progressRules', {
              trials: t(
                pluralOf(language, e.trials) === 'one'
                  ? 'results.progressRulesTrialsOne'
                  : 'results.progressRulesTrialsOther',
                { count: n(e.trials) },
              ),
              shortlisted: t(
                pluralOf(language, e.shortlisted) === 'one'
                  ? 'results.progressRulesShortlistedOne'
                  : 'results.progressRulesShortlistedOther',
                { count: n(e.shortlisted) },
              ),
            })}
          </p>
        )}
        {e?.phase === 'JUDGE' && (
          <>
            <p>
              {t(e.source === 'IN_CLOUD' ? 'results.progressJudgeCloud' : 'results.progressJudge', {
                done: n(e.done),
                total: n(e.total),
              })}
            </p>
            <progress className="progress" max={100} value={progress ?? 0}>
              {progress}%
            </progress>
          </>
        )}
        {e?.phase === 'DONE' && isDemo && (e.stats.prepared ?? 0) > 0 && (
          <p>
            {t('results.demoSummary', {
              trials: t(
                pluralOf(language, e.stats.trials) === 'one'
                  ? 'results.checkedTrialsOne'
                  : 'results.checkedTrialsOther',
                { count: n(e.stats.trials) },
              ),
              prepared: t(
                pluralOf(language, e.stats.prepared ?? 0) === 'one'
                  ? 'results.demoPreparedOne'
                  : 'results.demoPreparedOther',
                { count: n(e.stats.prepared ?? 0) },
              ),
              onDevice: n(e.stats.judgedOnDevice),
            })}
          </p>
        )}
        {e?.phase === 'DONE' && isDemo && (e.stats.prepared ?? 0) === 0 && (
          <Alert>{t(e.stats.packMissing ? 'results.demoPackMissing' : 'results.demoNoPack')}</Alert>
        )}
        {e?.phase === 'DONE' && !isDemo && (
          <p>
            {t('results.doneSummary', {
              trials: t(
                pluralOf(language, e.stats.trials) === 'one'
                  ? 'results.checkedTrialsOne'
                  : 'results.checkedTrialsOther',
                { count: n(e.stats.trials) },
              ),
              onDevice: t(
                pluralOf(language, e.stats.judgedOnDevice) === 'one'
                  ? 'results.doneOnDeviceOne'
                  : 'results.doneOnDeviceOther',
                { count: n(e.stats.judgedOnDevice) },
              ),
              inCloud: n(e.stats.judgedInCloud),
              unknown: t(
                pluralOf(language, e.stats.unknown) === 'one'
                  ? 'results.doneUnknownOne'
                  : 'results.doneUnknownOther',
                { count: n(e.stats.unknown) },
              ),
            })}
          </p>
        )}
        {e?.phase === 'DONE' && e.stats.rulesOnly && (
          <Alert>
            {t(
              isDemo && (e.stats.prepared ?? 0) > 0
                ? 'results.rulesOnlyPrepared'
                : 'results.rulesOnly',
            )}
          </Alert>
        )}
      </div>
      {rechecked && !rechecked.full && !screening.running && (
        <p className="fine-print muted" aria-live="polite">
          {t('recheck.partial', { count: n(rechecked.count), total: n(rechecked.total) })}
        </p>
      )}
      {state.lastScreening && !screening.running && (
        <p className="fine-print muted">
          {t('results.lastRun', {
            date: formatDate(language, state.lastScreening.at, {
              day: 'numeric',
              month: 'long',
              hour: 'numeric',
              minute: '2-digit',
            }),
          })}
        </p>
      )}
    </section>
  );
}

function GroupSection({
  group,
  results,
}: {
  group: TrialResult['group'];
  results: readonly TrialResult[];
}) {
  const { t } = usePreferences();
  const { programsById } = usePatient();
  if (results.length === 0) return null;
  return (
    <section className="stack stack--sm" aria-labelledby={`g-${group}`}>
      <div className="stack stack--sm">
        <h2 id={`g-${group}`} className="title-lg cluster cluster--sm">
          <GroupPill group={group} />
          <span className="muted">({results.length})</span>
        </h2>
        <p className="muted">{t(`groupHelp.${group}`)}</p>
      </div>
      <ul className="stack stack--sm">
        {groupFamilies(results, (r) => programsById.get(r.nctId)?.family).map((row) => {
          const rowOf = (r: TrialResult) => {
            const p = programsById.get(r.nctId);
            return p ? <TrialRow key={r.nctId} result={r} program={p} /> : null;
          };
          if (row.kind === 'single') return rowOf(row.item);
          return (
            <FamilyRow
              key={row.family.id}
              family={row.family}
              count={row.items.length}
              badge={<GroupPill group={group} />}
            >
              {row.items.map(rowOf)}
            </FamilyRow>
          );
        })}
      </ul>
    </section>
  );
}

export function ResultsPage() {
  const { t, language } = usePreferences();
  const { insights, programsById, state } = usePatient();
  const [showNot, setShowNot] = useState(false);
  const [showWhy, setShowWhy] = useState(false);
  const n = (x: number) => formatNumber(language, x);
  useScrollToHash();

  const trials = insights?.results.trials ?? [];
  const possible = trials.filter((r) => r.group === 'POSSIBLE_MATCH');
  const needs = trials.filter((r) => r.group === 'NEEDS_CONVERSATION');
  const notMatch = trials.filter((r) => r.group === 'NOT_A_MATCH');
  const outOfArea =
    insights?.results.excluded.filter((x) => x.reason !== 'OUT_OF_SCOPE').length ?? 0;

  return (
    <PatientShell>
      <PageHeader
        eyebrow={t('results.eyebrow')}
        title={t('results.title')}
        lede={t('results.lede')}
      />
      <p className="cluster cluster--sm">
        <Icon name="info" />
        <strong>{t('common.onlyTeam')}</strong>
      </p>
      <ScreeningPanel />

      {insights && (
        <>
          {insights.impacts.length > 0 && (
            <section className="stack stack--sm" aria-labelledby="impact-title">
              <h2 id="impact-title" className="title-lg">
                {t('impact.title')}
              </h2>
              <p className="muted">{t('impact.lede')}</p>
              <ImpactList impacts={insights.impacts.slice(0, 5)} />
              <div>
                <ButtonLink to={PATHS.careBrief} variant="secondary">
                  <Icon name="stethoscope" />
                  {t('impact.askTeam')}
                </ButtonLink>
              </div>
            </section>
          )}

          {possible.length === 0 && (
            <section className="card stack stack--sm" aria-labelledby="empty-title">
              <h2 id="empty-title" className="title-lg">
                {t('results.emptyTitle')}
              </h2>
              <p>{t('results.emptyBody')}</p>
              {/* UX-06: every next step is a real place to go. */}
              <ul className="checklist">
                <li>
                  <Icon name="map-pin" />
                  <Link to={`${PATHS.facts}#travel`}>{t('results.emptyRadius')}</Link>
                </li>
                <li>
                  <Icon name="checklist" />
                  <Link to={`${PATHS.careBrief}#q-title`}>{t('results.emptyFacts')}</Link>
                </li>
                <li>
                  <Icon name="calendar" />
                  <Link
                    to={
                      insights.calendar.length > 0
                        ? `${PATHS.results}#cal-title`
                        : insights.nearMisses.length > 0
                          ? `${PATHS.results}#near-title`
                          : PATHS.browse
                    }
                  >
                    {t('results.emptyCalendar')}
                  </Link>
                </li>
                <li>
                  <Icon name="heart" />
                  <Link to={`${PATHS.careBrief}#share-title`}>{t('results.emptyTeam')}</Link>
                </li>
              </ul>
            </section>
          )}

          <GroupSection group="POSSIBLE_MATCH" results={possible} />
          <GroupSection group="NEEDS_CONVERSATION" results={needs} />

          {possible.length + needs.length >= 2 && (
            <div>
              <ButtonLink
                to={comparePath([...possible, ...needs].slice(0, 3).map((r) => r.nctId))}
                variant="secondary"
              >
                <Icon name="columns" />
                {t('compare.open')}
              </ButtonLink>
            </div>
          )}

          <div className="stack stack--sm">
            <Button variant="ghost" aria-expanded={showWhy} onClick={() => setShowWhy((s) => !s)}>
              <Icon name="info" />
              {t('results.whyOrder')}
            </Button>
            {showWhy && <p className="muted">{t('results.whyOrderBody')}</p>}
          </div>

          {insights.calendar.length > 0 && (
            <section className="stack stack--sm" aria-labelledby="cal-title">
              <h2 id="cal-title" className="title-lg">
                {t('calendar.title')}
              </h2>
              <p className="muted">{t('calendar.lede')}</p>
              <CalendarList entries={insights.calendar} />
              <ReminderOptions />
            </section>
          )}

          {insights.nearMisses.length > 0 && (
            <section className="stack stack--sm" aria-labelledby="near-title">
              <h2 id="near-title" className="title-lg">
                {t('results.nearMisses')}
              </h2>
              <p className="muted">{t('results.nearMissesBody')}</p>
              <NearMissList items={insights.nearMisses} />
            </section>
          )}

          {notMatch.length > 0 && (
            <section className="stack stack--sm" aria-labelledby="not-title">
              <h2 id="not-title" className="visually-hidden">
                {t('groups.NOT_A_MATCH')}
              </h2>
              <div>
                <Button
                  variant="secondary"
                  aria-expanded={showNot}
                  onClick={() => setShowNot((s) => !s)}
                >
                  {showNot
                    ? t('results.hideNotMatch')
                    : t(
                        pluralOf(language, notMatch.length) === 'one'
                          ? 'results.showNotMatchOne'
                          : 'results.showNotMatchOther',
                        { count: n(notMatch.length) },
                      )}
                </Button>
              </div>
              {showNot && (
                <ul className="stack stack--sm">
                  {notMatch.map((r) => {
                    const p = programsById.get(r.nctId);
                    if (!p) return null;
                    const reasons = p.hard
                      .filter((h) => r.reasons.includes(h.id))
                      .map((h) => h.span);
                    const softReasons = p.soft
                      .filter((q) => r.reasons.includes(q.id))
                      .map((q) => q.span);
                    return (
                      <li key={r.nctId} className="card stack stack--sm">
                        <div className="cluster cluster--between">
                          <GroupPill group={r.group} />
                          <span className="nct">{r.nctId}</span>
                        </div>
                        <Link to={trialPath(r.nctId)}>{p.title}</Link>
                        <p className="fine-print">
                          <strong>{t('results.reasons')}:</strong>
                        </p>
                        <ul className="stack stack--sm">
                          {[...reasons, ...softReasons].slice(0, 3).map((s, i) => (
                            <li key={i}>
                              <blockquote className="rule-quote">
                                <GlossaryText text={s} />
                              </blockquote>
                            </li>
                          ))}
                        </ul>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
          {outOfArea > 0 && state.travel && (
            <p className="fine-print muted">
              {t(
                pluralOf(language, outOfArea) === 'one'
                  ? 'results.excludedOne'
                  : 'results.excludedOther',
                {
                  count: n(outOfArea),
                },
              )}
            </p>
          )}
        </>
      )}
    </PatientShell>
  );
}
