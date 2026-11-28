import { describe, expect, it } from "vitest";
import * as C from "../src/sim/constants";
import { cloneMatch, createMatch, Input, stateHash, stepMatch, nextRandom } from "../src/index";
import { config, playing } from "./helpers";

function randomInputs(seed: number, n: number): [number, number][] {
  const r = { rng: seed };
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) out.push([Math.floor(nextRandom(r) * 32), Math.floor(nextRandom(r) * 32)]);
  return out;
}

describe("determinismo", () => {
  it("mismo estado inicial y mismas entradas producen el mismo resultado", () => {
    const cfg = config();
    const inputs = randomInputs(99, 3000);
    const a = createMatch(cfg);
    const b = createMatch(cfg);
    for (const inp of inputs) {
      stepMatch(a, inp, cfg);
      stepMatch(b, inp, cfg);
    }
    expect(stateHash(a)).toBe(stateHash(b));
    expect(a.tick).toBeGreaterThan(100);
  });

  it("clonar a mitad del partido y continuar da el mismo resultado", () => {
    const cfg = config();
    const inputs = randomInputs(7, 2000);
    const a = createMatch(cfg);
    let b = a;
    for (let i = 0; i < inputs.length; i++) {
      if (i === 900) b = cloneMatch(a);
      stepMatch(a, inputs[i]!, cfg);
      if (i >= 900 && b !== a) stepMatch(b, inputs[i]!, cfg);
    }
    expect(stateHash(b)).toBe(stateHash(a));
  });

  it("entradas distintas producen estados distintos", () => {
    const cfg = config();
    const a = createMatch(cfg);
    const b = createMatch(cfg);
    for (let i = 0; i < 200; i++) {
      stepMatch(a, [Input.RIGHT, 0], cfg);
      stepMatch(b, [Input.LEFT, 0], cfg);
    }
    expect(stateHash(a)).not.toBe(stateHash(b));
  });
});

describe("física", () => {
  it("la pelota cae, rebota y termina quieta en el suelo", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    s.players[0].x = 200;
    s.players[1].x = 1080;
    let bounces = 0;
    for (let i = 0; i < 300; i++) {
      stepMatch(s, [0, 0], cfg);
      bounces += s.events.filter((e) => e.type === "bounce").length;
    }
    expect(bounces).toBeGreaterThan(0);
    expect(s.ball.y).toBeCloseTo(C.GROUND_Y - C.BALL_R, 3);
    expect(Math.abs(s.ball.vy)).toBeLessThan(1);
  });

  it("los jugadores no salen de la cancha", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    for (let i = 0; i < 200; i++) stepMatch(s, [Input.LEFT | Input.JUMP, Input.RIGHT | Input.JUMP], cfg);
    for (const p of s.players) {
      expect(p.x).toBeGreaterThanOrEqual(C.PLAYER_R);
      expect(p.x).toBeLessThanOrEqual(C.FIELD_W - C.PLAYER_R);
      expect(p.y).toBeLessThanOrEqual(C.GROUND_Y - C.PLAYER_R + 1e-6);
      expect(p.y).toBeGreaterThan(0);
    }
  });

  it("saltar eleva al jugador y vuelve al suelo", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    const y0 = s.players[0].y;
    stepMatch(s, [Input.JUMP, 0], cfg);
    let minY = y0;
    for (let i = 0; i < 60; i++) {
      stepMatch(s, [0, 0], cfg);
      minY = Math.min(minY, s.players[0].y);
    }
    expect(y0 - minY).toBeGreaterThan(120);
    expect(s.players[0].onGround).toBe(true);
  });

  it("patear lanza la pelota hacia la portería rival", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    s.players[1].x = 1150;
    s.ball.x = s.players[0].x + C.PLAYER_R + C.BALL_R + 2;
    s.ball.y = C.GROUND_Y - C.BALL_R;
    stepMatch(s, [Input.KICK, 0], cfg);
    stepMatch(s, [Input.KICK, 0], cfg);
    expect(s.ball.vx).toBeGreaterThan(500);
    expect(s.ball.vy).toBeLessThan(0);
    expect(s.ball.lastTouch).toBe(0);
  });

  it("mantener pulsada la patada no repite la patada", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    let kicks = 0;
    for (let i = 0; i < 60; i++) {
      stepMatch(s, [Input.KICK, 0], cfg);
      if (s.players[0].kickTicks === C.KICK_TICKS) kicks++;
    }
    expect(kicks).toBe(1);
  });

  it("un cabezazo devuelve la pelota hacia adelante", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    const p = s.players[0];
    s.players[1].x = 1150;
    s.ball.x = p.x;
    s.ball.y = p.y - C.PLAYER_R - C.BALL_R - 30;
    s.ball.vx = 0;
    s.ball.vy = 400;
    let header = false;
    for (let i = 0; i < 10; i++) {
      stepMatch(s, [0, 0], cfg);
      if (s.events.some((e) => e.type === "header")) header = true;
    }
    expect(header).toBe(true);
    expect(s.ball.vx).toBeGreaterThan(0);
  });

  it("chilena: patear en el aire con la pelota encima", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    const p = s.players[0];
    s.players[1].x = 1150;
    p.y = 400;
    p.onGround = false;
    p.vy = 0;
    s.ball.x = p.x;
    s.ball.y = p.y - C.PLAYER_R - C.BALL_R + 5;
    s.ball.vy = 0;
    stepMatch(s, [Input.KICK, 0], cfg);
    expect(s.events.some((e) => e.type === "chilena")).toBe(true);
    expect(s.ball.vx).toBeGreaterThan(500);
  });

  it("la pelota rebota en el travesaño", () => {
    const cfg = config({ powerupsEnabled: false });
    const s = playing(cfg);
    s.players[0].x = 600;
    s.players[1].x = 700;
    s.ball.x = 40;
    s.ball.y = C.GROUND_Y - C.GOAL_HEIGHT - C.CROSSBAR_THICKNESS - 60;
    s.ball.vx = 0;
    s.ball.vy = 300;
    for (let i = 0; i < 6; i++) stepMatch(s, [0, 0], cfg);
    expect(s.ball.y).toBeLessThan(C.GROUND_Y - C.GOAL_HEIGHT - C.CROSSBAR_THICKNESS);
    expect(s.score).toEqual([0, 0]);
  });
});
