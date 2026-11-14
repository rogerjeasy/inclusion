// Paces model calls to the project's AI Logic quota (`compile_rpm`, architecture §7.1): calls are
// spaced evenly, and a quota error pauses every worker.

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

export class Pacer {
  private nextAt = 0;
  private readonly interval: number;

  constructor(
    rpm: number,
    private readonly clock: Clock = realClock,
  ) {
    this.interval = 60_000 / Math.max(1, rpm);
  }

  /** Resolves when the caller may start one call. */
  async acquire(): Promise<void> {
    const now = this.clock.now();
    const at = Math.max(now, this.nextAt);
    this.nextAt = at + this.interval;
    if (at > now) await this.clock.sleep(at - now);
  }

  /** Holds every caller back for at least `ms` (after a 429 / RESOURCE_EXHAUSTED). */
  pause(ms: number): void {
    this.nextAt = Math.max(this.nextAt, this.clock.now() + ms);
  }
}
