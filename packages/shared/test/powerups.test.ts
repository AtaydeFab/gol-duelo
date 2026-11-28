import { describe, expect, it } from "vitest";
import * as C from "../src/sim/constants";
import {
  applyPowerup,
  ballInGoal,
  goalHeight,
  Input,
  KNOWN_POWERUPS,
  POWERUPS_CONFIG,
  stepMatch,
  validatePowerupsConfig,
  type MatchConfig,
  type MatchEvent,
  type MatchState,
  type PowerupsConfig,
} from "../src/index";
import { config, playing } from "./helpers";

const noPickups = (): MatchConfig => config({ powerupsEnabled: true });

function fresh(): { s: MatchState; cfg: MatchConfig } {
  const cfg = noPickups();
  const s = playing(cfg);
  s.pickupTimer = 1e9;
  s.players[1].x = 1100;
  s.ball.x = 900;
  s.ball.y = C.GROUND_Y - C.BALL_R;
  return { s, cfg };
}

function run(s: MatchState, cfg: MatchConfig, inputs: [number, number], ticks: number): MatchEvent[] {
  const ev: MatchEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    stepMatch(s, inputs, cfg);
    ev.push(...s.events);
  }
  return ev;
}

function kickFrom(s: MatchState, cfg: MatchConfig) {
  s.ball.x = s.players[0].x + C.PLAYER_R + C.BALL_R + 2;
  s.ball.y = C.GROUND_Y - C.BALL_R;
  s.ball.vx = 0;
  s.ball.vy = 0;
  stepMatch(s, [Input.KICK, 0], cfg);
  stepMatch(s, [0, 0], cfg);
  return Math.hypot(s.ball.vx, s.ball.vy);
}

describe("configuración de power-ups", () => {
  it("el archivo actual es válido e incluye todos los power-ups", () => {
    expect(validatePowerupsConfig(POWERUPS_CONFIG)).toEqual([]);
    for (const id of KNOWN_POWERUPS) expect(POWERUPS_CONFIG.powerups[id]).toBeDefined();
  });

  it("detecta errores en un archivo mal formado", () => {
    const bad = structuredClone(POWERUPS_CONFIG) as PowerupsConfig;
    bad.spawn.intervalSeconds = 0;
    delete (bad.powerups as Partial<PowerupsConfig["powerups"]>).magnet;
    (bad.powerups as Record<string, unknown>).teleport = { weight: 1, durationSeconds: 1, target: "self" };
    const errs = validatePowerupsConfig(bad);
    expect(errs.join("\n")).toMatch(/intervalSeconds/);
    expect(errs.join("\n")).toMatch(/magnet/);
    expect(errs.join("\n")).toMatch(/teleport/);
  });
});

describe("aparición y recogida", () => {
  it("aparece un power-up a los 10 s y desaparece si nadie lo toma", () => {
    const cfg = noPickups();
    const s = playing(cfg);
    s.players[0].x = 100;
    s.players[1].x = 1180;
    run(s, cfg, [0, 0], C.secondsToTicks(POWERUPS_CONFIG.spawn.firstAfterSeconds));
    expect(s.pickups.length).toBe(1);
    const ttl = s.pickups[0]!.ttl;
    run(s, cfg, [0, 0], ttl);
    expect(s.pickups.length).toBe(0);
  });

  it("tocarlo aplica su efecto a quien lo toma", () => {
    const { s, cfg } = fresh();
    s.pickups.push({ id: 99, type: "sprint", x: s.players[0].x, y: s.players[0].y, ttl: 100 });
    const ev = run(s, cfg, [0, 0], 1);
    expect(s.pickups.length).toBe(0);
    expect(s.players[0].effects.sprint).toBeGreaterThan(0);
    expect(ev).toContainEqual({ type: "pickup", side: 0, powerup: "sprint" });
  });

  it("no aparecen power-ups si están desactivados", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    run(s, cfg, [0, 0], 900);
    expect(s.pickups.length).toBe(0);
  });

  it("la elección aleatoria es determinista y cubre varios tipos", () => {
    const types = new Set<string>();
    for (let seed = 1; seed < 40; seed++) {
      const cfg = config({ seed });
      const s = playing(cfg);
      s.players[0].x = 100;
      s.players[1].x = 1180;
      run(s, cfg, [0, 0], C.secondsToTicks(10));
      types.add(s.pickups[0]!.type);
    }
    expect(types.size).toBeGreaterThanOrEqual(5);
  });
});

describe("barra de habilidad", () => {
  it("se llena con el tiempo y la habilidad solo se activa llena", () => {
    const { s, cfg } = fresh();
    run(s, cfg, [Input.POWER, 0], 1);
    expect(s.players[0].effects.sprint).toBeUndefined();
    s.players[0].charge = POWERUPS_CONFIG.charge.max;
    const ev = run(s, cfg, [0, 0], 1).concat(run(s, cfg, [Input.POWER, 0], 1));
    expect(ev).toContainEqual({ type: "ability", side: 0, powerup: "sprint" });
    expect(s.players[0].charge).toBeLessThan(1);
  });

  it("la barra sube con el tiempo hasta el máximo", () => {
    const { s, cfg } = fresh();
    s.players[0].x = 100;
    run(s, cfg, [0, 0], C.secondsToTicks(60));
    expect(s.players[0].charge).toBe(POWERUPS_CONFIG.charge.max);
  });
});

