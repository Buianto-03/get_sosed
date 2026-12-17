// Sliding-window limit for one connection: at most `max` accepted calls within
// the last `windowMs`. Rejected calls are not counted.
class MessageRateLimiter {
  private recent: number[] = [];

  constructor(
    private readonly windowMs: number,
    private readonly max: number,
    private readonly now: () => number = Date.now,
  ) {}

  tryConsume() {
    const now = this.now();
    this.recent = this.recent.filter((time) => now - time < this.windowMs);
    if (this.recent.length >= this.max) {
      return false;
    }
    this.recent.push(now);
    return true;
  }
}

export = MessageRateLimiter;
