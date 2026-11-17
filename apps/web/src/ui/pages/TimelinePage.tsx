import { useState } from 'react';
import {
  countLines,
  mergeWithNext,
  setSetting,
  splitCourse,
  usePatient,
  usePreferences,
  type Setting,
  type Timeline,
} from '../../application';
import { Button, EmptyState, Icon } from '../components';
import { PATHS } from '../routing/paths';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { enumLabel } from '../lib/facts';
import { formatDate, formatNumber } from '../lib/format';

const SETTINGS: readonly Setting[] = ['METASTATIC', 'EARLY', 'UNCERTAIN'];

export function TimelinePage() {
  const { t, language } = usePreferences();
  const { state, actions } = usePatient();
  const [draft, setDraft] = useState<Timeline | null>(state.timeline ?? null);
  const [saved, setSaved] = useState(false);
  const d = (iso: string) => formatDate(language, iso, { month: 'short', year: 'numeric' });
  const edit = (next: Timeline) => {
    setSaved(false);
    setDraft(next);
  };
  let line = 0;

  return (
    <PatientShell>
      <PageHeader
        eyebrow={t('timeline.eyebrow')}
        title={t('timeline.title')}
        lede={t('timeline.lede')}
      />
      {!draft || draft.regimens.length === 0 ? (
        <EmptyState
          icon="route"
          title={t('empty.timelineTitle')}
          body={t('empty.timelineBody')}
          actions={[
            { to: PATHS.records, icon: 'file', label: t('facts.addRecords') },
            { to: PATHS.facts, icon: 'checklist', label: t('appNav.facts') },
          ]}
        />
      ) : (
        <>
          <ol className="timeline">
            {draft.regimens.map((r, i) => {
              const isLine = r.setting === 'METASTATIC';
              if (isLine) line += 1;
              return (
                <li
                  key={r.id}
                  className={`timeline__item timeline__item--${r.setting.toLowerCase()}`}
                >
                  <div className="card stack stack--sm">
                    <div className="cluster cluster--between">
                      <strong>
                        {isLine
                          ? t('timeline.line', { n: formatNumber(language, line) })
                          : r.setting === 'EARLY'
                            ? t('timeline.early')
                            : t('timeline.uncertain')}
                      </strong>
                      <span className="muted">
                        {t('timeline.range', {
                          start: d(r.start),
                          end: r.end ? d(r.end) : t('timeline.ongoing'),
                        })}
                      </span>
                    </div>
                    <ul className="stack stack--sm">
                      {r.courses.map((c, k) => (
                        <li key={`${c.label}-${k}`} className="cluster cluster--between">
                          <span>
                            {c.label}{' '}
                            <span className="fine-print muted">
                              ({c.drug.classes.map((x) => enumLabel(t, x))[0]})
                            </span>
                          </span>
                          {r.courses.length > 1 && (
                            <Button variant="ghost" onClick={() => edit(splitCourse(draft, i, k))}>
                              {t('timeline.split')}
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                    {r.uncertain && (
                      <p className="fine-print cluster cluster--sm">
                        <Icon name="info" />
                        {t('timeline.overlap')}
                      </p>
                    )}
                    <fieldset className="segmented">
                      <legend className="field__label">{t('timeline.setting')}</legend>
                      <div className="segmented__options">
                        {SETTINGS.map((s) => (
                          <label key={s} className="segmented__option">
                            <input
                              type="radio"
                              name={`setting-${r.id}`}
                              checked={r.setting === s}
                              onChange={() => edit(setSetting(draft, i, s))}
                            />
                            <span>
                              {t(
                                s === 'METASTATIC'
                                  ? 'timeline.settingMetastatic'
                                  : s === 'EARLY'
                                    ? 'timeline.settingEarly'
                                    : 'timeline.settingUncertain',
                              )}
                            </span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    {i < draft.regimens.length - 1 && (
                      <div>
                        <Button variant="ghost" onClick={() => edit(mergeWithNext(draft, i))}>
                          {t('timeline.merge')}
                        </Button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="title-md">
            {countLines(draft.regimens) === null
              ? t('timeline.countUnknown')
              : t('timeline.count', {
                  count: formatNumber(language, countLines(draft.regimens) ?? 0),
                })}
          </p>
          <div className="cluster cluster--sm">
            <Button
              onClick={() => {
                actions.applyTimeline(draft);
                setSaved(true);
              }}
            >
              <Icon name="check" />
              {t('timeline.confirm')}
            </Button>
            {saved && <span role="status">{t('timeline.confirmed')}</span>}
          </div>
        </>
      )}
    </PatientShell>
  );
}
