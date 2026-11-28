import { beforeEach, describe, expect, it } from "vitest";
import { MemoryStore } from "../../src/data/MemoryStore";
import { PgStore } from "../../src/data/PgStore";
import { ConflictError, type Store } from "../../src/data/types";
import { freshDb } from "./harness";

const A = "00000000-0000-4000-8000-0000000000a1";
const B = "00000000-0000-4000-8000-0000000000b2";
const C = "00000000-0000-4000-8000-0000000000c3";

const factories: [string, () => Promise<Store>][] = [
  ["MemoryStore", async () => new MemoryStore()],
  ["PgStore (PGlite)", async () => new PgStore(await freshDb(), true)],
];

for (const [name, make] of factories) {
  describe(`contrato del almacén: ${name}`, () => {
    let s: Store;
    beforeEach(async () => {
      s = await make();
      for (const id of [A, B, C]) await s.ensureUser(id);
    });

    it("perfil inicial", async () => {
      const p = (await s.getPlayer(A))!;
      expect(p.trophies).toBe(0);
      expect(p.coins).toBe(0);
      expect(p.characters).toEqual({ rayo: { level: 1, cards: 0 } });
      expect(p.friendCode).toMatch(/^[0-9A-F]{8}$/);
      expect(await s.getPlayer("00000000-0000-4000-8000-000000000999")).toBeNull();
    });

    it("aplicar es idempotente", async () => {
      expect(await s.apply(A, "op1", "test", { coins: 5 })).toEqual({ applied: true });
      expect((await s.apply(A, "op1", "test", { coins: 5 })).applied).toBe(false);
      expect((await s.getPlayer(A))!.coins).toBe(5);
    });

    it("rechaza saldos negativos sin aplicar nada", async () => {
      await expect(s.apply(A, "x", "shop", { coins: -1, items: ["hat"] })).rejects.toBeInstanceOf(ConflictError);
      const p = (await s.getPlayer(A))!;
      expect(p.coins).toBe(0);
      expect(p.inventory).toEqual([]);
    });

    it("partido: trofeos, estadísticas y nunca bajo cero", async () => {
      await s.apply(A, "m1", "match", { trophies: 30, stats: { wins: 1 }, match: { match_id: "m1", result: "win" } });
      await s.apply(A, "m2", "match", { trophies: -100, stats: { losses: 1 }, match: { match_id: "m2", result: "loss" } });
      const p = (await s.getPlayer(A))!;
      expect(p.trophies).toBe(0);
      expect(p.bestTrophies).toBe(30);
      expect(p.wins).toBe(1);
      expect(p.losses).toBe(1);
    });

    it("cofres de principio a fin", async () => {
      await s.apply(A, "c", "match", { chest_add: { type: "silver", slot: 2 } });
      const chest = (await s.getPlayer(A))!.chests[0]!;
      expect(chest).toMatchObject({ type: "silver", slot: 2, state: "locked", unlockAt: null });
      await expect(s.apply(A, "early", "open", { chest_remove: { id: chest.id, require_ready: true } })).rejects.toBeInstanceOf(ConflictError);
      await s.apply(A, "u", "unlock", { chest_unlock: { id: chest.id, unlock_at: new Date(Date.now() - 5).toISOString() } });
      expect((await s.getPlayer(A))!.chests[0]!.state).toBe("unlocking");
      await s.apply(A, "o", "open", { chest_remove: { id: chest.id, require_ready: true }, coins: 7 });
      await expect(s.apply(A, "o2", "open", { chest_remove: { id: chest.id, require_ready: true }, coins: 7 })).rejects.toBeInstanceOf(ConflictError);
      const p = (await s.getPlayer(A))!;
      expect(p.chests).toEqual([]);
      expect(p.coins).toBe(7);
    });

    it("personajes, nivel esperado y cosméticos únicos", async () => {
      await s.apply(A, "g", "t", { coins: 500, characters: [{ id: "canon", cards: 20 }] });
      await s.apply(A, "up", "upgrade", { coins: -100, characters: [{ id: "canon", cards: -10, level_from: 1, level_to: 2 }] });
      await expect(s.apply(A, "up2", "upgrade", { characters: [{ id: "canon", level_from: 1, level_to: 2 }] })).rejects.toBeInstanceOf(ConflictError);
      await s.apply(A, "i1", "shop", { items: ["ball_fire"] });
      await expect(s.apply(A, "i2", "shop", { items: ["ball_fire"] })).rejects.toBeInstanceOf(ConflictError);
      const p = (await s.getPlayer(A))!;
      expect(p.characters.canon).toEqual({ level: 2, cards: 10 });
      expect(p.coins).toBe(400);
      expect(p.inventory).toEqual(["ball_fire"]);
    });

    it("pase y misiones", async () => {
      await s.apply(A, "x", "m", { pass: { season_id: "s1", xp: 120 }, missions: [{ id: "play3", period: "d1", progress: 2 }] });
      await s.apply(A, "cf", "pass", { pass: { season_id: "s1", claim_free: 0 } });
      await expect(s.apply(A, "cf2", "pass", { pass: { season_id: "s1", claim_free: 0 } })).rejects.toBeInstanceOf(ConflictError);
      await expect(s.apply(A, "cp", "pass", { pass: { season_id: "s1", claim_premium: 0 } })).rejects.toBeInstanceOf(ConflictError);
      await s.apply(A, "mc", "mission", { missions: [{ id: "play3", period: "d1", claim: true }] });
      await expect(s.apply(A, "mc2", "mission", { missions: [{ id: "play3", period: "d1", claim: true }] })).rejects.toBeInstanceOf(ConflictError);
      const p = (await s.getPlayer(A))!;
      expect(p.passes).toEqual([{ seasonId: "s1", xp: 120, premium: false, claimedFree: [0], claimedPremium: [] }]);
      expect(p.missions).toEqual([{ id: "play3", period: "d1", progress: 2, claimed: true }]);
    });

    it("perfil propio, equipado y anuncios", async () => {
      await s.updateProfile(A, { displayName: "Ana", country: "MX" });
      await s.apply(A, "p", "t", { profile: { no_ads: true, selected_character: "brasa", equipped: { ball: "ball_fire" } } });
      const p = (await s.getPlayer(A))!;
      expect(p).toMatchObject({ displayName: "Ana", country: "MX", noAds: true, selectedCharacter: "brasa", equipped: { ball: "ball_fire" } });
    });

    it("ranking global y por país", async () => {
      await s.updateProfile(A, { country: "MX" });
      await s.updateProfile(B, { country: "AR" });
      await s.updateProfile(C, { country: "MX" });
      await s.apply(A, "1", "m", { trophies: 100 });
      await s.apply(B, "1", "m", { trophies: 300 });
      await s.apply(C, "1", "m", { trophies: 200 });
      const global = await s.leaderboard({ limit: 10 });
      expect(global.map((e) => [e.userId, e.rank])).toEqual([
        [B, 1],
        [C, 2],
        [A, 3],
      ]);
      const mx = await s.leaderboard({ country: "MX", limit: 10 });
      expect(mx.map((e) => [e.userId, e.rank])).toEqual([
        [C, 1],
        [A, 2],
      ]);
      expect(await s.rankOf(A)).toEqual({ global: 3, country: 2 });
      expect((await s.leaderboard({ limit: 1 })).length).toBe(1);
    });

    it("amigos", async () => {
      const code = (await s.getPlayer(B))!.friendCode;
      const found = await s.findByFriendCode(code.toLowerCase());
      expect(found?.userId).toBe(B);
      await s.requestFriend(A, B);
      await s.requestFriend(A, B);
      await s.requestFriend(B, A);
      expect(await s.friends(A)).toMatchObject([{ userId: B, status: "pending", incoming: false }]);
      expect(await s.friends(B)).toMatchObject([{ userId: A, status: "pending", incoming: true }]);
      await s.acceptFriend(B, A);
      expect((await s.friends(A))[0]!.status).toBe("accepted");
      await s.removeFriend(A, B);
      expect(await s.friends(B)).toEqual([]);
      await expect(s.requestFriend(A, A)).rejects.toBeInstanceOf(ConflictError);
    });

    it("compras: un token solo se acredita una vez", async () => {
      await s.apply(A, "p1", "purchase", { gems: 50, purchase: { product_id: "gems", token: "T1" } });
      await expect(s.apply(A, "p2", "purchase", { gems: 50, purchase: { product_id: "gems", token: "T1" } })).rejects.toBeInstanceOf(ConflictError);
      expect((await s.getPlayer(A))!.gems).toBe(50);
    });
  });
}

for (const [name, make] of factories) {
  describe(`borrar cuenta: ${name}`, () => {
    it("elimina el perfil y sus datos", async () => {
      const s = await make();
      await s.ensureUser(A);
      await s.ensureUser(B);
      await s.apply(A, "x", "t", { coins: 10, items: ["ball_neon"], chest_add: { type: "wood", slot: 0 } });
      await s.requestFriend(A, B);
      await s.deleteUser(A);
      expect(await s.getPlayer(A)).toBeNull();
      expect(await s.friends(B)).toEqual([]);
      expect((await s.leaderboard({ limit: 10 })).map((e) => e.userId)).toEqual([B]);
    });
  });
}

describe("cuentas borradas no reaparecen", () => {
  it("memoria: ensureUser no recrea una cuenta borrada", async () => {
    const s = new MemoryStore();
    await s.ensureUser(A);
    await s.deleteUser(A);
    await s.ensureUser(A);
    expect(await s.getPlayer(A)).toBeNull();
  });
  it("postgres en producción: el servidor nunca crea usuarios de Auth", async () => {
    const db = await freshDb();
    const s = new PgStore(db);
    await s.ensureUser(A);
    expect(await s.getPlayer(A)).toBeNull();
  });
});
