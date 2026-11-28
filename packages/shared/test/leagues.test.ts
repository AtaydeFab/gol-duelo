import { describe, expect, it } from "vitest";
import { leagueFor, LEAGUES, nextLeague, trophyDelta } from "../src/index";

describe("ligas", () => {
  it("cinco ligas en orden: Bronce, Plata, Oro, Diamante, Leyenda", () => {
    expect(LEAGUES.map((l) => l.id)).toEqual(["bronze", "silver", "gold", "diamond", "legend"]);
    expect(leagueFor(0).id).toBe("bronze");
    expect(leagueFor(399).id).toBe("bronze");
    expect(leagueFor(400).id).toBe("silver");
    expect(leagueFor(1000).id).toBe("gold");
    expect(leagueFor(1800).id).toBe("diamond");
    expect(leagueFor(5000).id).toBe("legend");
    expect(nextLeague(450)?.id).toBe("gold");
    expect(nextLeague(9999)).toBeNull();
  });
});

describe("trofeos", () => {
  it("ganar suma y perder resta", () => {
    expect(trophyDelta(500, 500, "win")).toBe(30);
    expect(trophyDelta(500, 500, "loss")).toBe(-25);
    expect(trophyDelta(500, 500, "draw")).toBe(0);
  });
  it("ganar a alguien más fuerte da más y perder con alguien más débil quita más", () => {
    expect(trophyDelta(500, 700, "win")).toBeGreaterThan(30);
    expect(trophyDelta(700, 500, "win")).toBeLessThan(30);
    expect(trophyDelta(700, 500, "loss")).toBeLessThan(-25);
  });
  it("el ajuste está acotado", () => {
    expect(trophyDelta(0, 10000, "win")).toBe(40);
    expect(trophyDelta(10000, 0, "win")).toBe(20);
  });
  it("los nuevos pierden la mitad", () => {
    expect(trophyDelta(100, 100, "loss")).toBe(-12);
  });
});
