import { describe, expect, it } from "vitest";
import { GAME_NAME } from "../src/index";

describe("shared", () => {
  it("exporta el nombre del juego", () => {
    expect(GAME_NAME).toBe("Gol Duelo");
  });
});
