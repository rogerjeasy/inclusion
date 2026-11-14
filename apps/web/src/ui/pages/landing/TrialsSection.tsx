import { useState } from 'react';
import { useShowcase, useT } from '../../../application';
import { SectionHeading } from '../../components';
import { Badge } from '../../components/ui/badge';
import { Tabs, TabsContent } from '../../components/ui/tabs';
import { SECTIONS } from '../../routing/paths';
import { Section } from './Section';
import { TrialCard } from './TrialCard';
import { TRIAL_FILTERS, TrialFilters, type TrialFilter } from './TrialFilters';

export function TrialsSection() {
  const t = useT();
  const showcase = useShowcase();
  const [filter, setFilter] = useState<TrialFilter>('all');

  return (
    <Section id={SECTIONS.trials} labelledBy="trials-title" className="section--tint">
      <SectionHeading
        id="trials-title"
        eyebrow={t('landing.trials.eyebrow')}
        title={t('landing.trials.title')}
        lede={t('landing.trials.lede')}
        aside={
          <Badge className="rounded-pill bg-dawn px-3 py-1 font-bold text-figure">
            {t('landing.trials.sample')}
          </Badge>
        }
      />
      {showcase.status === 'loading' && (
        <p className="muted text-center" role="status">
          {t('landing.trials.loading')}
        </p>
      )}
      {showcase.status === 'error' && (
        <p className="muted text-center">{t('landing.trials.error')}</p>
      )}
      {showcase.status === 'ready' && (
        <Tabs value={filter} onValueChange={(v) => setFilter(v as TrialFilter)} className="gap-8">
          <TrialFilters />
          {TRIAL_FILTERS.map((value) => (
            <TabsContent key={value} value={value}>
              <div className="grid [--grid-min:18rem]">
                {showcase.data.trials
                  .filter((trial) => value === 'all' || trial.condition === value)
                  .map((trial) => (
                    <TrialCard key={trial.id} trial={trial} />
                  ))}
              </div>
            </TabsContent>
          ))}
        </Tabs>
      )}
    </Section>
  );
}
