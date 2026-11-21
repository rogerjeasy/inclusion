// Visit Loop (GRAND-PRIZE-STRATEGY §4 ★3): before the visit, the agenda; after it, the summary
// read on the device; in between, the proactive Door Check alert before a first dose.
import { usePatient, usePreferences, useVisitLoop } from '../../application';
import { Icon } from '../components';
import { AfterVisitCapture } from '../components/patient/AfterVisitCapture';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { AgendaCard, DoorAlertCard, VisitList } from '../components/patient/VisitLoopCards';

export function VisitsPage() {
  const { t } = usePreferences();
  return (
    <PatientShell>
      <PageHeader
        eyebrow={t('visitLoop.eyebrow')}
        title={t('visitLoop.title')}
        lede={t('visitLoop.lede')}
      />
      <VisitsBody />
    </PatientShell>
  );
}

function VisitsBody() {
  const { t } = usePreferences();
  const { next, alerts } = useVisitLoop();
  const { now } = usePatient();
  return (
    <>
      {next?.date === now && (
        <section
          className="card card--accent stack stack--sm no-print"
          aria-labelledby="today-title"
        >
          <h2 id="today-title" className="title-lg cluster cluster--sm">
            <Icon name="bell" />
            {t('visitLoop.todayTitle')}
          </h2>
          <p>{t('visitLoop.todayBody')}</p>
        </section>
      )}
      {alerts.map((a) => (
        <DoorAlertCard key={a.therapyClass} alert={a} />
      ))}
      <AgendaCard />
      <AfterVisitCapture />
      <VisitList />
    </>
  );
}
