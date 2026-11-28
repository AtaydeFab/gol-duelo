import { activeMissions, missionProgress, rollChestType, seasonAt, trophyDelta, type MatchOutcome, type Side } from "@gol/shared";
import { ConflictError, type Delta, type Store } from "../data/types";
import type { MatchResult, ResultReporter } from "../services";
import { economy } from "./economy";
import { secureRandom } from "./PlayerService";

export interface SideRewards {
  outcome: MatchOutcome;
  trophies: number;
  totalTrophies: number;
  coins: number;
  chest: string | null;
  passXp: number;
  missions: string[];
}

/** Calcula y aplica las recompensas de un partido. Idempotente por sala (`match:<roomId>`). */
export class GameService implements ResultReporter {
  constructor(
    private store: Store,
    private now: () => number = Date.now,
  ) {}

  /** Construye el cambio para un lado: trofeos, estadísticas, monedas y cofre. F8 añade pase y misiones. */
  protected async buildDelta(result: MatchResult, side: Side, outcome: MatchOutcome): Promise<{ delta: Delta; rewards: SideRewards }> {
    const me = result.players[side];
    const opp = result.players[side === 0 ? 1 : 0];
    const eco = economy();
    const trophies = result.ranked ? trophyDelta(me.trophies, opp.trophies, outcome) : 0;
    const rewardable = result.ranked || !eco.match.rankedOnlyRewards;
    const coins = rewardable ? eco.match.coins[outcome] : 0;
    const delta: Delta = {
      trophies,
      coins,
      match: { match_id: result.roomId, result: outcome },
      stats: outcome === "win" ? { wins: 1 } : outcome === "loss" ? { losses: 1 } : { draws: 1 },
    };
    let chest: string | null = null;
    if (outcome === "win" && rewardable && eco.match.chestOnWin && me.userId) {
      const player = await this.store.getPlayer(me.userId);
      const used = new Set(player?.chests.map((c) => c.slot) ?? []);
      const slot = [...Array(eco.chestSlots).keys()].find((i) => !used.has(i));
      if (slot !== undefined) {
        chest = rollChestType(eco, secureRandom);
        delta.chest_add = { type: chest, slot };
      }
    }
    // Pase de temporada y misiones (solo partidos que dan recompensas).
    let passXp = 0;
    const missions: string[] = [];
    if (rewardable && me.userId) {
      const now = this.now();
      passXp = eco.pass.matchXp[outcome];
      delta.pass = { season_id: seasonAt(now).id, xp: passXp };
      const stats = {
        outcome,
        goals: result.score[side],
        conceded: result.score[side === 0 ? 1 : 0],
        headers: result.stats?.[side].headers ?? 0,
        abilities: result.stats?.[side].abilities ?? 0,
      };
      delta.missions = [];
      for (const m of activeMissions(eco.missions, me.userId, now)) {
        const inc = missionProgress(m.kind, stats);
        if (inc > 0) {
          delta.missions.push({ id: m.id, period: m.period, progress: inc });
          missions.push(m.id);
        }
      }
    }
    return {
      delta,
      rewards: { outcome, trophies, totalTrophies: Math.max(0, me.trophies + trophies), coins, chest, passXp, missions },
    };
  }

  async report(result: MatchResult): Promise<[SideRewards | null, SideRewards | null]> {
    const out: [SideRewards | null, SideRewards | null] = [null, null];
    for (const side of [0, 1] as const) {
      const p = result.players[side];
      if (p.isBot || !p.userId) continue;
      // Un abandono a los pocos segundos no cuenta como partido jugado para quien se fue... pero sí pierde trofeos.
      const outcome: MatchOutcome = result.winner === null ? "draw" : result.winner === side ? "win" : "loss";
      const { delta, rewards } = await this.buildDelta(result, side, outcome);
      let applied;
      try {
        applied = await this.store.apply(p.userId, `match:${result.roomId}`, "match", delta);
      } catch (e) {
        // Si el cofre chocó (p. ej. la ranura se ocupó), se registra el partido sin cofre: nunca se pierden los trofeos.
        if (!(e instanceof ConflictError) || !delta.chest_add) throw e;
        delete delta.chest_add;
        rewards.chest = null;
        applied = await this.store.apply(p.userId, `match:${result.roomId}`, "match", delta);
      }
      if (applied.applied) out[side] = rewards;
      await this.store.logEvent(p.userId, "match_end", { room: result.roomId, ranked: result.ranked, vsBot: result.vsBot, outcome, reason: result.reason, score: result.score }).catch(() => undefined);
    }
    return out;
  }
}
