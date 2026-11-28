import { randomInt, randomUUID } from "node:crypto";
import {
  activeMissions,
  CHARACTERS,
  COSMETICS,
  gemsToOpen,
  getCosmetic,
  isDefaultCosmetic,
  passTier,
  rollChest,
  seasonAt,
  upgradeCost,
  type ChestContents,
  type ChestType,
  type CosmeticSlot,
  type PassTierReward,
  dayKey,
  purchaseDelta,
  REROLL_MISSION_ID,
  type ProductDef,
} from "@gol/shared";
import type { PurchaseVerifier } from "./purchases";
import { HttpError } from "../api";
import type { Delta, PlayerData, Store } from "../data/types";
import { economy } from "./economy";

/** Aleatoriedad criptográfica del servidor (el cliente nunca decide el contenido). */
export const secureRandom = (): number => randomInt(0, 2 ** 32) / 2 ** 32;

export interface CosmeticSource {
  /** Cosméticos que pueden salir en cofres y que el jugador aún no tiene (F8). */
  chestCosmetics(p: PlayerData): string[];
}

/** Cosméticos que pueden salir en cofres: los marcados `inChests` que aún no tiene. */
export const defaultCosmeticSource: CosmeticSource = {
  chestCosmetics: (p) => COSMETICS.filter((c) => c.inChests && !p.inventory.includes(c.id)).map((c) => c.id),
};

/** Acciones del jugador sobre su progreso. Todas se validan aquí y se aplican con `store.apply`. */
export class PlayerService {
  constructor(
    private store: Store,
    private cosmetics: CosmeticSource = defaultCosmeticSource,
    private now: () => number = Date.now,
  ) {}

  private async load(userId: string): Promise<PlayerData> {
    const p = await this.store.getPlayer(userId);
    if (!p) throw new HttpError(404, "not_found");
    return p;
  }

  async unlockChest(userId: string, chestId: string): Promise<void> {
    const p = await this.load(userId);
    const chest = p.chests.find((c) => c.id === chestId);
    if (!chest) throw new HttpError(404, "chest_not_found");
    if (chest.state !== "locked") throw new HttpError(409, "already_unlocking");
    if (p.chests.some((c) => c.state === "unlocking")) throw new HttpError(409, "another_unlocking");
    const seconds = economy().chests[chest.type as ChestType]?.unlockSeconds ?? 3600;
    const unlockAt = new Date(this.now() + seconds * 1000).toISOString();
    await this.store.apply(userId, `chest_unlock:${chestId}`, "chest_unlock", { chest_unlock: { id: chestId, unlock_at: unlockAt } });
  }

  /** Abre un cofre. Si no está listo y `payGems` es true, cobra gemas según el tiempo restante. */
  async openChest(userId: string, chestId: string, opts: { payGems?: boolean; free?: boolean; double?: boolean } = {}): Promise<ChestContents & { gemsSpent: number }> {
    const p = await this.load(userId);
    const chest = p.chests.find((c) => c.id === chestId);
    if (!chest) throw new HttpError(404, "chest_not_found");
    const type = chest.type as ChestType;
    const def = economy().chests[type];
    if (!def) throw new HttpError(409, "unknown_chest");
    const left = chest.state === "unlocking" && chest.unlockAt ? Math.max(0, (Date.parse(chest.unlockAt) - this.now()) / 1000) : def.unlockSeconds;
    const ready = chest.state === "unlocking" && left <= 0;
    let gemsSpent = 0;
    if (!ready && !opts.free) {
      if (!opts.payGems) throw new HttpError(409, "not_ready");
      gemsSpent = gemsToOpen(economy(), left);
      if (p.gems < gemsSpent) throw new HttpError(409, "not_enough_gems");
    }
    if (opts.double && !ready) throw new HttpError(409, "not_ready");
    const rolled = rollChest(economy(), type, secureRandom, this.cosmetics.chestCosmetics(p));
    const mult = opts.double ? 2 : 1;
    const contents: ChestContents = {
      ...rolled,
      coins: rolled.coins * mult,
      gems: rolled.gems * mult,
      cards: rolled.cards.map((c) => ({ ...c, amount: c.amount * mult })),
    };
    const delta: Delta = {
      coins: contents.coins,
      gems: contents.gems - gemsSpent,
      chest_remove: { id: chestId, require_ready: ready },
      characters: contents.cards.map((c) => ({ id: c.character, cards: c.amount })),
      items: contents.cosmetic ? [contents.cosmetic] : [],
    };
    const r = await this.store.apply(userId, `chest_open:${chestId}`, "chest_open", delta);
    if (!r.applied) throw new HttpError(409, "already_opened");
    return { ...contents, gemsSpent };
  }

