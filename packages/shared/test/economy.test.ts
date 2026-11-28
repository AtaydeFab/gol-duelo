import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CHARACTERS,
  chestDropOdds,
  gemsToOpen,
  nextRandom,
  rarityOdds,
  rollChest,
  rollChestType,
  upgradeCost,
  validateEconomy,
  type EconomyConfig,
} from "../src/index";

const cfg = JSON.parse(readFileSync(new URL("../../../apps/server/config/economy.json", import.meta.url), "utf8")) as EconomyConfig;
const rng = (seed: number) => {
  const s = { rng: seed };
  return () => nextRandom(s);
};

describe("configuración de economía", () => {
  it("el archivo del servidor es válido", () => {
    expect(validateEconomy(cfg)).toEqual([]);
  });
  it("detecta errores", () => {
    const bad = structuredClone(cfg);
    bad.upgrade.cards.pop();
    bad.chests.gold.coins = [10, 5];
    expect(validateEconomy(bad).length).toBe(2);
  });
  it("las probabilidades visibles suman 100 %", () => {
    const sum = (xs: { percent: number }[]) => Math.round(xs.reduce((a, x) => a + x.percent, 0));
    expect(sum(chestDropOdds(cfg))).toBe(100);
    expect(sum(rarityOdds(cfg))).toBe(100);
  });
});

describe("cofres", () => {
  it("el tipo de cofre respeta las probabilidades configuradas", () => {
    const r = rng(1);
    const count: Record<string, number> = {};
    for (let i = 0; i < 20000; i++) {
      const t = rollChestType(cfg, r);
      count[t] = (count[t] ?? 0) + 1;
    }
    for (const o of chestDropOdds(cfg)) expect(((count[o.key] ?? 0) / 20000) * 100).toBeCloseTo(o.percent, 0);
  });

  it("el contenido está dentro de los rangos y solo trae personajes reales", () => {
    const r = rng(2);
    for (let i = 0; i < 500; i++) {
      for (const type of ["wood", "silver", "gold", "magic"] as const) {
        const c = rollChest(cfg, type, r, ["ball_star"]);
        const d = cfg.chests[type];
        expect(c.coins).toBeGreaterThanOrEqual(d.coins[0]);
        expect(c.coins).toBeLessThanOrEqual(d.coins[1]);
        expect(c.gems).toBeGreaterThanOrEqual(d.gems[0]);
        expect(c.gems).toBeLessThanOrEqual(d.gems[1]);
        expect(c.cards.length).toBeGreaterThan(0);
        for (const card of c.cards) {
          expect(CHARACTERS.some((ch) => ch.id === card.character)).toBe(true);
          expect(card.amount).toBeGreaterThan(0);
        }
        expect(c.cosmetic === null || c.cosmetic === "ball_star").toBe(true);
      }
    }
  });

  it("es determinista con la misma semilla", () => {
    expect(rollChest(cfg, "gold", rng(9))).toEqual(rollChest(cfg, "gold", rng(9)));
  });

  it("sin cosméticos disponibles nunca da cosmético", () => {
    const r = rng(3);
    for (let i = 0; i < 200; i++) expect(rollChest(cfg, "magic", r, []).cosmetic).toBeNull();
  });

  it("abrir ya cuesta gemas según el tiempo restante", () => {
    expect(gemsToOpen(cfg, 0)).toBe(0);
    expect(gemsToOpen(cfg, 1)).toBe(1);
    expect(gemsToOpen(cfg, 600)).toBe(1);
    expect(gemsToOpen(cfg, 601)).toBe(2);
    expect(gemsToOpen(cfg, 43200)).toBe(72);
  });
});

describe("mejoras", () => {
  it("coste creciente y sin mejora en el nivel máximo", () => {
    expect(upgradeCost(cfg, 1)).toEqual({ cards: 5, coins: 20 });
    expect(upgradeCost(cfg, 9)).toEqual({ cards: 600, coins: 5000 });
    expect(upgradeCost(cfg, 10)).toBeNull();
    for (let l = 1; l < 9; l++) expect(upgradeCost(cfg, l + 1)!.coins).toBeGreaterThan(upgradeCost(cfg, l)!.coins);
  });
});
