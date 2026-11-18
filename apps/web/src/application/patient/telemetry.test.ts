import { describe, expect, it } from 'vitest';
import type { RoutingEvent } from './ports';
import {
  batchImpact,
  batchRouting,
  countedAvailability,
  countsDue,
  COUNTS_MIN_INTERVAL_MS,
  judgeOutcome,
} from './telemetry';

const ev = (over: Partial<RoutingEvent>): RoutingEvent => ({
  feature: 'judge',
  route: 'ON_DEVICE',
  availability: 'available',
  latencyMs: 100,
  fallback: 'none',
  ...over,
});

describe('judge outcome (PRV-13)', () => {
  it('maps each port result to a route and a closed fallback reason', () => {
    expect(judgeOutcome({ kind: 'TEXT', text: '{"verdicts":[]}' }, 'ON_DEVICE')).toEqual({
      route: 'ON_DEVICE',
      fallback: 'none',
    });
    expect(judgeOutcome({ kind: 'TEXT', text: 'not json' }, 'IN_CLOUD')).toEqual({
      route: 'IN_CLOUD',
      fallback: 'malformed',
    });
    expect(judgeOutcome({ kind: 'ERROR', error: 'TIMEOUT' }, null).fallback).toBe('timeout');
    expect(judgeOutcome({ kind: 'ERROR', error: 'BUSY' }, null).fallback).toBe('busy');
    expect(judgeOutcome({ kind: 'ERROR', error: 'QUOTA' }, null).fallback).toBe('quota');
    expect(judgeOutcome({ kind: 'ERROR', error: 'SDK' }, null)).toEqual({
      route: 'RULES_ONLY',
      fallback: 'unavailable',
    });
  });

  it('reports availability from a closed list', () => {
    expect(countedAvailability('downloading')).toBe('downloading');
    expect(countedAvailability('unsupported')).toBe('unknown');
    expect(countedAvailability(null)).toBe('unknown');
  });
});

describe('batching', () => {
  it('sends one event per kind of call: the main route, its median latency, the main fallback', () => {
    const batch = batchRouting([
      ev({ latencyMs: 100 }),
      ev({ latencyMs: 300 }),
      ev({ latencyMs: 200 }),
      ev({ route: 'IN_CLOUD', latencyMs: 9000, fallback: 'timeout' }),
      ev({ feature: 'lens', route: 'RULES_ONLY', fallback: 'disabled', availability: 'unknown' }),
    ]);
    expect(batch).toEqual([
      ev({ latencyMs: 200 }),
      {
        feature: 'lens',
        route: 'RULES_ONLY',
        availability: 'unknown',
        latencyMs: 100,
        fallback: 'disabled',
      },
    ]);
  });

  it('carries nothing but closed enums and a whole number of milliseconds', () => {
    const [e] = batchRouting([ev({ latencyMs: 12.7 }), ev({ latencyMs: 13.1 })]);
    expect(Object.keys(e ?? {}).sort()).toEqual([
      'availability',
      'fallback',
      'feature',
      'latencyMs',
      'route',
    ]);
    expect(e?.latencyMs).toBe(13);
  });

  it('counts each impact event once per batch', () => {
    expect(batchImpact(['contact_tap', 'screening_run', 'contact_tap'])).toEqual([
      'screening_run',
      'contact_tap',
    ]);
    expect(batchImpact([])).toEqual([]);
  });

  it('allows a batch at most once per interval', () => {
    expect(countsDue(null, 0)).toBe(true);
    expect(countsDue(1000, 1000 + COUNTS_MIN_INTERVAL_MS - 1)).toBe(false);
    expect(countsDue(1000, 1000 + COUNTS_MIN_INTERVAL_MS)).toBe(true);
  });
});
