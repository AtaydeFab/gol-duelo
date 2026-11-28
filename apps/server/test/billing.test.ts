import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { importSPKI, jwtVerify } from "jose";
import { dayKey, getProduct, seasonAt } from "@gol/shared";
import { checkPurchase, GooglePlayApi, signServiceJwt } from "../../../supabase/functions/_shared/googlePlay";
import { MemoryStore } from "../src/data/MemoryStore";
import { PgStore } from "../src/data/PgStore";
import type { Store } from "../src/data/types";
import { economy } from "../src/game/economy";
import { FakeVerifier, GooglePlayVerifier } from "../src/game/purchases";
import { PlayerService } from "../src/game/PlayerService";
import { freshDb } from "./db/harness";

const U = "00000000-0000-4000-8000-000000000789";

async function serviceAccount() {
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const pem = (der: ArrayBuffer, label: string) => `-----BEGIN ${label}-----\n${Buffer.from(der).toString("base64").match(/.{1,64}/g)!.join("\n")}\n-----END ${label}-----\n`;
  return {
    sa: { client_email: "bot@proyecto.iam.gserviceaccount.com", private_key: pem(await crypto.subtle.exportKey("pkcs8", pair.privateKey), "PRIVATE KEY") },
    publicPem: pem(await crypto.subtle.exportKey("spki", pair.publicKey), "PUBLIC KEY"),
  };
}

describe("Google Play", () => {
  it("firma el JWT de la cuenta de servicio (RS256) con el alcance correcto", async () => {
    const { sa, publicPem } = await serviceAccount();
    const jwt = await signServiceJwt(sa);
    const { payload } = await jwtVerify(jwt, await importSPKI(publicPem, "RS256"), { audience: "https://oauth2.googleapis.com/token" });
    expect(payload.iss).toBe(sa.client_email);
    expect(payload.scope).toBe("https://www.googleapis.com/auth/androidpublisher");
  });

  it("consulta la compra, la verifica y la consume (API simulada)", async () => {
    const { sa } = await serviceAccount();
    const calls: string[] = [];
    const fake: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.includes("oauth2")) return Response.json({ access_token: "AT", expires_in: 3600 });
      expect((init?.headers as Record<string, string>).authorization).toBe("Bearer AT");
      if (url.endsWith(":consume") || url.endsWith(":acknowledge")) return new Response(null, { status: 204 });
      if (url.includes("tokens/bueno")) return Response.json({ purchaseState: 0, consumptionState: 0, orderId: "GPA.1", obfuscatedExternalAccountId: U });
      return new Response("", { status: 404 });
    };
    const v = new GooglePlayVerifier(sa, "com.ataydefab.golduelo", fake);
    const gems = getProduct("gems_100")!;
    expect(await v.verify(gems, "bueno", U)).toEqual({ ok: true, orderId: "GPA.1" });
    expect(await v.verify(gems, "malo", U)).toEqual({ ok: false, reason: "unknown_purchase" });
    expect(await v.verify(gems, "bueno", "otro-usuario")).toEqual({ ok: false, reason: "wrong_account" });
    await v.finalize(gems, "bueno");
    await v.finalize(getProduct("remove_ads")!, "bueno");
    expect(calls.filter((c) => c.includes("oauth2"))).toHaveLength(1);
    expect(calls.some((c) => c.startsWith("POST") && c.endsWith("tokens/bueno:consume"))).toBe(true);
    expect(calls.some((c) => c.endsWith("remove_ads/tokens/bueno:acknowledge"))).toBe(true);
    expect(new GooglePlayApi(sa, "x").packageName).toBe("x");
  });

  it("rechaza compras canceladas, pendientes o ya consumidas", () => {
    expect(checkPurchase({ purchaseState: 1 }, U)).toBe("not_purchased");
    expect(checkPurchase({ purchaseState: 2 }, U)).toBe("not_purchased");
    expect(checkPurchase({ purchaseState: 0, consumptionState: 1 }, U)).toBe("already_consumed");
    expect(checkPurchase({ purchaseState: 0 }, U)).toBeNull();
  });

  it("las Edge Functions usan una copia idéntica de los productos y temporadas", () => {
    const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
    expect(read("../../../supabase/functions/_shared/products.ts")).toBe(read("../../../packages/shared/src/billing/products.ts"));
    expect(read("../../../supabase/functions/_shared/season.ts")).toBe(read("../../../packages/shared/src/progression/season.ts"));
  });
});

