import { beforeEach, describe, expect, it } from "vitest";
import { MemoryStore } from "../src/data/MemoryStore";
import { PgStore } from "../src/data/PgStore";
import type { Store } from "../src/data/types";
import { economy } from "../src/game/economy";
import { GameService } from "../src/game/GameService";
import { PlayerService } from "../src/game/PlayerService";
import { setServices } from "../src/services";
import { loadConfig } from "../src/config";
import { freshDb } from "./db/harness";

const U = "00000000-0000-4000-8000-000000000123";

function matchResult(roomId: string, winner: 0 | 1 | null, ranked = true) {
  return {
    roomId,
    ranked,
    vsBot: true,
    winner,
    score: [1, 0] as [number, number],
    reason: "finished" as const,
    players: [
      { userId: U, name: "Yo", trophies: 0, characterLevel: 1, country: null, character: "rayo", isBot: false },
      { userId: null, name: "Bot", trophies: 0, characterLevel: 1, country: null, character: "canon", isBot: true },
    ] as [never, never],
    durationTicks: 2700,
  };
}

for (const [name, make] of [
  ["memoria", async (): Promise<Store> => new MemoryStore()],
  ["postgres", async (): Promise<Store> => new PgStore(await freshDb(), true)],
] as const) {
  describe(`progreso del jugador (${name})`, () => {
    let store: Store;
    let now = Date.now();
    let players: PlayerService;
    let games: GameService;

    beforeEach(async () => {
      store = await make();
      await store.ensureUser(U);
      now = Date.now();
      players = new PlayerService(store, undefined, () => now);
      games = new GameService(store);
      setServices({ config: loadConfig({}), tokens: { verify: async () => null }, store, results: games });
    });

    it("ganar da monedas y un cofre; perder solo monedas; el amistoso no da nada", async () => {
      const won = await games.report(matchResult("r1", 0));
      expect(won[0]).toMatchObject({ outcome: "win", coins: economy().match.coins.win });
      expect(won[0]!.chest).not.toBeNull();
      const lost = await games.report(matchResult("r2", 1));
      expect(lost[0]).toMatchObject({ outcome: "loss", coins: economy().match.coins.loss, chest: null });
      const friendly = await games.report(matchResult("r3", 0, false));
      expect(friendly[0]).toMatchObject({ coins: 0, chest: null, trophies: 0 });
      const p = (await store.getPlayer(U))!;
      expect(p.coins).toBe(economy().match.coins.win + economy().match.coins.loss);
      expect(p.chests).toHaveLength(1);
    });

    it("con las 4 ranuras llenas ganar no da cofre pero sí trofeos", async () => {
      for (let i = 0; i < 5; i++) await games.report(matchResult(`w${i}`, 0));
      const p = (await store.getPlayer(U))!;
      expect(p.chests).toHaveLength(4);
      expect(new Set(p.chests.map((c) => c.slot))).toEqual(new Set([0, 1, 2, 3]));
      expect(p.trophies).toBe(150);
    });

    it("cofre: desbloquear (uno a la vez), esperar y abrir una sola vez", async () => {
      await games.report(matchResult("a", 0));
      await games.report(matchResult("b", 0));
      const [c1, c2] = (await store.getPlayer(U))!.chests;
      await players.unlockChest(U, c1!.id);
      await expect(players.unlockChest(U, c2!.id)).rejects.toMatchObject({ code: "another_unlocking" });
      await expect(players.openChest(U, c1!.id)).rejects.toMatchObject({ code: "not_ready" });
      now += economy().chests[c1!.type as "wood"].unlockSeconds * 1000 + 1000;
      // El almacén compara con la hora real: se adelanta la fecha guardada.
      await store.apply(U, "adelantar", "test", {});
      const before = (await store.getPlayer(U))!;
      const opened = await openWhenReady(store, players, U, c1!.id);
      expect(opened.coins).toBeGreaterThan(0);
      await expect(players.openChest(U, c1!.id)).rejects.toMatchObject({ status: 404 });
      const after = (await store.getPlayer(U))!;
      expect(after.coins).toBe(before.coins + opened.coins);
      expect(after.chests).toHaveLength(1);
      const cardTotal = (pd: typeof after) => Object.values(pd.characters).reduce((a, c) => a + c.cards, 0);
      expect(cardTotal(after) - cardTotal(before)).toBe(opened.cards.reduce((a, c) => a + c.amount, 0));
    });

    it("abrir ya con gemas cobra según el tiempo y falla sin gemas", async () => {
      await games.report(matchResult("g", 0));
      const chest = (await store.getPlayer(U))!.chests[0]!;
      await expect(players.openChest(U, chest.id, { payGems: true })).rejects.toMatchObject({ code: "not_enough_gems" });
      await store.apply(U, "gems", "test", { gems: 500 });
      const r = await players.openChest(U, chest.id, { payGems: true });
      const expected = Math.ceil(economy().chests[chest.type as "wood"].unlockSeconds / economy().speedUp.secondsPerGem);
      expect(r.gemsSpent).toBe(expected);
      expect((await store.getPlayer(U))!.gems).toBe(500 - expected + r.gems);
    });

    it("subir de nivel cuesta cartas y monedas y no se repite", async () => {
      await expect(players.upgradeCharacter(U, "rayo")).rejects.toMatchObject({ code: "not_enough_cards" });
      await store.apply(U, "seed", "test", { coins: 100, characters: [{ id: "rayo", cards: 12 }] });
      expect(await players.upgradeCharacter(U, "rayo")).toEqual({ level: 2 });
      const p = (await store.getPlayer(U))!;
      expect(p.characters.rayo).toEqual({ level: 2, cards: 7 });
      expect(p.coins).toBe(80);
      await expect(players.upgradeCharacter(U, "rayo")).rejects.toMatchObject({ code: "not_enough_cards" });
      await expect(players.upgradeCharacter(U, "titan")).rejects.toMatchObject({ code: "character_locked" });
    });

    it("solo se puede elegir un personaje desbloqueado", async () => {
      await expect(players.selectCharacter(U, "brasa")).rejects.toMatchObject({ code: "character_locked" });
      await store.apply(U, "c", "test", { characters: [{ id: "brasa", cards: 1 }] });
      await players.selectCharacter(U, "brasa");
      expect((await store.getPlayer(U))!.selectedCharacter).toBe("brasa");
    });
  });
}

/** El cofre está listo según la hora real de la base de datos: se reescribe su unlock_at al pasado. */
async function openWhenReady(store: Store, players: PlayerService, user: string, chestId: string) {
  if (store instanceof MemoryStore) {
    const p = (store as unknown as { players: Map<string, { chests: { id: string; unlockAt: string | null }[] }> }).players.get(user)!;
    p.chests.find((c) => c.id === chestId)!.unlockAt = new Date(Date.now() - 1000).toISOString();
  } else {
    const db = (store as unknown as { db: { query: (q: string, p: unknown[]) => Promise<unknown> } }).db;
    await db.query("update public.chests set unlock_at = now() - interval '1 second' where id = $1", [chestId]);
  }
  return players.openChest(user, chestId);
}