  async upgradeCharacter(userId: string, characterId: string): Promise<{ level: number }> {
    const p = await this.load(userId);
    const ch = p.characters[characterId];
    if (!ch) throw new HttpError(404, "character_locked");
    const cost = upgradeCost(economy(), ch.level);
    if (!cost) throw new HttpError(409, "max_level");
    if (ch.cards < cost.cards) throw new HttpError(409, "not_enough_cards");
    if (p.coins < cost.coins) throw new HttpError(409, "not_enough_coins");
    await this.store.apply(userId, `upgrade:${characterId}:${ch.level}`, "upgrade", {
      coins: -cost.coins,
      characters: [{ id: characterId, cards: -cost.cards, level_from: ch.level, level_to: ch.level + 1 }],
    });
    return { level: ch.level + 1 };
  }

  async selectCharacter(userId: string, characterId: string): Promise<void> {
    const p = await this.load(userId);
    if (!CHARACTERS.some((c) => c.id === characterId)) throw new HttpError(400, "unknown_character");
    if (!p.characters[characterId]) throw new HttpError(409, "character_locked");
    await this.store.apply(userId, `select:${randomUUID()}`, "select", { profile: { selected_character: characterId } });
  }

  // --- Tienda y cosméticos -------------------------------------------------

  async buy(userId: string, itemId: string): Promise<void> {
    const p = await this.load(userId);
    const item = economy().shop.find((i) => i.id === itemId);
    if (!item) throw new HttpError(404, "not_for_sale");
    if (p.inventory.includes(itemId)) throw new HttpError(409, "already_owned");
    if (item.coins !== undefined && p.coins < item.coins) throw new HttpError(409, "not_enough_coins");
    if (item.gems !== undefined && p.gems < item.gems) throw new HttpError(409, "not_enough_gems");
    await this.store.apply(userId, `buy:${itemId}`, "shop", { coins: -(item.coins ?? 0), gems: -(item.gems ?? 0), items: [itemId] });
  }

  async equip(userId: string, itemId: string): Promise<void> {
    const p = await this.load(userId);
    const def = getCosmetic(itemId);
    if (!def) throw new HttpError(404, "unknown_item");
    if (!isDefaultCosmetic(itemId) && !p.inventory.includes(itemId)) throw new HttpError(409, "not_owned");
    const slot: CosmeticSlot = def.slot;
    await this.store.apply(userId, `equip:${randomUUID()}`, "equip", { profile: { equipped: { [slot]: itemId } } });
  }

  // --- Misiones -------------------------------------------------------------

  async missions(userId: string) {
    const p = await this.load(userId);
    const rerolls = p.missions.find((r) => r.id === REROLL_MISSION_ID && r.period === dayKey(this.now()))?.progress ?? 0;
    return activeMissions(economy().missions, userId, this.now(), rerolls).map((m) => {
      const row = p.missions.find((r) => r.id === m.id && r.period === m.period);
      return { ...m, progress: Math.min(m.target, row?.progress ?? 0), claimed: row?.claimed ?? false };
    });
  }

  async claimMission(userId: string, missionId: string): Promise<{ coins: number; passXp: number }> {
    const list = await this.missions(userId);
    const m = list.find((x) => x.id === missionId);
    if (!m) throw new HttpError(404, "mission_not_active");
    if (m.claimed) throw new HttpError(409, "already_claimed");
    if (m.progress < m.target) throw new HttpError(409, "mission_incomplete");
    await this.store.apply(userId, `mission:${m.id}:${m.period}`, "mission", {
      coins: m.coins,
      missions: [{ id: m.id, period: m.period, claim: true }],
      pass: { season_id: seasonAt(this.now()).id, xp: m.passXp },
    });
    return { coins: m.coins, passXp: m.passXp };
  }

  // --- Pase de temporada ----------------------------------------------------

  async pass(userId: string) {
    const p = await this.load(userId);
    const season = seasonAt(this.now());
    const row = p.passes.find((x) => x.seasonId === season.id) ?? { seasonId: season.id, xp: 0, premium: false, claimedFree: [], claimedPremium: [] };
    const cfg = economy().pass;
    return { season, ...row, tier: passTier(cfg, row.xp), xpPerTier: cfg.xpPerTier, tiers: cfg.tiers };
  }

