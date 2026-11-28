/**
 * Límite de peticiones por IP con ventana fija (en memoria; un solo proceso).
 * Detrás de Caddy la IP real llega en X-Forwarded-For.
 */
export class RateLimiter {
  /** Se desactiva en pruebas (RATE_LIMIT=0). */
  static enabled = true;
  private hits = new Map<string, { start: number; count: number }>();

  constructor(
    private max: number,
    private windowMs: number,
    private now: () => number = Date.now,
  ) {}

  /** true si se permite la petición. */
  allow(key: string): boolean {
    if (!RateLimiter.enabled) return true;
    const t = this.now();
    const h = this.hits.get(key);
    if (!h || t - h.start >= this.windowMs) {
      this.hits.set(key, { start: t, count: 1 });
      if (this.hits.size > 50_000) this.prune(t);
      return true;
    }
    h.count++;
    return h.count <= this.max;
  }

  private prune(t: number): void {
    for (const [k, v] of this.hits) if (t - v.start >= this.windowMs) this.hits.delete(k);
  }
}

export function clientIp(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return headers.get("x-real-ip") ?? "local";
}

/** Límites por defecto: API general, alta de invitados y búsqueda de códigos de sala. */
export const limits = {
  api: new RateLimiter(120, 10_000),
  guest: new RateLimiter(5, 60_000),
  friendly: new RateLimiter(20, 60_000),
};
