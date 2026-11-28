import { randomInt, randomUUID } from "node:crypto";
import { CHARACTERS, gemsToOpen, rollChest, upgradeCost, type ChestContents, type ChestType } from "@gol/shared";
import { HttpError } from "../api";
import type { Delta, PlayerData, Store } from "../data/types";
import { economy } from "./economy";

/** Aleatoriedad criptográfica del servidor (el cliente nunca decide el contenido). */
export const secureRandom = (): number => randomInt(0, 2 ** 32) / 2 ** 32;

export interface CosmeticSource {
  /** Cosméticos que pueden salir en cofres y que el jugador aún no tiene (F8). */
  chestCosmetics(p: PlayerData): string[];
}

/** Acciones del jugador sobre su progreso. Todas se validan aquí y se aplican con `store.apply`. */
export class PlayerService {
  constructor(
    private store: Store,
    private cosmetics: CosmeticSource = { chestCosmetics: () => [] },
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
  async openChest(userId: string, chestId: string, opts: { payGems?: boolean; free?: boolean } = {}): Promise<ChestContents & { gemsSpent: number }> {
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
    const contents = rollChest(economy(), type, secureRandom, this.cosmetics.chestCosmetics(p));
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
}
