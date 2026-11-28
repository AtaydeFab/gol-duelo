import { PRODUCTS } from "@gol/shared";
import { isNative } from "../platform";
import { api, call, type PlayerView } from "../net/api";
import { getToken, supabaseEnabled } from "../net/auth";

/**
 * Compras con Google Play Billing. La compra se valida SIEMPRE en el servidor:
 * con Supabase, en la Edge Function `validate-purchase`; sin Supabase, en el servidor de juego.
 */
type Mod = typeof import("@capgo/native-purchases");
let mod: Mod | null = null;
const prices = new Map<string, string>();

export function billingAvailable(): boolean {
  return isNative();
}

async function plugin(): Promise<Mod> {
  mod ??= await import("@capgo/native-purchases");
  return mod;
}

/** Precios locales (los define la Play Console). */
export async function loadPrices(): Promise<Map<string, string>> {
  if (!billingAvailable()) return prices;
  try {
    const { NativePurchases, PURCHASE_TYPE } = await plugin();
    const { products } = await NativePurchases.getProducts({ productIdentifiers: PRODUCTS.map((p) => p.id), productType: PURCHASE_TYPE.INAPP });
    for (const p of products) prices.set(p.identifier, p.priceString);
  } catch (e) {
    console.warn("Sin precios de Play", e);
  }
  return prices;
}

export function priceOf(id: string): string | undefined {
  return prices.get(id);
}

async function verify(productId: string, purchaseToken: string): Promise<void> {
  const env = import.meta.env as Record<string, string | undefined>;
  if (supabaseEnabled()) {
    const token = await getToken();
    const res = await fetch(`${env.VITE_SUPABASE_URL}/functions/v1/validate-purchase`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}`, apikey: env.VITE_SUPABASE_ANON_KEY ?? "" },
      body: JSON.stringify({ productId, purchaseToken }),
    });
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "verify_failed");
    await api.me();
  } else {
    const r = await call<{ player: PlayerView }>("/api/purchases/verify", { method: "POST", body: { productId, purchaseToken } });
    api.publish(r.player);
  }
}

/** Compra un producto y espera a que el servidor lo acredite. */
export async function buy(productId: string): Promise<void> {
  if (!billingAvailable()) throw new Error("billing_unavailable");
  const { NativePurchases, PURCHASE_TYPE } = await plugin();
  const me = api.cached() ?? (await api.me());
  const product = PRODUCTS.find((p) => p.id === productId);
  const tx = await NativePurchases.purchaseProduct({
    productIdentifier: productId,
    productType: PURCHASE_TYPE.INAPP,
    quantity: 1,
    // Liga la compra a la cuenta: el servidor rechaza tokens de otra cuenta.
    appAccountToken: me.id,
    isConsumable: product?.kind === "consumable",
    autoAcknowledgePurchases: false,
  });
  if (!tx.purchaseToken) throw new Error("no_token");
  await verify(productId, tx.purchaseToken);
}

/** Reintenta acreditar compras que quedaron sin confirmar (p. ej. si se cerró la app). */
export async function restorePending(): Promise<void> {
  if (!billingAvailable()) return;
  try {
    const { NativePurchases, PURCHASE_TYPE } = await plugin();
    const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.INAPP });
    for (const p of purchases) {
      if (p.purchaseToken && !p.isAcknowledged && p.productIdentifier) await verify(p.productIdentifier, p.purchaseToken).catch(() => undefined);
    }
  } catch (e) {
    console.warn("No se pudieron restaurar compras", e);
  }
}
