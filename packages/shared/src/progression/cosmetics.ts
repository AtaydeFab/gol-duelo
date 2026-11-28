/**
 * Catálogo de cosméticos. Solo cambian el aspecto: nunca dan ventaja.
 * Los precios viven en la economía del servidor (`shop` en economy.json).
 */
export type CosmeticSlot = "outfit" | "ball" | "celebration" | "trail";

export interface CosmeticDef {
  id: string;
  slot: CosmeticSlot;
  /** Colores para dibujarlo por código. */
  colors: number[];
  /** Puede salir en cofres. */
  inChests: boolean;
}

export const DEFAULT_EQUIPPED: Record<CosmeticSlot, string> = {
  outfit: "outfit_default",
  ball: "ball_classic",
  celebration: "cele_confetti",
  trail: "trail_none",
};

export const COSMETICS: readonly CosmeticDef[] = [
  { id: "outfit_default", slot: "outfit", colors: [], inChests: false },
  { id: "outfit_red", slot: "outfit", colors: [0xd62828, 0xffffff], inChests: true },
  { id: "outfit_sky", slot: "outfit", colors: [0x8ecae6, 0x023047], inChests: true },
  { id: "outfit_lime", slot: "outfit", colors: [0xb5e48c, 0x1e6091], inChests: true },
  { id: "outfit_night", slot: "outfit", colors: [0x22223b, 0xf2e9e4], inChests: true },
  { id: "outfit_gold", slot: "outfit", colors: [0xffc300, 0x000814], inChests: false },
  { id: "ball_classic", slot: "ball", colors: [0xffffff, 0x222222], inChests: false },
  { id: "ball_beach", slot: "ball", colors: [0xffffff, 0xf77f00], inChests: true },
  { id: "ball_neon", slot: "ball", colors: [0x80ffdb, 0x5e60ce], inChests: true },
  { id: "ball_lava", slot: "ball", colors: [0xff7b00, 0x370617], inChests: true },
  { id: "ball_gold", slot: "ball", colors: [0xffd60a, 0x7f5539], inChests: false },
  { id: "cele_confetti", slot: "celebration", colors: [0xffd23f, 0xe63946, 0x48cae4, 0x8ac926], inChests: false },
  { id: "cele_hearts", slot: "celebration", colors: [0xff4d6d, 0xff8fa3], inChests: true },
  { id: "cele_stars", slot: "celebration", colors: [0xffd60a, 0xffffff], inChests: true },
  { id: "cele_ice", slot: "celebration", colors: [0x90e0ef, 0xcaf0f8, 0xffffff], inChests: true },
  { id: "trail_none", slot: "trail", colors: [], inChests: false },
  { id: "trail_rainbow", slot: "trail", colors: [0xe63946, 0xf77f00, 0xffd23f, 0x8ac926, 0x48cae4, 0x9d4edd], inChests: true },
  { id: "trail_smoke", slot: "trail", colors: [0xadb5bd, 0x6c757d], inChests: true },
  { id: "trail_comet", slot: "trail", colors: [0x48cae4, 0xffffff], inChests: true },
];

export function getCosmetic(id: string): CosmeticDef | undefined {
  return COSMETICS.find((c) => c.id === id);
}

export function isDefaultCosmetic(id: string): boolean {
  return Object.values(DEFAULT_EQUIPPED).includes(id);
}

/** Cosmético equipado efectivo (vuelve al predeterminado si no lo tiene). */
export function effectiveEquipped(equipped: Record<string, string> | undefined, owned: readonly string[]): Record<CosmeticSlot, string> {
  const out = { ...DEFAULT_EQUIPPED };
  for (const slot of Object.keys(DEFAULT_EQUIPPED) as CosmeticSlot[]) {
    const id = equipped?.[slot];
    const def = id ? getCosmetic(id) : undefined;
    if (def && def.slot === slot && (owned.includes(id!) || isDefaultCosmetic(id!))) out[slot] = id!;
  }
  return out;
}
