// Edge Function de Supabase: valida una compra de Google Play y la acredita.
//
// POST /functions/v1/validate-purchase
//   Authorization: Bearer <access_token del jugador>
//   { "productId": "gems_550", "purchaseToken": "..." }
//
// Secretos necesarios (supabase secrets set ...):
//   GOOGLE_SERVICE_ACCOUNT_JSON  cuenta de servicio con acceso a la Play Developer API
//   ANDROID_PACKAGE_NAME         com.ataydefab.golduelo (opcional)
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los inyecta Supabase automáticamente.
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkPurchase, GooglePlayApi, type ServiceAccount } from "../_shared/googlePlay.ts";
import { getProduct, purchaseDelta } from "../_shared/products.ts";
import { seasonAt } from "../_shared/season.ts";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type, apikey, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth, error: authError } = await supabase.auth.getUser(jwt);
  if (authError || !auth.user) return json({ error: "unauthorized" }, 401);
  const userId = auth.user.id;

  let body: { productId?: string; purchaseToken?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const product = body.productId ? getProduct(body.productId) : undefined;
  if (!product || !body.purchaseToken || body.purchaseToken.length > 4096) return json({ error: "bad_request" }, 400);

  const saRaw = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_JSON");
  if (!saRaw) return json({ error: "billing_not_configured" }, 503);
  const play = new GooglePlayApi(JSON.parse(saRaw) as ServiceAccount, Deno.env.get("ANDROID_PACKAGE_NAME") ?? "com.ataydefab.golduelo");

  const purchase = await play.getProduct(product.id, body.purchaseToken);
  const failure = checkPurchase(purchase, userId);
  if (failure) return json({ error: failure }, 409);

  const { data: owned } = await supabase.from("inventory").select("item_id").eq("user_id", userId);
  const delta = purchaseDelta(product, {
    token: body.purchaseToken,
    orderId: purchase!.orderId,
    seasonId: seasonAt(Date.now()).id,
    owned: (owned ?? []).map((r: { item_id: string }) => r.item_id),
  });
  const { data: applied, error } = await supabase.rpc("gd_apply", {
    p_user: userId,
    p_op_id: `purchase:${body.purchaseToken}`,
    p_kind: "purchase",
    p_delta: delta,
  });
  // Un token repetido ya se acreditó antes: se responde como éxito sin duplicar.
  if (error && !String(error.message).includes("duplicate key")) return json({ error: "grant_failed" }, 500);

  // Confirmar a Google (si no, reembolsa a los 3 días). Los consumibles se consumen para poder recomprarlos.
  if (product.kind === "consumable") await play.consume(product.id, body.purchaseToken);
  else await play.acknowledge(product.id, body.purchaseToken);

  return json({ granted: true, duplicate: !!error || applied?.applied === false, productId: product.id });
});
