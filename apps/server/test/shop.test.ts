import { beforeEach, describe, expect, it } from "vitest";
import { activeMissions, seasonAt } from "@gol/shared";
import { MemoryStore } from "../src/data/MemoryStore";
import { PgStore } from "../src/data/PgStore";
import type { Store } from "../src/data/types";
import { economy } from "../src/game/economy";
import { GameService } from "../src/game/GameService";
import { defaultCosmeticSource, PlayerService } from "../src/game/PlayerService";
import { freshDb } from "./db/harness";

const U = "00000000-0000-4000-8000-000000000456";
const NOW = Date.UTC(2026, 10, 28, 15);

function result(roomId: string, winner: 0 | 1, score: [number, number], stats = { headers: 0, abilities: 0 }) {
  return {
    roomId,
    ranked: true,
    vsBot: true,
    winner,
    score,
    reason: "finished" as const,
    players: [
      { userId: U, name: "Yo", trophies: 0, characterLevel: 1, country: null, character: "rayo", isBot: false },
      { userId: null, name: "Bot", trophies: 0, characterLevel: 1, country: null, character: "canon", isBot: true },
    ] as [never, never],
    durationTicks: 2700,
    stats: [stats, { headers: 0, abilities: 0 }] as [typeof stats, typeof stats],
  };
}

for (const [name, make] of [
  ["memoria", async (): Promise<Store> => new MemoryStore()],
  ["postgres", async (): Promise<Store> => new PgStore(await freshDb(), true)],
] as const) {
  describe(`tienda, misiones y pase (${name})`, () => {
    let store: Store;
    let players: PlayerService;
    let games: GameService;
    beforeEach(async () => {
      store = await make();
      await store.ensureUser(U);
      players = new PlayerService(store, undefined, () => NOW);
      games = new GameService(store, () => NOW);
    });

    it("comprar con monedas o gemas, una sola vez", async () => {
      await expect(players.buy(U, "ball_beach")).rejects.toMatchObject({ code: "not_enough_coins" });
      await store.apply(U, "g", "t", { coins: 300, gems: 100 });
      await players.buy(U, "ball_beach");
      await expect(players.buy(U, "ball_beach")).rejects.toMatchObject({ code: "already_owned" });
      await players.buy(U, "ball_gold");
      await expect(players.buy(U, "trail_rainbow")).rejects.toMatchObject({ code: "not_enough_gems" });
      await expect(players.buy(U, "no_existe")).rejects.toMatchObject({ code: "not_for_sale" });
      const p = (await store.getPlayer(U))!;
      expect(p.coins).toBe(50);
      expect(p.gems).toBe(0);
      expect(p.inventory.sort()).toEqual(["ball_beach", "ball_gold"]);
    });

    it("equipar solo lo que tiene (o los predeterminados)", async () => {
      await expect(players.equip(U, "ball_neon")).rejects.toMatchObject({ code: "not_owned" });
      await store.apply(U, "g", "t", { items: ["ball_neon"] });
      await players.equip(U, "ball_neon");
      await players.equip(U, "trail_none");
      expect((await store.getPlayer(U))!.equipped).toMatchObject({ ball: "ball_neon", trail: "trail_none" });
    });

    it("los cofres solo ofrecen cosméticos que no tiene", async () => {
      await store.apply(U, "g", "t", { items: ["ball_neon"] });
      const list = defaultCosmeticSource.chestCosmetics((await store.getPlayer(U))!);
      expect(list).not.toContain("ball_neon");
      expect(list).not.toContain("ball_gold");
      expect(list.length).toBeGreaterThan(5);
    });

    it("los partidos avanzan misiones y dan XP de pase; reclamar una sola vez", async () => {
      for (let i = 0; i < 5; i++) await games.report(result(`m${i}`, 0, [3, 0], { headers: 2, abilities: 1 }));
      const missions = await players.missions(U);
      expect(missions).toHaveLength(6);
      const daily = missions.filter((m) => m.scope === "daily");
      for (const m of daily) expect(m.progress).toBe(m.target);
      const first = daily[0]!;
      const before = (await store.getPlayer(U))!.coins;
      expect(await players.claimMission(U, first.id)).toEqual({ coins: first.coins, passXp: first.passXp });
      await expect(players.claimMission(U, first.id)).rejects.toMatchObject({ code: "already_claimed" });
      expect((await store.getPlayer(U))!.coins).toBe(before + first.coins);
      const pass = await players.pass(U);
      expect(pass.season.id).toBe(seasonAt(NOW).id);
      expect(pass.xp).toBe(5 * economy().pass.matchXp.win + first.passXp);
    });

    it("una misión incompleta no se puede reclamar", async () => {
      const m = activeMissions(economy().missions, U, NOW).find((x) => x.target > 1)!;
      await expect(players.claimMission(U, m.id)).rejects.toMatchObject({ code: "mission_incomplete" });
    });

    it("pase: niveles gratis según XP; premium exige pase premium", async () => {
      await store.apply(U, "xp", "t", { pass: { season_id: seasonAt(NOW).id, xp: 250 } });
      expect((await players.pass(U)).tier).toBe(2);
      await players.claimPassTier(U, 0, "free");
      await expect(players.claimPassTier(U, 0, "free")).rejects.toMatchObject({ code: "already_claimed" });
      await expect(players.claimPassTier(U, 2, "free")).rejects.toMatchObject({ code: "tier_locked" });
      await expect(players.claimPassTier(U, 0, "premium")).rejects.toMatchObject({ code: "premium_required" });
      await store.apply(U, "prem", "purchase", { pass: { season_id: seasonAt(NOW).id, premium: true } });
      await players.claimPassTier(U, 0, "premium");
      const info = await players.pass(U);
      expect(info.claimedFree).toEqual([0]);
      expect(info.claimedPremium).toEqual([0]);
    });
  });
}
