import { describe, expect, it } from "vitest";
import { Input } from "@gol/shared";
import { TapLatch } from "../src/game/tapLatch";

describe("TapLatch", () => {
  it("un toque soltado antes del tick cuenta una sola vez", () => {
    const l = new TapLatch();
    l.press(Input.KICK);
    expect(l.take(0)).toBe(Input.KICK);
    expect(l.take(0)).toBe(0);
  });

  it("combina lo retenido con lo que sigue presionado", () => {
    const l = new TapLatch();
    l.press(Input.JUMP);
    expect(l.take(Input.RIGHT)).toBe(Input.RIGHT | Input.JUMP);
  });

  it("no retiene el movimiento", () => {
    const l = new TapLatch();
    l.press(Input.LEFT | Input.POWER);
    expect(l.take(0)).toBe(Input.POWER);
  });
});
