import { trophyDelta, type MatchOutcome, type Side } from "@gol/shared";
import type { Delta, Store } from "../data/types";
import type { MatchResult, ResultReporter } from "../services";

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
  constructor(private store: Store) {}

  /** Construye el cambio para un lado. F7/F8 lo amplían con monedas, cofres, pase y misiones. */
  protected async buildDelta(result: MatchResult, side: Side, outcome: MatchOutcome): Promise<{ delta: Delta; rewards: SideRewards }> {
    const me = result.players[side];
    const opp = result.players[side === 0 ? 1 : 0];
    const trophies = result.ranked ? trophyDelta(me.trophies, opp.trophies, outcome) : 0;
    const delta: Delta = {
      trophies,
      match: { match_id: result.roomId, result: outcome },
      stats: outcome === "win" ? { wins: 1 } : outcome === "loss" ? { losses: 1 } : { draws: 1 },
    };
    return {
      delta,
      rewards: { outcome, trophies, totalTrophies: Math.max(0, me.trophies + trophies), coins: 0, chest: null, passXp: 0, missions: [] },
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
      const applied = await this.store.apply(p.userId, `match:${result.roomId}`, "match", delta);
      if (applied.applied) out[side] = rewards;
      await this.store.logEvent(p.userId, "match_end", { room: result.roomId, ranked: result.ranked, vsBot: result.vsBot, outcome, reason: result.reason, score: result.score }).catch(() => undefined);
    }
    return out;
  }
}
