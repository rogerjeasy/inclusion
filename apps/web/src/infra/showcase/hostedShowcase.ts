// The public-site showcase, served next to the trial bundle (/bundles/oncology-us.showcase.json).
// The same file for everyone; it holds public trial data and one synthetic patient's results only.
import {
  parseShowcase,
  SHOWCASE_PATH,
  type LedgerPort,
  type ShowcasePort,
} from '../../application';

export function createHostedShowcase(ledger?: LedgerPort): ShowcasePort {
  let pending: ReturnType<ShowcasePort['load']> | undefined;
  const load = async () => {
    // Egress call site (architecture §6.3): public data, nothing about the visitor is sent.
    const res = await fetch(SHOWCASE_PATH, { credentials: 'omit' });
    void ledger?.append({
      host: location.host,
      purpose: 'TRIAL_LIST_DOWNLOAD',
      bytesOut: 0,
      bytesIn: Number(res.headers.get('content-length') ?? 0) || 0,
      dataClass: 'PUBLIC',
      carriesPatientData: false,
    });
    if (!res.ok) throw new Error(`showcase ${res.status}`);
    const showcase = parseShowcase(await res.json());
    if (!showcase) throw new Error('showcase invalid');
    return showcase;
  };
  return {
    load: () => {
      // One download per page load; a failure is retried on the next call.
      pending ??= load().catch((e: unknown) => {
        pending = undefined;
        throw e;
      });
      return pending;
    },
  };
}
