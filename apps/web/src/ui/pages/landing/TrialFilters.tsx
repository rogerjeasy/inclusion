import { CONDITIONS, useT, type Condition, type ShowcaseTrial } from '../../../application';
import { TabsList, TabsTrigger } from '../../components/ui/tabs';

export type TrialFilter = 'all' | Condition;

/** "All", then each cancer type that has a trial to show (an empty tab would be a dead end). */
export const trialFilters = (trials: readonly ShowcaseTrial[]): readonly TrialFilter[] => [
  'all',
  ...CONDITIONS.filter((c) => trials.some((t) => t.condition === c)),
];

/** Cancer-type tabs above the trials. */
export function TrialFilters({ filters }: { filters: readonly TrialFilter[] }) {
  const t = useT();
  return (
    <div className="scroll-x flex pb-1">
      <TabsList
        aria-label={t('landing.trials.filterLabel')}
        className="mx-auto h-auto gap-1 rounded-pill border border-border bg-surface p-1 shadow-sm"
      >
        {filters.map((filter) => (
          <TabsTrigger
            key={filter}
            value={filter}
            className="min-h-11 flex-none rounded-pill px-4 font-bold text-muted data-[state=active]:bg-primary data-[state=active]:text-on-primary data-[state=active]:shadow-sm dark:text-muted dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-primary dark:data-[state=active]:text-on-primary"
          >
            {t(`landing.trials.${filter}`)}
          </TabsTrigger>
        ))}
      </TabsList>
    </div>
  );
}
