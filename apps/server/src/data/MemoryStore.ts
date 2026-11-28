import { randomUUID } from "node:crypto";
import { ConflictError, type ApplyResult, type Delta, type FriendEntry, type LeaderboardEntry, type PlayerData, type Store } from "./types";

/**
 * Almacén en memoria con las MISMAS reglas que gd_apply en Postgres.
 * Se usa en desarrollo y pruebas cuando no hay base de datos configurada.
 * Las pruebas de contrato (test/store.contract.ts) verifican que ambos se comporten igual.
 */
export class MemoryStore implements Store {
  private players = new Map<string, PlayerData & { createdAt: number }>();
  private ledger = new Set<string>();
  private purchaseTokens = new Set<string>();
  private friendRows: { userId: string; friendId: string; status: "pending" | "accepted" }[] = [];
  readonly events: { userId: string | null; name: string; props: Record<string, unknown> }[] = [];
  private seq = 0;
  /** Cuentas borradas: no se vuelven a crear aunque llegue un token antiguo. */
  private deleted = new Set<string>();

  async ensureUser(userId: string): Promise<void> {
    if (this.players.has(userId) || this.deleted.has(userId)) return;
    this.players.set(userId, {
      id: userId,
      displayName: `Jugador${String(Math.floor(Math.random() * 10000)).padStart(4, "0")}`,
      country: null,
      friendCode: randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase(),
      trophies: 0,
      bestTrophies: 0,
      coins: 0,
      gems: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      selectedCharacter: "rayo",
      equipped: {},
      noAds: false,
      characters: { rayo: { level: 1, cards: 0 } },
      inventory: [],
      chests: [],
      passes: [],
      missions: [],
      createdAt: this.seq++,
    });
  }

  async getPlayer(userId: string): Promise<PlayerData | null> {
    const p = this.players.get(userId);
    if (!p) return null;
    const { createdAt: _c, ...rest } = structuredClone(p);
    return rest;
  }

  async apply(userId: string, opId: string, kind: string, delta: Delta): Promise<ApplyResult> {
    const key = `${userId}|${opId}`;
    if (this.ledger.has(key)) return { applied: false, reason: "duplicate" };
    const current = this.players.get(userId);
    if (!current) throw new ConflictError("perfil inexistente");
    // Se trabaja sobre una copia: si algo falla, no queda nada aplicado (como una transacción).
    const p = structuredClone(current);
    const tokens = new Set(this.purchaseTokens);
    const fail = (msg: string): never => {
      throw new ConflictError(msg);
    };

    if (delta.expect_trophies !== undefined && p.trophies !== delta.expect_trophies) fail("conflicto de trofeos");
    p.coins += delta.coins ?? 0;
    p.gems += delta.gems ?? 0;
    p.trophies = Math.max(0, p.trophies + (delta.trophies ?? 0));
    p.bestTrophies = Math.max(p.bestTrophies, p.trophies);
    p.wins += delta.stats?.wins ?? 0;
    p.losses += delta.stats?.losses ?? 0;
    p.draws += delta.stats?.draws ?? 0;
    if (p.coins < 0 || p.gems < 0 || p.wins < 0 || p.losses < 0 || p.draws < 0) fail("check constraint: saldo negativo");
    if (delta.profile?.no_ads !== undefined) p.noAds = delta.profile.no_ads;
    if (delta.profile?.selected_character !== undefined) p.selectedCharacter = delta.profile.selected_character;
    if (delta.profile?.equipped) p.equipped = { ...p.equipped, ...delta.profile.equipped };

    for (const ch of delta.characters ?? []) {
      const c = (p.characters[ch.id] ??= { level: 1, cards: 0 });
      if (ch.level_from !== undefined && c.level !== ch.level_from) fail("conflicto de nivel de personaje");
      c.cards += ch.cards ?? 0;
      if (ch.level_to !== undefined) c.level = ch.level_to;
      if (c.cards < 0) fail("check constraint: cartas negativas");
      if (c.level < 1 || c.level > 10) fail("check constraint: nivel fuera de rango");
    }
    for (const item of delta.items ?? []) {
      if (p.inventory.includes(item)) fail("duplicate key: cosmético repetido");
      p.inventory.push(item);
    }
    if (delta.chest_add) {
      if (p.chests.some((c) => c.slot === delta.chest_add!.slot)) fail("duplicate key: ranura ocupada");
      p.chests.push({ id: randomUUID(), type: delta.chest_add.type, slot: delta.chest_add.slot, state: "locked", unlockAt: null });
    }
    if (delta.chest_unlock) {
      const c = p.chests.find((x) => x.id === delta.chest_unlock!.id && x.state === "locked");
      if (!c) fail("cofre no disponible");
      if (p.chests.some((x) => x.state === "unlocking")) fail("duplicate key: ya hay un cofre desbloqueándose");
      c!.state = "unlocking";
      c!.unlockAt = new Date(delta.chest_unlock.unlock_at).toISOString();
    }
    if (delta.chest_remove) {
      const i = p.chests.findIndex(
        (x) => x.id === delta.chest_remove!.id && (!delta.chest_remove!.require_ready || (x.state === "unlocking" && Date.parse(x.unlockAt ?? "") <= Date.now())),
      );
      if (i < 0) fail("cofre no disponible");
      p.chests.splice(i, 1);
    }
    if (delta.pass) {
      const d = delta.pass;
      let row = p.passes.find((x) => x.seasonId === d.season_id);
      if (!row) {
        row = { seasonId: d.season_id, xp: 0, premium: false, claimedFree: [], claimedPremium: [] };
        p.passes.push(row);
      }
      if (d.claim_free !== undefined && row.claimedFree.includes(d.claim_free)) fail("recompensa del pase no disponible");
      if (d.claim_premium !== undefined && (row.claimedPremium.includes(d.claim_premium) || !row.premium)) fail("recompensa del pase no disponible");
      row.xp += d.xp ?? 0;
      row.premium = row.premium || !!d.premium;
      if (d.claim_free !== undefined) row.claimedFree.push(d.claim_free);
      if (d.claim_premium !== undefined) row.claimedPremium.push(d.claim_premium);
    }
    for (const m of delta.missions ?? []) {
      let row = p.missions.find((x) => x.id === m.id && x.period === m.period);
      if (!row) {
        row = { id: m.id, period: m.period, progress: 0, claimed: false };
        p.missions.push(row);
      }
      if (m.claim && row.claimed) fail("misión ya reclamada");
      row.progress += m.progress ?? 0;
      row.claimed = row.claimed || !!m.claim;
    }
    if (delta.purchase) {
      if (tokens.has(delta.purchase.token)) fail("duplicate key: token de compra repetido");
      tokens.add(delta.purchase.token);
    }

    this.players.set(userId, p);
    this.purchaseTokens = tokens;
    this.ledger.add(key);
    void kind;
    return { applied: true };
  }

