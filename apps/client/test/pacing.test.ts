import { describe, expect, it } from "vitest";
import { MATCHES_PER_INTERSTITIAL, shouldShowInterstitial } from "../src/monetization/pacing";
import { TEST_IDS } from "../src/monetization/ads";

describe("anuncios intersticiales", () => {
  it("como máximo uno cada 3 partidos", () => {
    expect(MATCHES_PER_INTERSTITIAL).toBe(3);
    expect(shouldShowInterstitial(1, false, false)).toBe(false);
    expect(shouldShowInterstitial(2, false, false)).toBe(false);
    expect(shouldShowInterstitial(3, false, false)).toBe(true);
  });
  it("nunca a mitad de partido ni con 'Quitar anuncios'", () => {
    expect(shouldShowInterstitial(9, false, true)).toBe(false);
    expect(shouldShowInterstitial(9, true, false)).toBe(false);
  });
  it("por defecto usa los IDs de prueba de Google", () => {
    expect(TEST_IDS.rewarded).toMatch(/^ca-app-pub-3940256099942544\//);
    expect(TEST_IDS.interstitial).toMatch(/^ca-app-pub-3940256099942544\//);
  });
});