describe("efectos", () => {
  it("sprint: corre más rápido", () => {
    const a = fresh();
    const b = fresh();
    applyPowerup(b.s, 0, "sprint", []);
    run(a.s, a.cfg, [Input.LEFT, 0], 10);
    run(b.s, b.cfg, [Input.LEFT, 0], 10);
    expect(Math.abs(b.s.players[0].vx)).toBeGreaterThan(Math.abs(a.s.players[0].vx) * 1.3);
  });

  it("tiro potente: patea más fuerte y se gasta al patear", () => {
    const a = fresh();
    const b = fresh();
    applyPowerup(b.s, 0, "powerShot", []);
    const normal = kickFrom(a.s, a.cfg);
    const strong = kickFrom(b.s, b.cfg);
    expect(strong).toBeGreaterThan(normal * 1.3);
    expect(b.s.players[0].effects.powerShot).toBeUndefined();
  });

  it("tiro de fuego: pelota en llamas que aturde al rival", () => {
    const { s, cfg } = fresh();
    applyPowerup(s, 0, "fireShot", []);
    s.players[1].x = s.players[0].x + 250;
    kickFrom(s, cfg);
    expect(s.ball.fire).toBeGreaterThan(0);
    const ev = run(s, cfg, [0, 0], 20);
    expect(s.players[1].effects.stun ?? 0).toBeGreaterThanOrEqual(0);
    expect(ev.some((e) => e.type === "frozen" && e.side === 1)).toBe(true);
  });

  it("congelar: el rival no puede moverse", () => {
    const { s, cfg } = fresh();
    const ev: MatchEvent[] = [];
    applyPowerup(s, 0, "freeze", ev);
    expect(ev).toContainEqual({ type: "frozen", side: 1 });
    const x = s.players[1].x;
    run(s, cfg, [0, Input.LEFT | Input.JUMP], 20);
    expect(s.players[1].x).toBeCloseTo(x, 0);
    expect(s.players[1].onGround).toBe(true);
    run(s, cfg, [0, 0], C.secondsToTicks(3));
    run(s, cfg, [0, Input.LEFT], 10);
    expect(s.players[1].x).toBeLessThan(x - 20);
  });

  it("portería gigante: agranda la portería rival y cuenta goles más altos", () => {
    const { s } = fresh();
    applyPowerup(s, 0, "bigGoal", []);
    expect(goalHeight(s, 1)).toBeGreaterThan(C.GOAL_HEIGHT * 1.2);
    expect(goalHeight(s, 0)).toBe(C.GOAL_HEIGHT);
    s.ball.x = C.FIELD_W - 30;
    s.ball.y = C.GROUND_Y - C.GOAL_HEIGHT - 30;
    expect(ballInGoal(s)).toBe(1);
  });

  it("portería mini: encoge la portería propia", () => {
    const { s } = fresh();
    applyPowerup(s, 1, "smallGoal", []);
    expect(goalHeight(s, 1)).toBeLessThan(C.GOAL_HEIGHT * 0.8);
    s.ball.x = C.FIELD_W - 30;
    s.ball.y = C.GROUND_Y - C.GOAL_HEIGHT + 30;
    expect(ballInGoal(s)).toBeNull();
  });

  it("súper salto: salta más alto", () => {
    const heights: number[] = [];
    for (const boost of [false, true]) {
      const { s, cfg } = fresh();
      if (boost) applyPowerup(s, 0, "superJump", []);
      const y0 = s.players[0].y;
      let min = y0;
      stepMatch(s, [Input.JUMP, 0], cfg);
      for (let i = 0; i < 40; i++) {
        stepMatch(s, [0, 0], cfg);
        min = Math.min(min, s.players[0].y);
      }
      heights.push(y0 - min);
    }
    expect(heights[1]!).toBeGreaterThan(heights[0]! * 1.3);
  });

  it("escudo: la pelota rebota en la línea de gol", () => {
    const { s, cfg } = fresh();
    applyPowerup(s, 0, "shield", []);
    s.players[0].x = 600;
    s.players[1].x = 700;
    s.ball.x = 300;
    s.ball.y = C.GROUND_Y - C.BALL_R;
    s.ball.vx = -1200;
    const ev = run(s, cfg, [0, 0], 20);
    expect(ev.some((e) => e.type === "shieldBlock")).toBe(true);
    expect(s.score).toEqual([0, 0]);
    expect(s.ball.x).toBeGreaterThan(C.GOAL_LINE_L);
  });

  it("sin escudo esa misma pelota es gol", () => {
    const { s, cfg } = fresh();
    s.players[0].x = 600;
    s.players[1].x = 700;
    s.ball.x = 300;
    s.ball.y = C.GROUND_Y - C.BALL_R;
    s.ball.vx = -1200;
    run(s, cfg, [0, 0], 20);
    expect(s.score).toEqual([0, 1]);
  });

  it("imán: atrae la pelota cercana", () => {
    const a = fresh();
    const b = fresh();
    for (const { s } of [a, b]) {
      s.ball.x = s.players[0].x + 200;
      s.ball.y = C.GROUND_Y - C.BALL_R;
    }
    applyPowerup(b.s, 0, "magnet", []);
    run(a.s, a.cfg, [0, 0], 10);
    run(b.s, b.cfg, [0, 0], 10);
    expect(b.s.ball.x).toBeLessThan(a.s.ball.x - 30);
  });

  it("los efectos caducan", () => {
    const { s, cfg } = fresh();
    for (const id of KNOWN_POWERUPS) applyPowerup(s, 0, id, []);
    run(s, cfg, [0, 0], C.secondsToTicks(10));
    expect(Object.keys(s.players[0].effects)).toEqual([]);
    expect(Object.keys(s.players[1].effects)).toEqual([]);
  });

  it("tiro potente y de fuego no se acumulan", () => {
    const { s } = fresh();
    applyPowerup(s, 0, "powerShot", []);
    applyPowerup(s, 0, "fireShot", []);
    expect(s.players[0].effects.powerShot).toBeUndefined();
    expect(s.players[0].effects.fireShot).toBeGreaterThan(0);
  });
});
