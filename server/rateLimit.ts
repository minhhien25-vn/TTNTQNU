export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(maxRequests: number, windowMs: number) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  public allow(key: string, now = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const list = this.buckets.get(key);
    if (!list) {
      this.buckets.set(key, [now]);
      return true;
    }
    while (list.length > 0 && list[0] <= cutoff) {
      list.shift();
    }
    if (list.length >= this.maxRequests) {
      return false;
    }
    list.push(now);
    return true;
  }

  public prune(now = Date.now()): void {
    const cutoff = now - this.windowMs;
    for (const [key, list] of this.buckets.entries()) {
      while (list.length > 0 && list[0] <= cutoff) {
        list.shift();
      }
      if (list.length === 0) {
        this.buckets.delete(key);
      }
    }
  }
}
