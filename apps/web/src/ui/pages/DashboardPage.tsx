import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  SAMPLE_PATIENTS,
  usePatient,
  usePreferences,
  useSession,
  useVisitLoop,
  type MessageKey,
  type SampleId,
} from '../../application';
import { Alert, Button, ButtonLink, EmptyState, Icon, TrialListStatus } from '../components';
import { ChangeSummary } from '../components/patient/Amendment';
import { ArrivedReminders } from '../components/patient/Reminders';
import { DoorAlertCard, NextVisitCard } from '../components/patient/VisitLoopCards';
import { CalendarList, ImpactList } from '../components/patient/insights';
import { PatientShell } from '../components/patient/PatientShell';
import { PulseTodayCard, PulseTodayResult } from '../components/pulse/PulseToday';
import { NewResultsToday } from '../components/results/NewResultsToday';
import { groupCounts, journeySteps } from '../lib/dashboard';
import { formatNumber } from '../lib/format';
import { PATHS, trialPath } from '../routing/paths';
import { BreakdownCard } from './dashboard/BreakdownCard';
import { DashHero } from './dashboard/DashHero';
import { JourneyCard } from './dashboard/JourneyCard';
import { KpiCard } from './dashboard/KpiCard';
import { PrivacyCard } from './dashboard/PrivacyCard';
import { ShortcutsCard } from './dashboard/ShortcutsCard';
import { TopMatchesCard } from './dashboard/TopMatchesCard';

const SAMPLE_COPY: Record<SampleId, { title: MessageKey; body: MessageKey }> = {
  rosa: { title: 'home.sampleRosa', body: 'home.sampleRosaBody' },
  daniel: { title: 'home.sampleDaniel', body: 'home.sampleDanielBody' },
  mei: { title: 'home.sampleMei', body: 'home.sampleMeiBody' },
};

