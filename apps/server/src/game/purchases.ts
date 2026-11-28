import { getProduct, type ProductDef } from "@gol/shared";
import { checkPurchase, GooglePlayApi, type ServiceAccount, type VerifyFailure } from "../../../../supabase/functions/_shared/googlePlay";

export type VerifyResult = { ok: true; orderId?: string } | { ok: false; reason: VerifyFailure | "bad_product" };

/** Verifica compras de Google Play. En producción lo hace la Edge Function; esto cubre el servidor propio y las pruebas. */
export interface PurchaseVerifier {
  verify(product: ProductDef, token: string, userId: string): Promise<VerifyResult>;
  finalize(product: ProductDef, token: string): Promise<void>;
}

export class GooglePlayVerifier implements PurchaseVerifier {
  private api: GooglePlayApi;
  constructor(sa: ServiceAccount, packageName: string, fetchFn: typeof fetch = fetch) {
    this.api = new GooglePlayApi(sa, packageName, fetchFn);
  }
  async verify(product: ProductDef, token: string, userId: string): Promise<VerifyResult> {
    const p = await this.api.getProduct(product.id, token);
    const failure = checkPurchase(p, userId);
    return failure ? { ok: false, reason: failure } : { ok: true, orderId: p!.orderId };
  }
  async finalize(product: ProductDef, token: string): Promise<void> {
    if (product.kind === "consumable") await this.api.consume(product.id, token);
    else await this.api.acknowledge(product.id, token);
  }
}

/** Solo pruebas: acepta tokens que empiezan por "test-ok". */
export class FakeVerifier implements PurchaseVerifier {
  async verify(_product: ProductDef, token: string): Promise<VerifyResult> {
    return token.startsWith("test-ok") ? { ok: true, orderId: `GPA.TEST-${token.slice(-6)}` } : { ok: false, reason: "unknown_purchase" };
  }
  async finalize(): Promise<void> {}
}

export function resolveProduct(id: unknown): ProductDef | null {
  return typeof id === "string" ? (getProduct(id) ?? null) : null;
}
