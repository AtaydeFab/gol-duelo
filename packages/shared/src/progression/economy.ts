import { CHARACTERS, MAX_CHARACTER_LEVEL } from "../characters";
import type { MatchOutcome } from "./leagues";
import { COSMETICS } from "./cosmetics";
import type { MissionsConfig, PassConfig } from "./season";

export type ChestType = "wood" | "silver" | "gold" | "magic";
export type Rarity = "common" | "rare" | "epic";

export interface ChestDef {
  unlockSeconds: number;
  coins: [number, number];
  gems: [number, number];
  cards: number;
  stacks: number;
  cosmeticChance: number;
}

export interface EconomyConfig {
  version: number;
  match: { coins: Record<MatchOutcome, number>; chestOnWin: boolean; rankedOnlyRewards: boolean };
  chestSlots: number;
  chestDrops: { type: ChestType; weight: number }[];
  chests: Record<ChestType, ChestDef>;
  cardRarity: Record<Rarity, number>;
  speedUp: { secondsPerGem: number; minGems: number };
  upgrade: { cards: number[]; coins: number[] };
  ads: { rewardedCoins: number; maxRewardedPerDay: number };
  shop: ShopItem[];
  missions: MissionsConfig;
  pass: PassConfig;
}

export interface ShopItem {
  id: string;
  coins?: number;
  gems?: number;
}

export const CHEST_TYPES: readonly ChestType[] = ["wood", "silver", "gold", "magic"];

export function validateEconomy(cfg: EconomyConfig): string[] {
  const e: string[] = [];
  if (!(cfg.chestSlots >= 1 && cfg.chestSlots <= 4)) e.push("chestSlots debe estar entre 1 y 4 (la base de datos admite 4)");
  for (const t of CHEST_TYPES) {
    const c = cfg.chests?.[t];
    if (!c) {
      e.push(`falta el cofre ${t}`);
      continue;
    }
    if (!(c.unlockSeconds > 0)) e.push(`${t}.unlockSeconds > 0`);
    if (!(c.coins[0] >= 0 && c.coins[1] >= c.coins[0])) e.push(`${t}.coins debe ser [min, max]`);
    if (!(c.gems[0] >= 0 && c.gems[1] >= c.gems[0])) e.push(`${t}.gems debe ser [min, max]`);
    if (!(c.cards >= 0 && c.stacks >= 1)) e.push(`${t}.cards >= 0 y stacks >= 1`);
    if (!(c.cosmeticChance >= 0 && c.cosmeticChance <= 1)) e.push(`${t}.cosmeticChance entre 0 y 1`);
  }
  if (!cfg.chestDrops?.length || cfg.chestDrops.some((d) => !CHEST_TYPES.includes(d.type) || !(d.weight >= 0))) e.push("chestDrops inválido");
  const levels = MAX_CHARACTER_LEVEL - 1;
  if (cfg.upgrade?.cards?.length !== levels || cfg.upgrade?.coins?.length !== levels) e.push(`upgrade.cards y upgrade.coins deben tener ${levels} valores`);
  if (!(cfg.speedUp?.secondsPerGem > 0)) e.push("speedUp.secondsPerGem > 0");
  for (const item of cfg.shop ?? []) {
    if (!COSMETICS.some((c) => c.id === item.id)) e.push(`tienda: cosmético desconocido ${item.id}`);
    if ((item.coins === undefined) === (item.gems === undefined)) e.push(`tienda: ${item.id} debe tener precio en coins o gems (uno solo)`);
  }
  for (const scope of ["daily", "weekly"] as const) {
    const m = cfg.missions?.[scope];
    if (!m || !(m.count >= 1) || m.pool.length < m.count) e.push(`missions.${scope} inválido`);
    else for (const x of m.pool) if (!(x.target >= 1)) e.push(`misión ${x.id}: target >= 1`);
  }
  if (!(cfg.pass?.xpPerTier > 0) || !cfg.pass.tiers?.length) e.push("pass inválido");
  for (const tier of cfg.pass?.tiers ?? [])
    for (const r of [tier.free, tier.premium]) if (r.item && !COSMETICS.some((c) => c.id === r.item)) e.push(`pase: cosmético desconocido ${r.item}`);
  return e;
}