export function SamplePicker() {
  const { t } = usePreferences();
  const { actions, state } = usePatient();
  const [loading, setLoading] = useState<SampleId | null>(null);
  const navigate = useNavigate();
  const hasData = state.sources.length > 0;
  const pick = async (id: SampleId) => {
    setLoading(id);
    await actions.loadSample(id);
    setLoading(null);
    // Next step: the patient reviews and confirms the facts read from the records.
    navigate(PATHS.facts, { state: { loadedSample: id } });
  };
  return (
    <section className="stack stack--md" aria-labelledby="samples-title">
      <div className="stack stack--sm">
        <h2 id="samples-title" className="title-lg">
          {t('home.pickSample')}
        </h2>
        <p className="muted">{t('home.pickSampleBody')}</p>
        {hasData && <p className="fine-print">{t('home.replaceWarning')}</p>}
      </div>
      <ul className="grid sample-grid">
        {SAMPLE_PATIENTS.map((s) => (
          <li key={s.id} className="card feature sample-card stack stack--sm">
            <div className="cluster cluster--between">
              <span className="sample-card__avatar" aria-hidden="true">
                {s.name.charAt(0)}
              </span>
              <span className="chip">{t('common.synthetic')}</span>
            </div>
            <h3 className="title-lg">{t(SAMPLE_COPY[s.id].title)}</h3>
            <p className="muted">{t(SAMPLE_COPY[s.id].body)}</p>
            <Button variant="secondary" busy={loading === s.id} onClick={() => pick(s.id)}>
              {t('home.loadSample', { name: s.name })}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Today: the daily companion's home. The day comes first (today's check-in, new results, the next
 * visit and any door alerts), then the trial-matching summary. A demo with no patient yet starts
 * with the patient picker, since its first step is choosing one.
 */
export function DashboardPage() {
  const { t, language } = usePreferences();
  const p = usePatient();
  const session = useSession();
  const { alerts } = useVisitLoop();
  const { state, counts, insights, isDemo } = p;
  const welcome =
    session.status === 'account' && session.displayName
      ? t('dashboard.welcomeName', { name: session.displayName })
      : t('dashboard.welcome');
  const sample = state.sources.find((s) => s.kind === 'SAMPLE');
  const n = (x: number) => formatNumber(language, x);
  const groups = insights ? groupCounts(insights.results.trials) : null;
  const count = (g: string) => groups?.find((x) => x.group === g)?.count ?? 0;
  const answers = p.answers.reduce((x, a) => x + a.reply.answers.length, 0);
  const steps = journeySteps({
    sources: state.sources.length,
    facts: counts.total,
    toReview: counts.toReview,
    conflicts: counts.conflicts,
    screened: state.lastScreening !== undefined,
    shared: state.shares.length > 0,
  });
  const lastScreened = state.lastScreening
    ? new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(state.lastScreening.at),
      )
    : null;

  return (
    <PatientShell>
      <DashHero
        title={sample ? t('home.titleSample', { name: sample.label }) : welcome}
        synthetic={isDemo}
        lastScreened={lastScreened}
        steps={steps}
      />

      {counts.total === 0 && isDemo && <SamplePicker />}

      <PulseTodayResult />
      <div className="grid">
        <PulseTodayCard />
        <NewResultsToday />
        <NextVisitCard />
      </div>
      {alerts.map((a) => (
        <DoorAlertCard key={a.therapyClass} alert={a} />
      ))}
      {state.changes.length > 0 && (
        <section className="card card--accent stack stack--sm" aria-labelledby="changes-title">
          <h2 id="changes-title" className="title-lg cluster cluster--sm">
            <Icon name="door" />
            {state.changes.some((c) => (c.direction ?? 'OPENED') === 'OPENED')
              ? t('home.changesTitle')
              : t('amend.updatesTitle')}
          </h2>
          <p>{t('amend.updatesBody')}</p>
          <ul className="stack stack--sm">
            {state.changes.slice(0, 5).map((c) => (
              <li key={`${c.nctId}-${c.bundleVersion}`} className="stack stack--sm">
                <Link to={`${trialPath(c.nctId)}${c.amended ? '#amendment' : ''}`}>
                  {p.programsById.get(c.nctId)?.title ?? c.nctId}
                </Link>
                <ChangeSummary change={c} />
              </li>
            ))}
          </ul>
          <div>
            <Button variant="ghost" onClick={p.actions.dismissChanges}>
              {t('home.dismiss')}
            </Button>
          </div>
        </section>
      )}

      <ArrivedReminders />

      {answers > 0 && (
        <Alert>
          <strong>{t('home.answersTitle')}</strong> {t('home.answersBody')}{' '}
          <Link to={PATHS.careBrief}>{t('home.reviewAnswers')}</Link>
        </Alert>
      )}

      {counts.total === 0 && isDemo && <ShortcutsCard />}
      {counts.total === 0 && !isDemo && (
        <div className="dash-row">
          <EmptyState
            icon="file"
            title={t('home.startTitle')}
            body={t('home.startBody')}
            actions={[
              { to: PATHS.records, icon: 'file', label: t('home.startButton') },
              { to: PATHS.interview, icon: 'interview', label: t('shell.interview') },
            ]}
          />
          <ShortcutsCard />
        </div>
      )}

      {counts.total > 0 && (
        <>
          <ul className="kpis" aria-label={t('dash.kpiLabel')}>
            <KpiCard
              icon="circle-check"
              tone="possible"
              value={count('POSSIBLE_MATCH')}
              label={t('dash.kpiPossible')}
              note={t('dash.kpiPossibleNote')}
              to={PATHS.results}
            />
            <KpiCard
              icon="circle-dashed"
              tone="needs"
              value={count('NEEDS_CONVERSATION')}
              label={t('dash.kpiNeeds')}
              note={t('dash.kpiNeedsNote')}
              to={PATHS.careBrief}
            />
            <KpiCard
              icon="checklist"
              value={counts.confirmed}
              label={t('dash.kpiFacts')}
              note={
                counts.toReview > 0
                  ? t('dash.kpiFactsNote', { count: n(counts.toReview) })
                  : t('dash.kpiFactsDone')
              }
              to={PATHS.facts}
            />
            <KpiCard
              icon="bookmark"
              tone="dawn"
              value={state.saved.length}
              label={t('dash.kpiSaved')}
              note={t('dash.kpiSavedNote')}
              to={PATHS.compare}
            />
          </ul>

          <div className="dash-row">
            <JourneyCard steps={steps} />
            <BreakdownCard counts={groups} />
          </div>

          <div className="dash-row dash-row--wide">
            <TopMatchesCard />
            <div className="stack stack--lg">
              {insights && insights.impacts.length > 0 && (
                <section className="card widget" aria-labelledby="next-title">
                  <header className="widget__head">
                    <h2 id="next-title" className="widget__title">
                      {t('home.nextSteps')}
                    </h2>
                  </header>
                  <ImpactList impacts={insights.impacts.slice(0, 3)} />
                </section>
              )}
              {insights && insights.calendar.length > 0 && (
                <section className="card widget" aria-labelledby="soon-title">
                  <header className="widget__head">
                    <h2 id="soon-title" className="widget__title">
                      {t('home.comingUp')}
                    </h2>
                  </header>
                  <CalendarList entries={insights.calendar.slice(0, 3)} />
                </section>
              )}
              <section className="card widget" aria-labelledby="travel-card">
                <header className="widget__head">
                  <h2 id="travel-card" className="widget__title cluster cluster--sm">
                    <Icon name="map-pin" />
                    {t('home.travelCard')}
                  </h2>
                  <Link to={`${PATHS.facts}#travel`} className="widget__more">
                    {t('common.edit')}
                    <Icon name="arrow-right" className="icon--end" />
                  </Link>
                </header>
                <p>
                  {state.travel
                    ? t('home.travelSet', { km: n(state.travel.radiusKm), zip: state.travel.zip })
                    : t('home.travelUnset')}
                </p>
              </section>
            </div>
          </div>

          <div className="dash-row">
            <PrivacyCard />
            <ShortcutsCard />
          </div>
        </>
      )}

      {counts.total > 0 && !state.airplaneOffered && (
        <section className="band stack stack--sm" aria-labelledby="airplane-title">
          <h2 id="airplane-title" className="title-lg cluster cluster--sm">
            <Icon name="plane" />
            {t('home.airplaneTitle')}
          </h2>
          <p>{t('home.airplaneBody')}</p>
          <div className="cluster cluster--sm">
            <ButtonLink to={`${PATHS.privacy}#air-title`} variant="accent">
              {t('airplane.start')}
            </ButtonLink>
            <Button variant="ghost" onClick={p.actions.markAirplaneOffered}>
              {t('home.airplaneDone')}
            </Button>
          </div>
        </section>
      )}

      {isDemo && counts.total > 0 && <SamplePicker />}
      <TrialListStatus />
    </PatientShell>
  );
}
