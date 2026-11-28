import { describe, expect, it } from "vitest";
import { clientIp, RateLimiter } from "../src/rateLimit";

describe("límite de peticiones", () => {
  RateLimiter.enabled = true;
  it("permite hasta el máximo por ventana y se reinicia", () => {
    let now = 0;
    const r = new RateLimiter(3, 1000, () => now);
    expect([r.allow("a"), r.allow("a"), r.allow("a"), r.allow("a")]).toEqual([true, true, true, false]);
    expect(r.allow("b")).toBe(true);
    now = 1000;
    expect(r.allow("a")).toBe(true);
  });
  it("usa la IP de X-Forwarded-For (detrás de Caddy)", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
    expect(clientIp(new Headers())).toBe("local");
  });
});