  async claimPassTier(userId: string, tier: number, track: "free" | "premium"): Promise<PassTierReward> {
    const info = await this.pass(userId);
    const cfg = economy().pass;
    if (!Number.isInteger(tier) || tier < 0 || tier >= cfg.tiers.length) throw new HttpError(400, "bad_tier");
    if (tier >= info.tier) throw new HttpError(409, "tier_locked");
    if (track === "premium" && !info.premium) throw new HttpError(409, "premium_required");
    const claimed = track === "free" ? info.claimedFree : info.claimedPremium;
    if (claimed.includes(tier)) throw new HttpError(409, "already_claimed");
    const reward = cfg.tiers[tier]![track];
    const p = await this.load(userId);
    // Si el cosmético ya lo tiene, se compensa con monedas.
    const ownedItem = reward.item !== undefined && p.inventory.includes(reward.item);
    await this.store.apply(userId, `pass:${info.season.id}:${track}:${tier}`, "pass", {
      coins: (reward.coins ?? 0) + (ownedItem ? 200 : 0),
      gems: reward.gems ?? 0,
      items: reward.item && !ownedItem ? [reward.item] : [],
      characters: reward.cards ? [{ id: reward.cards.character, cards: reward.cards.amount }] : [],
      pass: { season_id: info.season.id, ...(track === "free" ? { claim_free: tier } : { claim_premium: tier }) },
    });
    return ownedItem ? { coins: (reward.coins ?? 0) + 200 } : reward;
  }

  // --- Compras --------------------------------------------------------------

  async grantPurchase(userId: string, product: ProductDef, token: string, verifier: PurchaseVerifier): Promise<{ duplicate: boolean }> {
    if (!token || token.length > 4096) throw new HttpError(400, "bad_request");
    const v = await verifier.verify(product, token, userId);
    if (!v.ok) throw new HttpError(409, v.reason);
    const p = await this.load(userId);
    const delta = purchaseDelta(product, { token, orderId: v.orderId, seasonId: seasonAt(this.now()).id, owned: p.inventory }) as Delta;
    let duplicate = false;
    try {
      duplicate = !(await this.store.apply(userId, `purchase:${token}`, "purchase", delta)).applied;
    } catch (e) {
      // Token ya acreditado (en otra operación): no se duplica.
      if (!(e instanceof Error) || !/duplicate key/.test(e.message)) throw e;
      duplicate = true;
    }
    await verifier.finalize(product, token);
    return { duplicate };
  }

  // --- Anuncios con recompensa ---------------------------------------------

  /**
   * Registra una recompensa por anuncio y la aplica. Máximo `ads.maxRewardedPerDay` al día
   * (contadas con op_id `ad:<día>:<n>`, así no se pueden repetir).
   */
  async adReward(userId: string, action: "coins" | "chest_now" | "chest_double" | "mission_reroll", target?: string): Promise<unknown> {
    const eco = economy();
    const day = dayKey(this.now());
    const slot = await this.nextAdSlot(userId, day, eco.ads.maxRewardedPerDay);
    const op = `ad:${day}:${slot}`;
    switch (action) {
      case "coins":
        await this.store.apply(userId, op, "ad", { coins: eco.ads.rewardedCoins });
        return { coins: eco.ads.rewardedCoins };
      case "mission_reroll":
        await this.store.apply(userId, op, "ad", { missions: [{ id: REROLL_MISSION_ID, period: day, progress: 1 }] });
        return { missions: await this.missions(userId) };
      case "chest_now":
      case "chest_double": {
        if (!target) throw new HttpError(400, "bad_request");
        await this.store.apply(userId, op, "ad", {});
        return this.openChest(userId, target, action === "chest_now" ? { free: true } : { double: true });
      }
    }
  }

  private async nextAdSlot(userId: string, day: string, max: number): Promise<number> {
    // Se marca la ranura con una operación vacía; si ya existía, se prueba la siguiente.
    for (let n = 0; n < max; n++) {
      const r = await this.store.apply(userId, `adslot:${day}:${n}`, "ad_slot", {});
      if (r.applied) return n;
    }
    throw new HttpError(429, "ad_limit");
  }
}
