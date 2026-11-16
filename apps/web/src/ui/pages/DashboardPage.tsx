import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  SAMPLE_PATIENTS,
  usePatient,
  usePreferences,
  useSession,
  type MessageKey,
  type SampleId,
} from '../../application';
import { Alert, Button, ButtonLink, Icon, TrialListStatus } from '../components';
import { CalendarList, ImpactList } from '../components/patient/insights';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { formatNumber } from '../lib/format';
import { PATHS, trialPath } from '../routing/paths';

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
          <li key={s.id} className="card stack stack--sm">
            <span className="chip">{t('common.synthetic')}</span>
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

export function DashboardPage() {
  const { t, language } = usePreferences();
  const p = usePatient();
  const session = useSession();
  const { state, counts, insights, isDemo } = p;
  const welcome =
    session.status === 'account' && session.displayName
      ? t('dashboard.welcomeName', { name: session.displayName })
      : t('dashboard.welcome');
  const sample = state.sources.find((s) => s.kind === 'SAMPLE');
  const n = (x: number) => formatNumber(language, x);
  const possible = insights?.results.trials.filter((r) => r.group === 'POSSIBLE_MATCH').length ?? 0;
  const needs =
    insights?.results.trials.filter((r) => r.group === 'NEEDS_CONVERSATION').length ?? 0;
  const answers = p.answers.reduce((x, a) => x + a.reply.answers.length, 0);

  return (
    <PatientShell>
      <PageHeader
        eyebrow={t('home.eyebrow')}
        title={sample ? t('home.titleSample', { name: sample.label }) : welcome}
        lede={t('home.lede')}
      />

      {state.changes.length > 0 && (
        <section className="card card--accent stack stack--sm" aria-labelledby="changes-title">
          <h2 id="changes-title" className="title-lg cluster cluster--sm">
            <Icon name="door" />
            {t('home.changesTitle')}
          </h2>
          <p>{t('home.changesBody')}</p>
          <ul className="stack stack--sm">
            {state.changes.slice(0, 5).map((c) => (
              <li key={`${c.nctId}-${c.bundleVersion}`}>
                <Link to={trialPath(c.nctId)}>{p.programsById.get(c.nctId)?.title ?? c.nctId}</Link>{' '}
                <span className="muted">
                  ({c.from === 'NEW' ? t('home.changeNew') : t(`groups.${c.from}`)} →{' '}
                  {t(`groups.${c.to}`)})
                </span>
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

      {answers > 0 && (
        <Alert>
          <strong>{t('home.answersTitle')}</strong> {t('home.answersBody')}{' '}
          <Link to={PATHS.careBrief}>{t('home.reviewAnswers')}</Link>
        </Alert>
      )}

      {counts.total === 0 &&
        (isDemo ? (
          <SamplePicker />
        ) : (
          <section className="card stack stack--sm" aria-labelledby="start-title">
            <h2 id="start-title" className="title-lg">
              {t('home.startTitle')}
            </h2>
            <p className="muted">{t('home.startBody')}</p>
            <div>
              <ButtonLink to={PATHS.records} variant="primary">
                <Icon name="file" />
                {t('home.startButton')}
              </ButtonLink>
            </div>
          </section>
        ))}

      {counts.total > 0 && (
        <div className="grid dash-cards">
          <section className="card stack stack--sm" aria-labelledby="facts-card">
            <h2 id="facts-card" className="title-lg cluster cluster--sm">
              <Icon name="checklist" />
              {t('home.factsCard')}
            </h2>
            <ul className="stack stack--sm">
              <li>{t('home.factsConfirmed', { count: n(counts.confirmed) })}</li>
              {counts.toReview > 0 && (
                <li>{t('home.factsToReview', { count: n(counts.toReview) })}</li>
              )}
              {counts.conflicts > 0 && (
                <li>{t('home.factsConflicts', { count: n(counts.conflicts) })}</li>
              )}
            </ul>
            <div>
              <ButtonLink to={PATHS.facts} variant={counts.toReview > 0 ? 'primary' : 'secondary'}>
                {t('home.reviewFacts')}
              </ButtonLink>
            </div>
          </section>
          <section className="card stack stack--sm" aria-labelledby="travel-card">
            <h2 id="travel-card" className="title-lg cluster cluster--sm">
              <Icon name="map-pin" />
              {t('home.travelCard')}
            </h2>
            <p>
              {state.travel
                ? t('home.travelSet', { km: n(state.travel.radiusKm), zip: state.travel.zip })
                : t('home.travelUnset')}
            </p>
            <div>
              <ButtonLink to={`${PATHS.facts}#travel`} variant="secondary">
                {t('common.edit')}
              </ButtonLink>
            </div>
          </section>
          <section className="card stack stack--sm" aria-labelledby="results-card">
            <h2 id="results-card" className="title-lg cluster cluster--sm">
              <Icon name="flask" />
              {t('home.resultsCard')}
            </h2>
            <p>
              {insights
                ? t('home.resultsBody', { possible: n(possible), needs: n(needs) })
                : t('results.noFacts')}
            </p>
            <div>
              <ButtonLink to={PATHS.results} variant="primary">
                {state.lastScreening ? t('home.seeResults') : t('home.checkTrials')}
              </ButtonLink>
            </div>
          </section>
        </div>
      )}

      {insights && insights.impacts.length > 0 && (
        <section className="stack stack--sm" aria-labelledby="next-title">
          <h2 id="next-title" className="title-lg">
            {t('home.nextSteps')}
          </h2>
          <ImpactList impacts={insights.impacts.slice(0, 3)} />
        </section>
      )}

      {insights && insights.calendar.length > 0 && (
        <section className="stack stack--sm" aria-labelledby="soon-title">
          <h2 id="soon-title" className="title-lg">
            {t('home.comingUp')}
          </h2>
          <CalendarList entries={insights.calendar.slice(0, 3)} />
        </section>
      )}

      {counts.total > 0 && !state.airplaneOffered && (
        <section className="band stack stack--sm" aria-labelledby="airplane-title">
          <h2 id="airplane-title" className="title-lg cluster cluster--sm">
            <Icon name="plane" />
            {t('home.airplaneTitle')}
          </h2>
          <p>{t('home.airplaneBody')}</p>
          <div>
            <Button variant="accent" onClick={p.actions.markAirplaneOffered}>
              {t('home.airplaneDone')}
            </Button>
          </div>
        </section>
      )}

      {isDemo && counts.total > 0 && <SamplePicker />}
      <TrialListStatus />
      {p.programs.length > 0 && (
        <div className="cluster cluster--sm">
          <ButtonLink to={PATHS.browse} variant="secondary">
            <Icon name="search" />
            {t('browse.fromHome')}
          </ButtonLink>
          <ButtonLink to={PATHS.glossary} variant="ghost">
            <Icon name="book" />
            {t('glossary.nav')}
          </ButtonLink>
          <ButtonLink to={PATHS.profiles} variant="ghost">
            <Icon name="heart" />
            {t('profiles.cta')}
          </ButtonLink>
        </div>
      )}
    </PatientShell>
  );
}
