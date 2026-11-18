// One trial, with no session (TRI-09): the plain summary, phase, Burden Profile and sites from the
// public trial list on this device. Checking it against your own facts needs the workspace (an
// account or the demo), because facts never leave the device.
import { Link, useParams } from 'react-router-dom';
import { usePreferences, useTrialPrograms, useTrials } from '../../application';
import { Alert, AppShell, Icon, PageStatus } from '../components';
import { PageHeader } from '../components/patient/bits';
import { GlossaryText } from '../components/patient/GlossaryText';
import { BurdenCard, PhaseCard, SiteCards, sortSites } from '../components/patient/TrialFacts';
import { PATHS } from '../routing/paths';
import { TryWithYourFacts } from './BrowsePage';

export function PublicTrialPage() {
  const { nctId = '' } = useParams();
  const { t } = usePreferences();
  const trials = useTrials();
  const program = useTrialPrograms().find((p) => p.nctId === nctId);

  if (trials.status === 'loading' || (trials.status === 'ready' && !program && nctId === ''))
    return <PageStatus />;
  return (
    <AppShell variant="site">
      <div className="stack stack--lg page">
        <div>
          <Link to={PATHS.exploreTrials} className="cluster cluster--sm">
            ← {t('publicBrowse.back')}
          </Link>
        </div>
        {!program ? (
          <Alert tone="error">{t('trial.notFound')}</Alert>
        ) : (
          <>
            <span className="nct">{program.nctId}</span>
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
              <a
                className="btn btn--ghost"
                href={`https://clinicaltrials.gov/study/${program.nctId}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('common.nctLink', { id: program.nctId })}
              </a>
            </div>
            <TryWithYourFacts />
            <PhaseCard program={program} />
            <BurdenCard program={program} />
            <SiteCards sites={sortSites(program, null)} nearest={false} />
          </>
        )}
      </div>
    </AppShell>
  );
}
