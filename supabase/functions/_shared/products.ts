/**
 * Productos de Google Play Billing y lo que otorga cada uno.
 * Los PRECIOS se configuran en la Play Console (se muestran los que devuelve Google).
 * Este archivo se copia a supabase/functions/_shared/products.ts con scripts/sync-edge.sh
 * (una prueba verifica que ambas copias sean idénticas).
 */
export type ProductKind = "consumable" | "nonconsumable";

export interface ProductGrant {
  gems?: number;
  noAds?: boolean;
  items?: string[];
  /** Activa el pase premium de la temporada en curso. */
  passPremium?: boolean;
}

export interface ProductDef {
  id: string;
  kind: ProductKind;
  grant: ProductGrant;
}

export const PRODUCTS: readonly ProductDef[] = [
  { id: "remove_ads", kind: "nonconsumable", grant: { noAds: true } },
  { id: "gems_100", kind: "consumable", grant: { gems: 100 } },
  { id: "gems_550", kind: "consumable", grant: { gems: 550 } },
  { id: "gems_1200", kind: "consumable", grant: { gems: 1200 } },
  { id: "pack_gold", kind: "nonconsumable", grant: { items: ["outfit_gold", "ball_gold", "trail_rainbow"] } },
  { id: "pass_premium", kind: "consumable", grant: { passPremium: true } },
];

export function getProduct(id: string): ProductDef | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

/** Cambio para gd_apply al acreditar una compra. Idempotente por el token (op_id y columna única). */
export function purchaseDelta(
  product: ProductDef,
  purchase: { token: string; orderId?: string; seasonId: string; owned: readonly string[] },
): Record<string, unknown> {
  const items = (product.grant.items ?? []).filter((i) => !purchase.owned.includes(i));
  const delta: Record<string, unknown> = {
    purchase: { product_id: product.id, token: purchase.token, order_id: purchase.orderId },
  };
  if (product.grant.gems) delta.gems = product.grant.gems;
  if (product.grant.noAds) delta.profile = { no_ads: true };
  if (items.length) delta.items = items;
  if (product.grant.passPremium) delta.pass = { season_id: purchase.seasonId, premium: true };
  return delta;
}