/** Probabilidades en % (para mostrarlas en el juego, como exige Google Play). */
export function percentages<T extends string>(weights: { key: T; weight: number }[]): { key: T; percent: number }[] {
  const total = weights.reduce((a, w) => a + w.weight, 0) || 1;
  return weights.map((w) => ({ key: w.key, percent: Math.round((w.weight / total) * 10000) / 100 }));
}

export function chestDropOdds(cfg: EconomyConfig) {
  return percentages(cfg.chestDrops.map((d) => ({ key: d.type, weight: d.weight })));
}

export function rarityOdds(cfg: EconomyConfig) {
  return percentages((Object.keys(cfg.cardRarity) as Rarity[]).map((r) => ({ key: r, weight: cfg.cardRarity[r] })));
}

type Rand = () => number;

function pickWeighted<T>(items: { item: T; weight: number }[], rand: Rand): T {
  const total = items.reduce((a, i) => a + i.weight, 0);
  let r = rand() * total;
  for (const i of items) {
    r -= i.weight;
    if (r < 0) return i.item;
  }
  return items[items.length - 1]!.item;
}

const between = (range: [number, number], rand: Rand) => range[0] + Math.floor(rand() * (range[1] - range[0] + 1));

export function rollChestType(cfg: EconomyConfig, rand: Rand): ChestType {
  return pickWeighted(
    cfg.chestDrops.map((d) => ({ item: d.type, weight: d.weight })),
    rand,
  );
}

export interface ChestContents {
  coins: number;
  gems: number;
  cards: { character: string; amount: number }[];
  cosmetic: string | null;
}

/**
 * Contenido de un cofre. `cosmetics` son los cosméticos que el jugador aún no tiene
 * y pueden salir en cofres. Determinista para un `rand` dado.
 */
export function rollChest(cfg: EconomyConfig, type: ChestType, rand: Rand, cosmetics: readonly string[] = []): ChestContents {
  const def = cfg.chests[type];
  const coins = between(def.coins, rand);
  const gems = between(def.gems, rand);
  const cards: ChestContents["cards"] = [];
  let left = def.cards;
  for (let s = 0; s < def.stacks && left > 0; s++) {
    const amount = s === def.stacks - 1 ? left : Math.max(1, Math.round((left * (0.45 + rand() * 0.3)) / 1));
    const rarity = pickWeighted(
      (Object.keys(cfg.cardRarity) as Rarity[]).map((r) => ({ item: r, weight: cfg.cardRarity[r] })),
      rand,
    );
    const pool = CHARACTERS.filter((c) => c.rarity === rarity);
    const ch = pool[Math.floor(rand() * pool.length)] ?? CHARACTERS[0]!;
    // Las cartas raras y épicas salen en menor cantidad.
    const scaled = rarity === "common" ? amount : rarity === "rare" ? Math.max(1, Math.ceil(amount / 3)) : Math.max(1, Math.ceil(amount / 8));
    const existing = cards.find((c) => c.character === ch.id);
    if (existing) existing.amount += scaled;
    else cards.push({ character: ch.id, amount: scaled });
    left -= amount;
  }
  const cosmetic = cosmetics.length && rand() < def.cosmeticChance ? cosmetics[Math.floor(rand() * cosmetics.length)]! : null;
  return { coins, gems, cards, cosmetic };
}

/** Gemas para abrir ya un cofre al que le quedan `secondsLeft`. */
export function gemsToOpen(cfg: EconomyConfig, secondsLeft: number): number {
  if (secondsLeft <= 0) return 0;
  return Math.max(cfg.speedUp.minGems, Math.ceil(secondsLeft / cfg.speedUp.secondsPerGem));
}

/** Coste para subir del nivel `level` al siguiente, o null si ya está al máximo. */
export function upgradeCost(cfg: EconomyConfig, level: number): { cards: number; coins: number } | null {
  if (level >= MAX_CHARACTER_LEVEL) return null;
  return { cards: cfg.upgrade.cards[level - 1]!, coins: cfg.upgrade.coins[level - 1]! };
}

/** Rango de un contenido para mostrar ("15–30"). */
export function rangeText(r: [number, number]): string {
  return r[0] === r[1] ? String(r[0]) : `${r[0]}–${r[1]}`;
}
