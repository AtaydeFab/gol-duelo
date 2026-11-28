import { ConflictError, type ApplyResult, type Delta, type FriendEntry, type LeaderboardEntry, type PlayerData, type Store } from "./types";

/** Lo mínimo que necesitamos de un cliente de Postgres (node-postgres Pool o PGlite). */
export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

/** Errores de Postgres que significan "la operación no es válida ahora" (no un fallo del servidor). */
function mapError(e: unknown): never {
  const err = e as { code?: string; message?: string };
  if (err.code && ["23505", "23514", "40001", "P0002", "23503"].includes(err.code)) throw new ConflictError(err.message ?? "conflicto");
  throw e;
}

/**
 * Almacén sobre Postgres (Supabase). El servidor se conecta con DATABASE_URL
 * (usuario con permisos de servicio) y aplica todos los cambios con gd_apply.
 */
export class PgStore implements Store {
  /**
   * @param createUsers Solo pruebas/desarrollo: crear el usuario en auth.users si no existe.
   * En producción los usuarios los crea Supabase Auth (y una cuenta borrada no debe reaparecer).
   */
  constructor(
    private db: Queryable,
    private createUsers = false,
  ) {}

  async ensureUser(userId: string): Promise<void> {
    if (!this.createUsers) return;
    await this.db.query("insert into auth.users (id) values ($1) on conflict do nothing", [userId]);
  }

  async getPlayer(userId: string): Promise<PlayerData | null> {
    const prof = await this.db.query<Record<string, unknown>>("select * from public.profiles where id = $1", [userId]);
    const p = prof.rows[0];
    if (!p) return null;
    const [chars, inv, chests, passes, missions] = await Promise.all([
      this.db.query<{ character_id: string; level: number; cards: number }>("select character_id, level, cards from public.characters where user_id = $1", [userId]),
      this.db.query<{ item_id: string }>("select item_id from public.inventory where user_id = $1 order by acquired_at", [userId]),
      this.db.query<{ id: string; type: string; slot: number; state: "locked" | "unlocking"; unlock_at: Date | string | null }>(
        "select id, type, slot, state, unlock_at from public.chests where user_id = $1 order by slot",
        [userId],
      ),
      this.db.query<{ season_id: string; xp: number; premium: boolean; claimed_free: number[]; claimed_premium: number[] }>(
        "select season_id, xp, premium, claimed_free, claimed_premium from public.season_pass where user_id = $1",
        [userId],
      ),
      this.db.query<{ mission_id: string; period_key: string; progress: number; claimed: boolean }>(
        "select mission_id, period_key, progress, claimed from public.missions where user_id = $1",
        [userId],
      ),
    ]);
    const characters: PlayerData["characters"] = {};
    for (const c of chars.rows) characters[c.character_id] = { level: Number(c.level), cards: Number(c.cards) };
    return {
      id: String(p.id),
      displayName: String(p.display_name),
      country: (p.country as string | null) ?? null,
      friendCode: String(p.friend_code),
      trophies: Number(p.trophies),
      bestTrophies: Number(p.best_trophies),
      coins: Number(p.coins),
      gems: Number(p.gems),
      wins: Number(p.wins),
      losses: Number(p.losses),
      draws: Number(p.draws),
      selectedCharacter: String(p.selected_character),
      equipped: (p.equipped as Record<string, string>) ?? {},
      noAds: Boolean(p.no_ads),
      characters,
      inventory: inv.rows.map((r) => r.item_id),
      chests: chests.rows.map((c) => ({
        id: c.id,
        type: c.type,
        slot: Number(c.slot),
        state: c.state,
        unlockAt: c.unlock_at ? new Date(c.unlock_at).toISOString() : null,
      })),
      passes: passes.rows.map((r) => ({
        seasonId: r.season_id,
        xp: Number(r.xp),
        premium: r.premium,
        claimedFree: (r.claimed_free ?? []).map(Number),
        claimedPremium: (r.claimed_premium ?? []).map(Number),
      })),
      missions: missions.rows.map((m) => ({ id: m.mission_id, period: m.period_key, progress: Number(m.progress), claimed: m.claimed })),
    };
  }

