import { useShowcase, useT } from '../../../application';
import { Icon } from '../../components';
import { LedgerRow } from './LedgerRow';

/** A sample of the on-device privacy ledger: every network event, with bytes in and out. */
export function PrivacyLedger() {
  const t = useT();
  const showcase = useShowcase();
  return (
    <div className="ledger reveal">
      <div className="flex items-center justify-between gap-3 border-b border-band-line pb-4">
        <span className="flex items-center gap-2 font-display text-lg font-bold text-band-text">
          <Icon name="shield" className="text-mint" />
          {t('landing.privacy.ledgerTitle')}
        </span>
        <span className="ledger__live">{t('landing.privacy.ledgerDevice')}</span>
      </div>
      <ul className="flex list-none flex-col">
        {showcase.status === 'ready' &&
          showcase.data.ledger.map((entry) => <LedgerRow key={entry.id} entry={entry} />)}
      </ul>
      <p className="flex items-center gap-2 border-t border-band-line pt-4 text-sm text-dawn">
        <Icon name="plane" />
        {t('landing.privacy.airplane')}
      </p>
    </div>
  );
}
