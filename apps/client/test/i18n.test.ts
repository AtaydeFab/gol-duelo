import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHARACTERS, CHEST_TYPES, COSMETICS, KNOWN_POWERUPS, LEAGUES } from "@gol/shared";
import es from "../src/locales/es.json";
import en from "../src/locales/en.json";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
  });
}

describe("traducciones", () => {
  const used = new Set<string>();
  for (const f of files(join(__dirname, "../src"))) {
    for (const m of readFileSync(f, "utf8").matchAll(/\bt\(\s*"([a-zA-Z0-9_.]+)"/g)) if (!m[1]!.endsWith(".")) used.add(m[1]!);
  }

  it("todas las claves usadas en el código existen en ambos idiomas", () => {
    const missingEs = [...used].filter((k) => !(k in es));
    const missingEn = [...used].filter((k) => !(k in en));
    expect(missingEs).toEqual([]);
    expect(missingEn).toEqual([]);
    expect(used.size).toBeGreaterThan(50);
  });

  it("claves dinámicas (personajes, cofres, power-ups, cosméticos, ligas, rarezas)", () => {
    const dynamic = [
      ...CHARACTERS.map((c) => c.nameKey),
      ...CHEST_TYPES.map((c) => `chest.${c}`),
      ...KNOWN_POWERUPS.map((p) => `power.${p}`),
      ...COSMETICS.map((c) => `item.${c.id}`),
      ...LEAGUES.map((l) => l.nameKey),
      ...["common", "rare", "epic"].map((r) => `rarity.${r}`),
      ...["play", "win", "goals", "headers", "abilities", "cleanSheet"].map((k) => `mission.${k}`),
      ...["outfit", "ball", "celebration", "trail"].map((s) => `slot.${s}`),
    ];
    expect(dynamic.filter((k) => !(k in es) || !(k in en))).toEqual([]);
  });

  it("ningún texto vacío", () => {
    expect(Object.entries(es).filter(([, v]) => !String(v).trim())).toEqual([]);
    expect(Object.entries(en).filter(([, v]) => !String(v).trim())).toEqual([]);
  });
});
