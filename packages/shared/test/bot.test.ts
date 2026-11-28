import { describe, expect, it } from "vitest";
import { BotBrain, createMatch, INPUT_MASK, isValidInput, profileForSkill, runBotMatch, stateHash, stepMatch, BOT_PROFILES } from "../src/index";
import { config } from "./helpers";

describe("bot", () => {
  it("devuelve siempre entradas válidas y no modifica el estado", () => {
    const cfg = config();
    const s = createMatch(cfg);
    const bot = new BotBrain(1, 3, 5);
    for (let i = 0; i < 600; i++) {
      const h = stateHash(s);
      const input = bot.decide(s);
      expect(stateHash(s)).toBe(h);
      expect(isValidInput(input)).toBe(true);
      expect(input).toBeLessThanOrEqual(INPUT_MASK);
      stepMatch(s, [0, input], cfg);
    }
  });

  for (const d of [1, 2, 3] as const) {
    it(`nivel ${d}: mete goles a un rival quieto`, () => {
      const cfg = config();
      const s = createMatch(cfg);
      const bot = new BotBrain(0, d, 3);
      for (let i = 0; i < 1800; i++) stepMatch(s, [bot.decide(s), 0], cfg);
      expect(s.score[0]).toBeGreaterThanOrEqual(2);
    });
  }

  it("el difícil le gana casi siempre al fácil", () => {
    let wins = 0;
    for (let i = 0; i < 20; i++) {
      const swap = i % 2 === 1;
      const r = runBotMatch({ characters: ["escarcha", "escarcha"], difficulty: swap ? [1, 3] : [3, 1], seed: 50 + i });
      if (r.winner === (swap ? 1 : 0)) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(16);
  });

  it("el normal le gana a la mayoría de los fáciles", () => {
    let wins = 0;
    for (let i = 0; i < 20; i++) {
      const swap = i % 2 === 1;
      const r = runBotMatch({ characters: ["rayo", "rayo"], difficulty: swap ? [1, 2] : [2, 1], seed: 90 + i });
      if (r.winner === (swap ? 1 : 0)) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(12);
  });

  it("profileForSkill interpola entre niveles", () => {
    expect(profileForSkill(0)).toEqual(BOT_PROFILES[1]);
    expect(profileForSkill(1)).toEqual(BOT_PROFILES[3]);
    const mid = profileForSkill(0.25);
    expect(mid.aimError).toBeLessThan(BOT_PROFILES[1].aimError);
    expect(mid.aimError).toBeGreaterThan(BOT_PROFILES[2].aimError);
  });
});

describe("simulación corta bot contra bot", () => {
  it("60 partidos terminan sin errores", () => {
    const ids = ["rayo", "muralla", "canon", "brasa", "escarcha", "resorte", "iman", "titan"];
    for (let i = 0; i < 60; i++) {
      const r = runBotMatch({ characters: [ids[i % 8]!, ids[(i * 3 + 1) % 8]!], difficulty: [((i % 3) + 1) as 1 | 2 | 3, (((i + 1) % 3) + 1) as 1 | 2 | 3], seed: i });
      expect(["regular", "golden", "penalties"]).toContain(r.period);
      expect(r.ticks).toBeGreaterThanOrEqual(2700);
    }
  });
});