  async updateProfile(userId: string, patch: { displayName?: string; country?: string | null }): Promise<void> {
    const p = this.players.get(userId);
    if (!p) return;
    if (patch.displayName !== undefined) p.displayName = patch.displayName;
    if (patch.country !== undefined) p.country = patch.country;
  }

  private ranked(): (PlayerData & { createdAt: number })[] {
    return [...this.players.values()].sort((a, b) => b.trophies - a.trophies || a.createdAt - b.createdAt);
  }

  async leaderboard(opts: { country?: string | null; limit: number }): Promise<LeaderboardEntry[]> {
    const all = this.ranked().filter((p) => !opts.country || p.country === opts.country);
    const out: LeaderboardEntry[] = [];
    let rank = 0;
    let prev = Number.NaN;
    all.forEach((p, i) => {
      if (p.trophies !== prev) rank = i + 1;
      prev = p.trophies;
      if (out.length < opts.limit) out.push({ userId: p.id, displayName: p.displayName, country: p.country, trophies: p.trophies, character: p.selectedCharacter, rank });
    });
    return out;
  }

  async rankOf(userId: string): Promise<{ global: number; country: number | null } | null> {
    const me = this.players.get(userId);
    if (!me) return null;
    const global = this.ranked().filter((p) => p.trophies > me.trophies).length + 1;
    const country = me.country ? this.ranked().filter((p) => p.country === me.country && p.trophies > me.trophies).length + 1 : null;
    return { global, country };
  }

  async findByFriendCode(code: string): Promise<{ userId: string; displayName: string } | null> {
    const p = [...this.players.values()].find((x) => x.friendCode === code.toUpperCase());
    return p ? { userId: p.id, displayName: p.displayName } : null;
  }

  async friends(userId: string): Promise<FriendEntry[]> {
    return this.friendRows
      .filter((f) => f.userId === userId || f.friendId === userId)
      .map((f) => {
        const otherId = f.userId === userId ? f.friendId : f.userId;
        const o = this.players.get(otherId)!;
        return { userId: otherId, displayName: o.displayName, country: o.country, trophies: o.trophies, status: f.status, incoming: f.friendId === userId };
      });
  }

  async requestFriend(userId: string, friendId: string): Promise<void> {
    if (userId === friendId) throw new ConflictError("no puedes agregarte a ti mismo");
    if (this.friendRows.some((f) => (f.userId === userId && f.friendId === friendId) || (f.userId === friendId && f.friendId === userId))) return;
    this.friendRows.push({ userId, friendId, status: "pending" });
  }

  async acceptFriend(userId: string, requesterId: string): Promise<void> {
    const row = this.friendRows.find((f) => f.userId === requesterId && f.friendId === userId);
    if (row) row.status = "accepted";
  }

  async removeFriend(userId: string, otherId: string): Promise<void> {
    this.friendRows = this.friendRows.filter((f) => !((f.userId === userId && f.friendId === otherId) || (f.userId === otherId && f.friendId === userId)));
  }

  async deleteUser(userId: string): Promise<void> {
    this.deleted.add(userId);
    this.players.delete(userId);
    this.friendRows = this.friendRows.filter((f) => f.userId !== userId && f.friendId !== userId);
    for (const key of [...this.ledger]) if (key.startsWith(`${userId}|`)) this.ledger.delete(key);
  }

  async logEvent(userId: string | null, name: string, props: Record<string, unknown>): Promise<void> {
    this.events.push({ userId, name, props });
    if (this.events.length > 1000) this.events.shift();
  }
}
