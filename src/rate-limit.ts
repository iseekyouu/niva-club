export interface RateLimiter {
  readonly size: number;
  consume(key: string, now?: number): boolean;
}

export interface RateLimiterOptions {
  limit: number;
  windowMs: number;
}

export function createRateLimiter({ limit, windowMs }: RateLimiterOptions): RateLimiter {
  const buckets = new Map<string, { startedAt: number; count: number }>();

  return {
    get size() { return buckets.size; },
    consume(key, now = Date.now()) {
      for (const [bucketKey, bucketValue] of buckets) {
        if (now - bucketValue.startedAt >= windowMs) buckets.delete(bucketKey);
      }
      const bucket = buckets.get(key);
      if (!bucket || now - bucket.startedAt >= windowMs) {
        buckets.set(key, { startedAt: now, count: 1 });
        return true;
      }
      if (bucket.count >= limit) return false;
      bucket.count += 1;
      return true;
    },
  };
}
