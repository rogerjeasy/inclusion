import { describe, expect, it } from 'vitest';
import { scheduledBuildPaused } from '../src/buildBundle.js';

describe('weekly bundle schedule', () => {
  it('is paused through the judging period, then runs again', () => {
    expect(scheduledBuildPaused(new Date('2026-11-30T08:00:00Z'))).toBe(true);
    expect(scheduledBuildPaused(new Date('2026-12-14T08:00:00Z'))).toBe(true);
    expect(scheduledBuildPaused(new Date('2026-12-17T00:00:00Z'))).toBe(false);
    expect(scheduledBuildPaused(new Date('2026-12-21T08:00:00Z'))).toBe(false);
  });
});
