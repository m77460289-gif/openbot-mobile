import { createHash, timingSafeEqual } from 'node:crypto';

export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a, 'utf8').digest();
  const hb = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(ha, hb);
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1]!.trim() : null;
}

/**
 * Returns the token from either the Authorization header or (for WebSocket upgrades) the query string.
 */
export function extractToken(req: Request, url: URL, allowQuery = false): string | null {
  const bearer = extractBearerToken(req);
  if (bearer) return bearer;
  if (allowQuery) {
    const q = url.searchParams.get('token');
    if (q) return q;
  }
  return null;
}

/** Small in-memory brute-force throttle for failed auth attempts. */
export class AuthThrottle {
  private readonly failures = new Map<string, { count: number; first: number; blockedUntil: number }>();

  constructor(
    private readonly maxFailures = 30,
    private readonly windowMs = 60_000,
    private readonly blockMs = 30_000,
  ) {}

  /** Returns seconds to wait if the key is currently blocked, otherwise 0. */
  check(key: string): number {
    const now = Date.now();
    const entry = this.failures.get(key);
    if (!entry) return 0;
    if (entry.blockedUntil > now) return Math.ceil((entry.blockedUntil - now) / 1000);
    if (now - entry.first > this.windowMs) {
      this.failures.delete(key);
    }
    return 0;
  }

  recordFailure(key: string): void {
    const now = Date.now();
    const entry = this.failures.get(key);
    if (!entry || now - entry.first > this.windowMs) {
      this.failures.set(key, { count: 1, first: now, blockedUntil: 0 });
      return;
    }
    entry.count += 1;
    if (entry.count >= this.maxFailures) {
      entry.blockedUntil = now + this.blockMs;
      entry.count = 0;
      entry.first = now;
    }
  }

  recordSuccess(key: string): void {
    this.failures.delete(key);
  }

  reset(): void {
    this.failures.clear();
  }
}
