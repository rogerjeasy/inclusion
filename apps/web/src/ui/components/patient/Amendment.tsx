// Amendment Watch (TRI-06) as the person sees it: what a study changed (each rule before and
// after, its sites) and whether that changed their own group. Deterministic: the diff comes in
// the public trial list; the groups were computed on this device.
import {
  isAmended,
  usePreferences,
  type CriteriaProgram,
  type RuleChange,
  type WatchChange,
} from '../../../application';
import { formatDate, formatNumber, pluralOf } from '../../lib/format';
import { Icon } from '../Icon';
import { GlossaryText } from './GlossaryText';

const longDate = { day: 'numeric', month: 'long', year: 'numeric' } as const;

/** "Not a match → Possible match", or that the group stayed the same. */
export function GroupChangeText({ change }: { change: WatchChange }) {
  const { t } = usePreferences();
  if (change.from === change.to) return <>{t('amend.groupSame')}</>;
  return (
    <>
      {t('amend.groupChanged', {
        from: change.from === 'NEW' ? t('home.changeNew') : t(`groups.${change.from}`),
        to: t(`groups.${change.to}`),
      })}
    </>
  );
}

/** One line of the dashboard's update card: the date it changed, sites, and the group move. */
export function ChangeSummary({ change }: { change: WatchChange }) {
  const { t, language } = usePreferences();
  const sites = change.sitesChanged ?? 0;
  return (
    <span className="muted">
      {change.amended &&
        (change.changedOn
          ? t('amend.changedOn', { date: formatDate(language, change.changedOn, longDate) })
          : t('amend.changed'))}{' '}
      {sites > 0 &&
        t(pluralOf(language, sites) === 'one' ? 'amend.sitesOne' : 'amend.sitesOther', {
          count: formatNumber(language, sites),
        })}{' '}
      <GroupChangeText change={change} />
    </span>
  );
}

function ChangeItem({ c, program }: { c: RuleChange; program: CriteriaProgram }) {
  const { t } = usePreferences();
  // An older list may carry only the IDs: show today's wording of a rule that is still there.
  const current =
    program.hard.find((h) => h.id === c.criterionId)?.span ??
    program.soft.find((q) => q.id === c.criterionId)?.span;
  const after = c.after ?? (c.kind !== 'REMOVED' ? current : undefined);
  return (
    <li className="card stack stack--sm">
      <p className="cluster cluster--sm">
        <Icon
          name={c.kind === 'ADDED' ? 'circle-check' : c.kind === 'REMOVED' ? 'x' : 'activity'}
        />
        <strong>{t(`amend.kinds.${c.kind}`)}</strong>
      </p>
      {c.before !== undefined && (
        <div className="stack stack--sm">
          <p className="fine-print">
            <strong>{t('amend.before')}</strong>
          </p>
          <blockquote className="rule-quote">
            <del>
              <GlossaryText text={c.before} />
            </del>
          </blockquote>
        </div>
      )}
      {after !== undefined && (
        <div className="stack stack--sm">
          <p className="fine-print">
            <strong>{t('amend.after')}</strong>
          </p>
          <blockquote className="rule-quote">
            <GlossaryText text={after} />
          </blockquote>
        </div>
      )}
      {c.before === undefined && after === undefined && (
        <p className="fine-print muted">{t('amend.noWording')}</p>
      )}
    </li>
  );
}

/** The trial page's "What changed" section; nothing when the study did not change. */
export function AmendmentSection({
  program,
  change,
}: {
  program: CriteriaProgram;
  change: WatchChange | undefined;
}) {
  const { t, language } = usePreferences();
  const d = program.diff;
  if (!d || !isAmended(program)) return null;
  const changes: readonly RuleChange[] =
    d.changes && d.changes.length > 0
      ? d.changes
      : d.changed.map((criterionId) => ({ criterionId, kind: 'CHANGED' as const }));
  const sites = d.sitesChanged ?? 0;
  return (
    <section
      className="card card--accent stack stack--sm"
      aria-labelledby="amend-title"
      id="amendment"
    >
      <h2 id="amend-title" className="title-lg cluster cluster--sm">
        <Icon name="door" />
        {t('amend.title')}
      </h2>
      <p>
        {d.changedOn
          ? t('amend.sectionChangedOn', { date: formatDate(language, d.changedOn, longDate) })
          : t('amend.sectionChanged')}
      </p>
      {change && (
        <p className="cluster cluster--sm">
          <Icon name="info" />
          <strong>
            <GroupChangeText change={change} />
          </strong>
        </p>
      )}
      {changes.length > 0 && (
        <ul className="stack stack--sm">
          {changes.map((c) => (
            <ChangeItem key={`${c.kind}-${c.criterionId}`} c={c} program={program} />
          ))}
        </ul>
      )}
      {sites > 0 && (
        <p className="cluster cluster--sm">
          <Icon name="map-pin" />
          {t(pluralOf(language, sites) === 'one' ? 'amend.sitesOne' : 'amend.sitesOther', {
            count: formatNumber(language, sites),
          })}
        </p>
      )}
      <p className="fine-print muted">{t('amend.source')}</p>
    </section>
  );
}
