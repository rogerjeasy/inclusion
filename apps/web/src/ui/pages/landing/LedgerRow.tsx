import { usePreferences, type ShowcaseLedgerEntry, type LedgerKind } from '../../../application';
import { Icon, type IconName } from '../../components';
import { formatBytes, formatDate } from '../../lib/format';

const KIND: Record<LedgerKind, IconName> = {
  bundle: 'cloud',
  screening: 'device',
  brief: 'file',
};

/** One line of the privacy ledger: what happened, when, and how many bytes moved each way. */
export function LedgerRow({ entry }: { entry: ShowcaseLedgerEntry }) {
  const { t, language } = usePreferences();
  return (
    <li className="ledger-row">
      <span className="ledger-row__icon">
        <Icon name={KIND[entry.kind]} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-bold text-band-text">{t(`landing.privacy.${entry.kind}`)}</span>
        <span className="text-xs text-band-muted">
          {formatDate(language, entry.at, { hour: '2-digit', minute: '2-digit' })}
        </span>
      </span>
      <span className="flex flex-col items-end font-mono text-xs">
        <span className="text-mint">
          {t('landing.privacy.ledgerSent')} {formatBytes(language, entry.bytesSent)}
        </span>
        <span className="text-band-muted">
          {t('landing.privacy.ledgerReceived')} {formatBytes(language, entry.bytesReceived)}
        </span>
      </span>
    </li>
  );
}
