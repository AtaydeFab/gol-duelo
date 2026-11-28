import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  activeMissions,
  COSMETICS,
  dayKey,
  effectiveEquipped,
  missionProgress,
  passTier,
  pickMissions,
  seasonAt,
  weekKey,
  type EconomyConfig,
} from "../src/index";

const cfg = JSON.parse(readFileSync(new URL("../../../apps/server/config/economy.json", import.meta.url), "utf8")) as EconomyConfig;

describe("temporadas", () => {
  it("duran 4 semanas y se encadenan", () => {
    const a = seasonAt(Date.UTC(2026, 10, 28));
    expect(Date.parse(a.endsAt) - Date.parse(a.startsAt)).toBe(28 * 86_400_000);
    const b = seasonAt(Date.parse(a.endsAt));
    expect(b.number).toBe(a.number + 1);
    expect(b.startsAt).toBe(a.endsAt);
    expect(seasonAt(Date.UTC(2026, 0, 5)).id).toBe("S1");
  });
  it("claves de día y semana ISO", () => {
    expect(dayKey(Date.UTC(2026, 10, 28, 23))).toBe("2026-11-28");
    expect(weekKey(Date.UTC(2026, 10, 28))).toBe("2026-W48");
    expect(weekKey(Date.UTC(2027, 0, 1))).toBe("2026-W53");
  });
});

describe("misiones", () => {
  it("3 diarias y 3 semanales, deterministas por jugador y día", () => {
    const now = Date.UTC(2026, 10, 28);
    const a = activeMissions(cfg.missions, "u1", now);
    expect(a.filter((m) => m.scope === "daily")).toHaveLength(3);
    expect(a.filter((m) => m.scope === "weekly")).toHaveLength(3);
    expect(activeMissions(cfg.missions, "u1", now)).toEqual(a);
    expect(new Set(a.map((m) => m.id)).size).toBe(6);
  });
  it("cambian con otra tirada", () => {
    const pool = cfg.missions.daily.pool;
    const sets = new Set([0, 1, 2, 3, 4].map((r) => pickMissions(pool, 3, "u", "d", r).map((m) => m.id).join()));
    expect(sets.size).toBeGreaterThan(1);
  });
  it("progreso por tipo", () => {
    const s = { outcome: "win" as const, goals: 3, conceded: 0, headers: 2, abilities: 1 };
    expect(missionProgress("play", s)).toBe(1);
    expect(missionProgress("win", s)).toBe(1);
    expect(missionProgress("goals", s)).toBe(3);
    expect(missionProgress("headers", s)).toBe(2);
    expect(missionProgress("cleanSheet", s)).toBe(1);
    expect(missionProgress("cleanSheet", { ...s, conceded: 1 })).toBe(0);
    expect(missionProgress("win", { ...s, outcome: "loss" })).toBe(0);
  });
});

describe("pase", () => {
  it("nivel según la experiencia, con tope", () => {
    expect(passTier(cfg.pass, 0)).toBe(0);
    expect(passTier(cfg.pass, 250)).toBe(2);
    expect(passTier(cfg.pass, 1e9)).toBe(cfg.pass.tiers.length);
  });
});

describe("cosméticos", () => {
  it("ids únicos y equipados válidos", () => {
    expect(new Set(COSMETICS.map((c) => c.id)).size).toBe(COSMETICS.length);
    expect(effectiveEquipped({ ball: "ball_gold", trail: "ball_neon" }, [])).toMatchObject({ ball: "ball_classic", trail: "trail_none" });
    expect(effectiveEquipped({ ball: "ball_gold" }, ["ball_gold"]).ball).toBe("ball_gold");
  });
});
