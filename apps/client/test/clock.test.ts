import { describe, expect, it } from "vitest";
import { allKeys } from "../src/i18n";
import { formatClock } from "../src/format";

describe("i18n", () => {
  it("inglés y español tienen las mismas claves", () => {
    expect(allKeys("en").sort()).toEqual(allKeys("es").sort());
  });
});

describe("reloj", () => {
  it("formatea ticks", () => {
    expect(formatClock(2700)).toBe("1:30");
    expect(formatClock(1)).toBe("0:01");
    expect(formatClock(0)).toBe("0:00");
  });
});
