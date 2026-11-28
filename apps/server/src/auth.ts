import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

/** Convierte el token de un cliente en su id de usuario (o null si no es válido). */
export interface TokenVerifier {
  verify(token: string | undefined | null): Promise<string | null>;
  /** Solo en modo desarrollo: emite un token de invitado. */
  issueGuest?(): Promise<{ userId: string; token: string }>;
}

/**
 * Tokens de desarrollo firmados con HMAC: `dev.<uuid>.<firma>`.
 * Se usan cuando no hay Supabase configurado (desarrollo local, pruebas, E2E).
 */
export class DevTokens implements TokenVerifier {
  private secret: Buffer;
  constructor(secret?: string) {
    this.secret = secret ? Buffer.from(secret) : randomBytes(32);
  }
  private sign(userId: string): string {
    return createHmac("sha256", this.secret).update(userId).digest("base64url");
  }
  async issueGuest(): Promise<{ userId: string; token: string }> {
    const userId = randomUUID();
    return { userId, token: `dev.${userId}.${this.sign(userId)}` };
  }
  async verify(token: string | undefined | null): Promise<string | null> {
    if (!token) return null;
    const [prefix, userId, sig] = token.split(".");
    if (prefix !== "dev" || !userId || !sig) return null;
    const expected = Buffer.from(this.sign(userId));
    const given = Buffer.from(sig);
    return expected.length === given.length && timingSafeEqual(expected, given) ? userId : null;
  }
}

/**
 * Tokens de Supabase Auth (JWT). Se verifican con las llaves públicas del proyecto
 * (JWKS) o, en proyectos antiguos, con el secreto HS256 (SUPABASE_JWT_SECRET).
 */
export class SupabaseTokens implements TokenVerifier {
  private jwks: JWTVerifyGetKey | null;
  private secret: Uint8Array | null;
  private issuer: string;

  constructor(opts: { url: string; jwtSecret?: string }) {
    const base = opts.url.replace(/\/$/, "");
    this.issuer = `${base}/auth/v1`;
    this.secret = opts.jwtSecret ? new TextEncoder().encode(opts.jwtSecret) : null;
    this.jwks = this.secret ? null : createRemoteJWKSet(new URL(`${base}/auth/v1/.well-known/jwks.json`));
  }

  async verify(token: string | undefined | null): Promise<string | null> {
    if (!token) return null;
    try {
      const opts = { issuer: this.issuer, audience: "authenticated" };
      const { payload } = this.secret ? await jwtVerify(token, this.secret, opts) : await jwtVerify(token, this.jwks!, opts);
      return typeof payload.sub === "string" ? payload.sub : null;
    } catch {
      return null;
    }
  }
}

export function bearer(headers: Headers | Record<string, string | string[] | undefined>): string | null {
  const raw = headers instanceof Headers ? headers.get("authorization") : (headers.authorization as string | undefined);
  if (!raw) return null;
  const m = /^Bearer\s+(.+)$/i.exec(raw);
  return m ? m[1]!.trim() : null;
}