  async apply(userId: string, opId: string, kind: string, delta: Delta): Promise<ApplyResult> {
    try {
      const r = await this.db.query<{ result: ApplyResult }>("select public.gd_apply($1, $2, $3, $4::jsonb) as result", [userId, opId, kind, JSON.stringify(delta)]);
      return r.rows[0]!.result;
    } catch (e) {
      mapError(e);
    }
  }

  async updateProfile(userId: string, patch: { displayName?: string; country?: string | null }): Promise<void> {
    try {
      await this.db.query(
        "update public.profiles set display_name = coalesce($2, display_name), country = case when $3::boolean then $4 else country end where id = $1",
        [userId, patch.displayName ?? null, patch.country !== undefined, patch.country ?? null],
      );
    } catch (e) {
      mapError(e);
    }
  }

  async leaderboard(opts: { country?: string | null; limit: number }): Promise<LeaderboardEntry[]> {
    const r = await this.db.query<{ user_id: string; display_name: string; country: string | null; trophies: number; selected_character: string; global_rank: number; country_rank: number }>(
      opts.country
        ? "select * from public.leaderboard where country = $1 order by country_rank, user_id limit $2"
        : "select * from public.leaderboard order by global_rank, user_id limit $1",
      opts.country ? [opts.country, opts.limit] : [opts.limit],
    );
    return r.rows.map((x) => ({
      userId: x.user_id,
      displayName: x.display_name,
      country: x.country,
      trophies: Number(x.trophies),
      character: x.selected_character,
      rank: Number(opts.country ? x.country_rank : x.global_rank),
    }));
  }

  async rankOf(userId: string): Promise<{ global: number; country: number | null } | null> {
    const r = await this.db.query<{ global_rank: number; country_rank: number; country: string | null }>(
      "select global_rank, country_rank, country from public.leaderboard where user_id = $1",
      [userId],
    );
    const row = r.rows[0];
    return row ? { global: Number(row.global_rank), country: row.country ? Number(row.country_rank) : null } : null;
  }

  async findByFriendCode(code: string): Promise<{ userId: string; displayName: string } | null> {
    const r = await this.db.query<{ id: string; display_name: string }>("select id, display_name from public.profiles where friend_code = upper($1)", [code]);
    const row = r.rows[0];
    return row ? { userId: row.id, displayName: row.display_name } : null;
  }

  async friends(userId: string): Promise<FriendEntry[]> {
    const r = await this.db.query<{ other: string; display_name: string; country: string | null; trophies: number; status: "pending" | "accepted"; incoming: boolean }>(
      `select case when f.user_id = $1 then f.friend_id else f.user_id end as other,
              p.display_name, p.country, p.trophies, f.status, f.friend_id = $1 as incoming
         from public.friends f
         join public.profiles p on p.id = case when f.user_id = $1 then f.friend_id else f.user_id end
        where f.user_id = $1 or f.friend_id = $1
        order by p.trophies desc`,
      [userId],
    );
    return r.rows.map((x) => ({ userId: x.other, displayName: x.display_name, country: x.country, trophies: Number(x.trophies), status: x.status, incoming: x.incoming }));
  }

  async requestFriend(userId: string, friendId: string): Promise<void> {
    if (userId === friendId) throw new ConflictError("no puedes agregarte a ti mismo");
    await this.db.query(
      `insert into public.friends (user_id, friend_id)
       select $1, $2 where not exists (
         select 1 from public.friends where (user_id = $1 and friend_id = $2) or (user_id = $2 and friend_id = $1))`,
      [userId, friendId],
    );
  }

  async acceptFriend(userId: string, requesterId: string): Promise<void> {
    await this.db.query("update public.friends set status = 'accepted' where user_id = $1 and friend_id = $2", [requesterId, userId]);
  }

  async removeFriend(userId: string, otherId: string): Promise<void> {
    await this.db.query("delete from public.friends where (user_id = $1 and friend_id = $2) or (user_id = $2 and friend_id = $1)", [userId, otherId]);
  }

  async deleteUser(userId: string): Promise<void> {
    // Al borrar el usuario de Auth, ON DELETE CASCADE elimina perfil, inventario, cofres, compras, etc.
    await this.db.query("delete from auth.users where id = $1", [userId]);
  }

  async logEvent(userId: string | null, name: string, props: Record<string, unknown>): Promise<void> {
    await this.db.query("insert into public.events (user_id, name, props) values ($1, $2, $3::jsonb)", [userId, name, JSON.stringify(props)]);
  }
}
