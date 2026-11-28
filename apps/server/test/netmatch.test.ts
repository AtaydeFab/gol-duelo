import { describe, expect, it } from "vitest";
import { defaultMatchConfig, getCharacter, Input, PLAYER_SPEED, statsFor, type MatchConfig } from "@gol/shared";
import { MAX_INPUTS_PER_SECOND, MAX_QUEUE, NetMatch } from "../src/match/NetMatch";

function cfg(): MatchConfig {
  return defaultMatchConfig(
    [
      { stats: statsFor("rayo"), ability: getCharacter("rayo").ability },
      { stats: statsFor("canon"), ability: getCharacter("canon").ability },
    ],
    42,
  );
}

function started(): NetMatch {
  const m = new NetMatch(cfg());
  for (let i = 0; i < 50; i++) m.tick();
  expect(m.state.phase).toBe("play");
  return m;
}

describe("NetMatch", () => {
  it("aplica una entrada por tick en orden y confirma la secuencia", () => {
    const m = started();
    let now = 0;
    for (let s = 1; s <= 3; s++) expect(m.pushInput(0, { s, i: Input.RIGHT }, (now += 33))).toBe("ok");
    m.tick();
    expect(m.snapshot().ack[0]).toBe(1);
    m.tick();
    m.tick();
    const snap = m.snapshot();
    expect(snap.ack[0]).toBe(3);
    expect(snap.last[0]).toBe(Input.RIGHT);
    expect(snap.state.players[0].vx).toBeGreaterThan(0);
  });

  it("sin entradas nuevas repite la última", () => {
    const m = started();
    m.pushInput(0, { s: 1, i: Input.LEFT }, 0);
    for (let i = 0; i < 10; i++) m.tick();
    expect(m.state.players[0].vx).toBeLessThan(0);
  });

  it("rechaza entradas inválidas y cuenta infracciones", () => {
    const m = started();
    expect(m.pushInput(0, { s: 1, i: 999 }, 0)).toBe("invalid");
    expect(m.pushInput(0, { s: 1.5, i: 1 }, 0)).toBe("invalid");
    expect(m.pushInput(0, "hola", 0)).toBe("invalid");
    expect(m.pushInput(0, null, 0)).toBe("invalid");
    expect(m.pushInput(0, { s: 2, i: -1 }, 0)).toBe("invalid");
    expect(m.violations(0)).toBe(5);
    expect(m.violations(1)).toBe(0);
  });

  it("ignora secuencias repetidas o viejas", () => {
    const m = started();
    expect(m.pushInput(0, { s: 5, i: 1 }, 0)).toBe("ok");
    expect(m.pushInput(0, { s: 5, i: 2 }, 0)).toBe("stale");
    expect(m.pushInput(0, { s: 3, i: 2 }, 0)).toBe("stale");
  });

  it("limita la frecuencia de mensajes (inundación)", () => {
    const m = started();
    const verdicts = [];
    for (let s = 1; s <= MAX_INPUTS_PER_SECOND + 10; s++) verdicts.push(m.pushInput(0, { s, i: 0 }, 100));
    expect(verdicts.filter((v) => v === "flood").length).toBe(10);
    expect(m.pushInput(0, { s: 1000, i: 0 }, 1200)).toBe("ok");
  });

  it("la cola no crece sin límite", () => {
    const m = started();
    for (let s = 1; s <= 30; s++) m.pushInput(0, { s, i: 0 }, s * 40);
    m.tick();
    expect(m.snapshot().ack[0]).toBeGreaterThan(30 - MAX_QUEUE);
  });

  it("anti-trampa: mandar muchas entradas no hace correr más rápido de lo posible", () => {
    const m = started();
    const x0 = m.state.players[0].x;
    let s = 0;
    for (let t = 0; t < 30; t++) {
      for (let k = 0; k < 10; k++) m.pushInput(0, { s: ++s, i: Input.RIGHT }, t * 33);
      m.tick();
      expect(Math.abs(m.state.players[0].vx)).toBeLessThanOrEqual(PLAYER_SPEED * 2);
    }
    // En 1 s como mucho recorre la velocidad máxima (con sprint incluido).
    expect(m.state.players[0].x - x0).toBeLessThanOrEqual(PLAYER_SPEED * 1.6 * 1.1 + 1);
  });

  it("un bot controla su lado", () => {
    const m = started();
    m.setBot(1, 3, 7);
    const x0 = m.state.players[1].x;
    for (let i = 0; i < 60; i++) m.tick();
    expect(m.isBot(1)).toBe(true);
    expect(Math.abs(m.state.players[1].x - x0)).toBeGreaterThan(10);
  });

  it("en pausa no avanza", () => {
    const m = started();
    m.paused = true;
    const t = m.state.tick;
    m.tick();
    expect(m.state.tick).toBe(t);
  });

  it("abandono: gana el otro y se emite el evento de fin", () => {
    const m = started();
    m.forfeit(1);
    expect(m.ended).toBe(true);
    expect(m.state.winner).toBe(1);
    expect(m.snapshot().events).toContainEqual({ type: "ended", winner: 1 });
  });

  it("las instantáneas son serializables y reproducen el estado", () => {
    const m = started();
    const snap = JSON.parse(JSON.stringify(m.snapshot()));
    expect(snap.state.tick).toBe(m.state.tick);
    expect(snap.state.players[0].x).toBe(m.state.players[0].x);
  });
});
