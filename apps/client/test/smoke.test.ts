import { describe, expect, it } from "vitest";
import { GAME_NAME } from "@gol/shared";

describe("client", () => {
  it("resuelve el paquete compartido", () => {
    expect(GAME_NAME).toBeTypeOf("string");
  });
});
