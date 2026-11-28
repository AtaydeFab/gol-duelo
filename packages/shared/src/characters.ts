import type { PlayerStats, PowerupId } from "./sim/types";

/**
 * Puntuaciones de 1 a 10. No suman lo mismo: se ajustaron con la simulación de bots
 * (`scripts/balance.ts`) para que ninguno gane más del 60 % contra el resto.
 * La velocidad y el tiro pesan más que el salto y el cabezazo.
 */
export interface CharacterRatings {
  speed: number;
  jump: number;
  kick: number;
  head: number;
}

export interface CharacterDef {
  id: string;
  /** Clave i18n del nombre. */
  nameKey: string;
  ratings: CharacterRatings;
  ability: PowerupId;
  /** Colores para dibujar el personaje por código (piel, pelo, camiseta). */
  palette: { skin: number; hair: number; shirt: number; shorts: number };
  hairStyle: "spiky" | "round" | "bald" | "mohawk" | "long" | "cap";
  rarity: "common" | "rare" | "epic";
}

export const CHARACTERS: readonly CharacterDef[] = [
  { id: "rayo", nameKey: "char.rayo", ratings: { speed: 8, jump: 5, kick: 6, head: 6 }, ability: "sprint", palette: { skin: 0xf1c27d, hair: 0xffd23f, shirt: 0xffd23f, shorts: 0x1d3557 }, hairStyle: "spiky", rarity: "common" },
  { id: "muralla", nameKey: "char.muralla", ratings: { speed: 5, jump: 6, kick: 5, head: 6 }, ability: "shield", palette: { skin: 0x8d5524, hair: 0x2b1d0e, shirt: 0x457b9d, shorts: 0xffffff }, hairStyle: "bald", rarity: "common" },
  { id: "canon", nameKey: "char.canon", ratings: { speed: 5, jump: 5, kick: 8, head: 6 }, ability: "powerShot", palette: { skin: 0xe0ac69, hair: 0x3d2314, shirt: 0xe63946, shorts: 0x111111 }, hairStyle: "round", rarity: "common" },
  { id: "brasa", nameKey: "char.brasa", ratings: { speed: 5, jump: 5, kick: 6, head: 6 }, ability: "fireShot", palette: { skin: 0xc68642, hair: 0xd62828, shirt: 0xf77f00, shorts: 0x2b2d42 }, hairStyle: "mohawk", rarity: "rare" },
  { id: "escarcha", nameKey: "char.escarcha", ratings: { speed: 6, jump: 6, kick: 6, head: 6 }, ability: "freeze", palette: { skin: 0xffdbac, hair: 0xa8dadc, shirt: 0x48cae4, shorts: 0xffffff }, hairStyle: "long", rarity: "rare" },
  { id: "resorte", nameKey: "char.resorte", ratings: { speed: 8, jump: 9, kick: 7, head: 6 }, ability: "superJump", palette: { skin: 0xf1c27d, hair: 0x6a4c93, shirt: 0x8ac926, shorts: 0x1b4332 }, hairStyle: "spiky", rarity: "common" },
  { id: "iman", nameKey: "char.iman", ratings: { speed: 7, jump: 6, kick: 7, head: 6 }, ability: "magnet", palette: { skin: 0x8d5524, hair: 0x111111, shirt: 0x9d4edd, shorts: 0x240046 }, hairStyle: "cap", rarity: "epic" },
  { id: "titan", nameKey: "char.titan", ratings: { speed: 6, jump: 6, kick: 7, head: 7 }, ability: "bigGoal", palette: { skin: 0xe0ac69, hair: 0x5c4033, shirt: 0x2a9d8f, shorts: 0x264653 }, hairStyle: "long", rarity: "epic" },
];

export const DEFAULT_CHARACTER_ID = "rayo";

export function getCharacter(id: string): CharacterDef {
  const c = CHARACTERS.find((ch) => ch.id === id);
  if (!c) throw new Error(`Personaje desconocido: ${id}`);
  return c;
}

/** Convierte una puntuación 1..10 (más el bono de nivel) en multiplicador. 5 → 1.0. */
export function ratingToMultiplier(rating: number): number {
  return 0.85 + rating * 0.03;
}

/** Bono por nivel: +0.5 % por nivel por encima del 1, tope en nivel 10. Pequeño a propósito para no ser "pagar para ganar". */
export const LEVEL_BONUS_PER_LEVEL = 0.005;
export const MAX_CHARACTER_LEVEL = 10;

export function statsFor(characterId: string, level = 1): PlayerStats {
  const c = getCharacter(characterId);
  const lvl = Math.max(1, Math.min(MAX_CHARACTER_LEVEL, Math.floor(level)));
  const bonus = 1 + (lvl - 1) * LEVEL_BONUS_PER_LEVEL;
  return {
    speed: ratingToMultiplier(c.ratings.speed) * bonus,
    // El salto escala más suave: un salto muy alto hace pasar de largo la pelota.
    jump: (0.97 + c.ratings.jump * 0.006) * bonus,
    kick: ratingToMultiplier(c.ratings.kick) * bonus,
    head: ratingToMultiplier(c.ratings.head) * bonus,
  };
}
