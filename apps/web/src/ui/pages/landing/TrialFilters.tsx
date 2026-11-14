import { CONDITIONS, useT, type Condition } from '../../../application';
import { TabsList, TabsTrigger } from '../../components/ui/tabs';

export type TrialFilter = 'all' | Condition;
export const TRIAL_FILTERS: readonly TrialFilter[] = ['all', ...CONDITIONS];

/** Cancer-type tabs above the sample trials. */
export function TrialFilters() {
  const t = useT();
  return (
    <div className="scroll-x flex pb-1">
      <TabsList
        aria-label={t('landing.trials.filterLabel')}
        className="mx-auto h-auto gap-1 rounded-pill border border-border bg-surface p-1 shadow-sm"
      >
        {TRIAL_FILTERS.map((filter) => (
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
