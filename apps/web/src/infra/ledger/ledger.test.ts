import { describe, expect, it } from 'vitest';
import { createMemoryVault } from '../vault';
import { createLedger, LEDGER_KEY } from './ledger';

const entry = {
  host: 'x',
  purpose: 'TRIAL_LIST_CHECK',
  bytesOut: 0,
  bytesIn: 10,
  dataClass: 'PUBLIC',
  carriesPatientData: false,
} as const;

describe('ledger', () => {
  it('buffers before a vault is bound, then persists', async () => {
    const l = createLedger();
    await l.append(entry);
    expect(await l.list()).toHaveLength(1);
    const v = createMemoryVault();
    await l.bind(v);
    await l.append({ ...entry, purpose: 'TRIAL_LIST_DOWNLOAD' });
    await l.bind(null);
    expect(await v.get<unknown[]>(LEDGER_KEY)).toHaveLength(2);
    expect(await l.list()).toHaveLength(0);
    await l.bind(v);
    expect((await l.list()).map((e) => e.purpose)).toEqual([
      'TRIAL_LIST_CHECK',
      'TRIAL_LIST_DOWNLOAD',
    ]);
  });
});
