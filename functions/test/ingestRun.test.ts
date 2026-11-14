import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { IngestPlan, PreviousEntry } from '../src/ingest/plan.js';
import { runIngest, type IngestReport, type RegistryStore } from '../src/ingest/run.js';

const fixture = JSON.parse(
  readFileSync(
    new URL('../../packages/trials/test/fixtures/ctgov-page.json', import.meta.url),
    'utf8',
  ),
) as { studies: unknown[] };

class MemoryStore implements RegistryStore {
  index = new Map<string, PreviousEntry>();
  plans: IngestPlan[] = [];
  runs: IngestReport[] = [];
  async loadIndex() {
    return new Map(this.index);
  }
  async apply(plan: IngestPlan) {
    this.plans.push(plan);
    for (const u of plan.upserts) {
      this.index.set(u.study.nctId, {
        sourceHash: u.sourceHash,
        recordHash: u.recordHash,
        scopeStatus: 'IN_SCOPE',
      });
    }
    for (const id of plan.withdraw) {
      const p = this.index.get(id);
      if (p) this.index.set(id, { ...p, scopeStatus: 'WITHDRAWN' });
    }
  }
  async recordRun(r: IngestReport) {
    this.runs.push(r);
  }
}

/** The registry: breast query returns the fixture over two pages; NSCLC returns the NSCLC study again. */
function registry(fail?: 'NSCLC') {
  const urls: string[] = [];
  const fetchJson = async (url: string) => {
    urls.push(url);
    const u = new URL(url);
    const cond = u.searchParams.get('query.cond');
    if (cond === 'breast cancer') {
      return u.searchParams.get('pageToken') === null
        ? { studies: fixture.studies.slice(0, 2), nextPageToken: 'p2' }
        : { studies: fixture.studies.slice(2) };
    }
    if (fail === 'NSCLC') throw Object.assign(new Error('x'), {});
    return { studies: [fixture.studies[1]] };
  };
  return { fetchJson, urls };
}

const now = () => new Date('2026-11-14T07:00:00.000Z');

describe('runIngest', () => {
  it('pages through each cancer, keeps in-scope studies once, and queues them', async () => {
    const store = new MemoryStore();
    const { fetchJson, urls } = registry();
    const r = await runIngest({ fetchJson, store, now });

    expect(urls).toHaveLength(3);
    expect(r).toMatchObject({
      complete: true,
      pages: 3,
      fetched: 5,
      invalid: 1,
      outOfScope: { NO_CANCER_MATCH: 1 },
      enqueued: 2,
      withdrawalsSkipped: null,
      errors: [],
      runId: '2026-11-14T07-00-00-000Z',
    });
    expect(store.plans[0]?.enqueue.map((q) => [q.nctId, q.reason])).toEqual([
      ['NCT99100001', 'NEW'],
      ['NCT99100002', 'NEW'],
    ]);
    expect(store.plans[0]?.upserts.find((u) => u.study.nctId === 'NCT99100002')?.cancers).toEqual([
      'NSCLC',
    ]);
    expect(store.runs).toHaveLength(1);
  });

  it('is idempotent: a second identical run writes and queues nothing', async () => {
    const store = new MemoryStore();
    await runIngest({ ...registry(), store, now });
    const r = await runIngest({ ...registry(), store, now });
    expect(r.counts).toMatchObject({ unchanged: 2, new: 0, amended: 0, updated: 0 });
    expect(store.plans[1]?.upserts).toEqual([]);
    expect(r.enqueued).toBe(0);
  });

  it('records a failed query as incomplete and withdraws nothing', async () => {
    const store = new MemoryStore();
    store.index.set('NCT99100099', { sourceHash: 'S', recordHash: 'R', scopeStatus: 'IN_SCOPE' });
    const r = await runIngest({ ...registry('NSCLC'), store, now });
    expect(r.complete).toBe(false);
    expect(r.errors).toEqual(['UNEXPECTED:NSCLC']);
    expect(r.withdrawalsSkipped).toBe('INCOMPLETE_RUN');
    expect(store.index.get('NCT99100099')?.scopeStatus).toBe('IN_SCOPE');
  });

  it('stops at the page limit and treats the run as incomplete', async () => {
    const store = new MemoryStore();
    const r = await runIngest({ ...registry(), store, now, maxPagesPerCancer: 1 });
    expect(r.complete).toBe(false);
    expect(r.errors).toContain('MAX_PAGES:BREAST');
  });
});
