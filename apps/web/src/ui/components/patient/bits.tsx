// Small shared pieces of the patient screens.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  usePatient,
  usePreferences,
  type CriteriaProgram,
  type Group,
  type TrialResult,
} from '../../../application';
import { formatDate, formatNumber, pluralOf } from '../../lib/format';
import { tDynamic } from '../../lib/facts';
import { trialPath } from '../../routing/paths';
import { Icon, type IconName } from '../Icon';

const GROUP_ICON: Record<Group, IconName> = {
  POSSIBLE_MATCH: 'circle-check',
  NEEDS_CONVERSATION: 'circle-dashed',
  NOT_A_MATCH: 'alert',
};

/** Status is never shown by colour alone: icon + words. */
export function GroupPill({ group }: { group: Group }) {
  const { t } = usePreferences();
  const tone =
    group === 'POSSIBLE_MATCH' ? 'possible' : group === 'NEEDS_CONVERSATION' ? 'unknown' : 'later';
  return (
    <span className={`match-pill match-pill--${tone}`}>
      <Icon name={GROUP_ICON[group]} />
      {t(`groups.${group}`)}
    </span>
  );
}

export function PhaseText({ phases }: { phases: readonly string[] }) {
  const { t } = usePreferences();
  if (phases.length === 0) return null;
  return <span>{phases.map((p) => tDynamic(t, `phases.${p}`, p)).join(' / ')}</span>;
}

export function Distance({ km }: { km: number | null }) {
  const { t, language } = usePreferences();
  return (
    <span className="cluster cluster--sm muted">
      <Icon name="map-pin" />
      {km === null
        ? t('common.noLocation')
        : t('common.km', { km: formatNumber(language, Math.round(km)) })}
    </span>
  );
}

/** One trial in a results list. */
export function TrialRow({ result, program }: { result: TrialResult; program: CriteriaProgram }) {
  const { t, language } = usePreferences();
  const { state } = usePatient();
  const open = result.openKey.length + result.openOther.length;
  const saved = state.saved.includes(result.nctId);
  return (
    <li className="trial-row card">
      <div className="stack stack--sm">
        <div className="cluster cluster--between">
          <GroupPill group={result.group} />
          <span className="nct">{result.nctId}</span>
        </div>
        <h3 className="trial-row__title">
          <Link to={trialPath(result.nctId)}>{program.title}</Link>
        </h3>
        <p className="muted trial-row__summary">{program.plainSummary}</p>
        <div className="cluster cluster--sm trial-row__meta">
          <PhaseText phases={program.phase} />
          <Distance km={result.distanceKm} />
          {result.group !== 'NOT_A_MATCH' && open > 0 && (
            <span className="cluster cluster--sm">
              <Icon name="circle-dashed" />
              {t(pluralOf(language, open) === 'one' ? 'results.openOne' : 'results.openOther', {
                count: formatNumber(language, open),
              })}
            </span>
          )}
          {result.notYetChecked && result.group !== 'NOT_A_MATCH' && (
            <span className="chip">{t('results.notChecked')}</span>
          )}
          {saved && (
            <span className="chip">
              <Icon name="check" />
              {t('results.saved')}
            </span>
          )}
          {program.diff?.changedOn && (
            <span className="chip">
              <Icon name="door" />
              {t('amend.chip', {
                date: formatDate(language, program.diff.changedOn, {
                  day: 'numeric',
                  month: 'short',
                }),
              })}
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

export function PageHeader({
  eyebrow,
  title,
  lede,
}: {
  eyebrow: string;
  title: string;
  lede?: ReactNode;
}) {
  return (
    <header className="stack stack--sm">
      <span className="eyebrow">{eyebrow}</span>
      <h1 className="title-xl">{title}</h1>
      {lede && <p className="lede">{lede}</p>}
    </header>
  );
}