for (const [name, make] of [
  ["memoria", async (): Promise<Store> => new MemoryStore()],
  ["postgres", async (): Promise<Store> => new PgStore(await freshDb(), true)],
] as const) {
  describe(`compras y anuncios (${name})`, () => {
    let store: Store;
    let players: PlayerService;
    const verifier = new FakeVerifier();
    const NOW = Date.UTC(2026, 10, 28, 12);
    beforeEach(async () => {
      store = await make();
      await store.ensureUser(U);
      players = new PlayerService(store, undefined, () => NOW);
    });

    it("acredita gemas, quitar anuncios, paquete y pase premium; un token solo una vez", async () => {
      await players.grantPurchase(U, getProduct("gems_550")!, "test-ok-1", verifier);
      expect(await players.grantPurchase(U, getProduct("gems_550")!, "test-ok-1", verifier)).toEqual({ duplicate: true });
      await expect(players.grantPurchase(U, getProduct("gems_550")!, "falso", verifier)).rejects.toMatchObject({ code: "unknown_purchase" });
      await players.grantPurchase(U, getProduct("remove_ads")!, "test-ok-2", verifier);
      await store.apply(U, "own", "t", { items: ["ball_gold"] });
      await players.grantPurchase(U, getProduct("pack_gold")!, "test-ok-3", verifier);
      await players.grantPurchase(U, getProduct("pass_premium")!, "test-ok-4", verifier);
      const p = (await store.getPlayer(U))!;
      expect(p.gems).toBe(550);
      expect(p.noAds).toBe(true);
      expect(p.inventory.sort()).toEqual(["ball_gold", "outfit_gold", "trail_rainbow"]);
      expect(p.passes.find((x) => x.seasonId === seasonAt(NOW).id)?.premium).toBe(true);
    });

    it("anuncios: monedas con límite diario", async () => {
      const max = economy().ads.maxRewardedPerDay;
      for (let i = 0; i < max; i++) await players.adReward(U, "coins");
      await expect(players.adReward(U, "coins")).rejects.toMatchObject({ status: 429 });
      expect((await store.getPlayer(U))!.coins).toBe(max * economy().ads.rewardedCoins);
    });

    it("anuncio para cambiar las misiones diarias", async () => {
      const before = (await players.missions(U)).filter((m) => m.scope === "daily").map((m) => m.id);
      let changed = false;
      for (let i = 0; i < 4 && !changed; i++) {
        await players.adReward(U, "mission_reroll");
        const after = (await players.missions(U)).filter((m) => m.scope === "daily").map((m) => m.id);
        changed = after.join() !== before.join();
      }
      expect(changed).toBe(true);
      expect((await store.getPlayer(U))!.missions.find((m) => m.id === "_rerolls")?.period).toBe(dayKey(NOW));
    });

    it("anuncio para abrir un cofre ya (sin gemas)", async () => {
      await store.apply(U, "c", "t", { chest_add: { type: "magic", slot: 0 } });
      const chest = (await store.getPlayer(U))!.chests[0]!;
      const r = (await players.adReward(U, "chest_now", chest.id)) as { coins: number; gemsSpent: number };
      expect(r.gemsSpent).toBe(0);
      expect(r.coins).toBeGreaterThanOrEqual(economy().chests.magic.coins[0]);
      expect((await store.getPlayer(U))!.chests).toEqual([]);
    });
  });
}
