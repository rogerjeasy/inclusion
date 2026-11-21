// The weekly Symptom Story on its own printable page.
import { usePreferences, usePulse } from '../../application';
import { Button, ButtonLink, Icon, PageStatus } from '../components';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { SymptomStoryDocument } from '../components/pulse/SymptomStoryDocument';
import { PATHS } from '../routing/paths';

export function SymptomStoryPage() {
  const { t } = usePreferences();
  const { story, ready } = usePulse();
  if (!ready) return <PageStatus />;
  return (
    <PatientShell>
      <div className="no-print">
        <PageHeader
          eyebrow={t('pulse.eyebrow')}
          title={t('pulse.story.title')}
          lede={t('pulse.story.lede')}
        />
      </div>
      <div className="cluster cluster--sm no-print">
        <Button variant="secondary" onClick={() => window.print()}>
          <Icon name="file" />
          {t('pulse.story.print')}
        </Button>
        <ButtonLink to={PATHS.pulse} variant="ghost">
          {t('pulse.story.back')}
        </ButtonLink>
      </div>
      <div className="card print-area">
        <SymptomStoryDocument story={story} />
      </div>
    </PatientShell>
  );
}
