import { useState } from 'react';
import { usePreferences, useShowcase } from '../../../application';
import { Icon, SectionHeading } from '../../components';
import { formatDate, formatNumber } from '../../lib/format';
import { Badge } from '../../components/ui/badge';
import { Tabs, TabsContent } from '../../components/ui/tabs';
import { Section } from './Section';
import { TrialCard } from './TrialCard';
import { TrialFilters, trialFilters, type TrialFilter } from './TrialFilters';

/** Real recruiting trials from the published list, checked for one synthetic patient. */
export function TrialsSection() {
  const { t, language } = usePreferences();
  const showcase = useShowcase();
  const [filter, setFilter] = useState<TrialFilter>('all');
  const filters = trialFilters(showcase.status === 'ready' ? showcase.data.trials : []);

  return (
    <Section labelledBy="trials-title" className="section--tint">
      <SectionHeading
        id="trials-title"
        eyebrow={t('landing.trials.eyebrow')}
        title={t('landing.trials.title')}
        lede={t('landing.trials.lede')}
        aside={
          <Badge className="rounded-pill bg-dawn px-3 py-1 font-bold text-figure">
            {t('common.synthetic')}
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
        <p className="muted flex items-center justify-center gap-2 text-center text-sm">
          <Icon name="info" />
          {t('landing.trials.checkedFor', {
            name: showcase.data.patient.name,
            count: formatNumber(language, showcase.data.bundle.trials),
            date: formatDate(language, showcase.data.builtAt),
          })}
        </p>
      )}
      {showcase.status === 'ready' && (
        <Tabs value={filter} onValueChange={(v) => setFilter(v as TrialFilter)} className="gap-8">
          <TrialFilters filters={filters} />
          {filters.map((value) => {
            const shown = showcase.data.trials.filter(
              (trial) => value === 'all' || trial.condition === value,
            );
            return (
              <TabsContent key={value} value={value}>
                <div className="grid [--grid-min:18rem]">
                  {shown.map((trial) => (
                    <TrialCard key={trial.id} trial={trial} />
                  ))}
                </div>
              </TabsContent>
            );
          })}
        </Tabs>
      )}
    </Section>
  );
}
