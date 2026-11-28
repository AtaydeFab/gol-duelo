/**
 * Cliente mínimo de la Google Play Developer API (Android Publisher v3).
 * Solo usa fetch y WebCrypto: funciona igual en Deno (Edge Functions) y en Node 22.
 */
export interface ServiceAccount {
  client_email: string;
  private_key: string;
}

export interface ProductPurchase {
  /** 0 comprado, 1 cancelado, 2 pendiente. */
  purchaseState: number;
  /** 0 sin consumir, 1 consumido. */
  consumptionState?: number;
  /** 0 sin confirmar, 1 confirmado. */
  acknowledgementState?: number;
  orderId?: string;
  obfuscatedExternalAccountId?: string;
  purchaseTimeMillis?: string;
}

type Fetch = typeof fetch;
const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";

function b64url(data: ArrayBuffer | Uint8Array | string): string {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** JWT firmado con la cuenta de servicio (RS256), para obtener un token OAuth. */
export async function signServiceJwt(sa: ServiceAccount, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/androidpublisher",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`));
  return `${header}.${claims}.${b64url(sig)}`;
}

export class GooglePlayApi {
  private token: { value: string; exp: number } | null = null;

  constructor(
    private sa: ServiceAccount,
    readonly packageName: string,
    private fetchFn: Fetch = fetch,
  ) {}

  private async accessToken(): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    if (this.token && this.token.exp > now + 60) return this.token.value;
    const assertion = await signServiceJwt(this.sa, now);
    const res = await this.fetchFn("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
    });
    if (!res.ok) throw new Error(`oauth ${res.status}`);
    const data = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: data.access_token, exp: now + data.expires_in };
    return data.access_token;
  }

  private async call(path: string, method = "GET"): Promise<Response> {
    const res = await this.fetchFn(`${API}/${encodeURIComponent(this.packageName)}/purchases/products/${path}`, {
      method,
      headers: { authorization: `Bearer ${await this.accessToken()}` },
    });
    return res;
  }

  async getProduct(productId: string, token: string): Promise<ProductPurchase | null> {
    const res = await this.call(`${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}`);
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw new Error(`play ${res.status}`);
    return (await res.json()) as ProductPurchase;
  }

  async acknowledge(productId: string, token: string): Promise<void> {
    const res = await this.call(`${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}:acknowledge`, "POST");
    if (!res.ok && res.status !== 409) throw new Error(`ack ${res.status}`);
  }

  async consume(productId: string, token: string): Promise<void> {
    const res = await this.call(`${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}:consume`, "POST");
    if (!res.ok && res.status !== 409) throw new Error(`consume ${res.status}`);
  }
}

export type VerifyFailure = "unknown_purchase" | "not_purchased" | "already_consumed" | "wrong_account";

/** Comprueba que la compra sea válida y pertenezca al usuario (obfuscatedAccountId = id del usuario). */
export function checkPurchase(p: ProductPurchase | null, userId: string): VerifyFailure | null {
  if (!p) return "unknown_purchase";
  if (p.purchaseState !== 0) return "not_purchased";
  if (p.consumptionState === 1) return "already_consumed";
  if (p.obfuscatedExternalAccountId && p.obfuscatedExternalAccountId !== userId) return "wrong_account";
  return null;
}
