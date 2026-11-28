import { describe, expect, it } from "vitest";
import { VERSION } from "@gol/shared";

describe("server", () => {
  it("resuelve el paquete compartido", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
