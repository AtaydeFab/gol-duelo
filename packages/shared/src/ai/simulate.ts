import { getCharacter, statsFor } from "../characters";
import { createMatch, defaultMatchConfig, stepMatch } from "../sim/match";
import type { MatchConfig, MatchState, Side } from "../sim/types";
import { BotBrain, type BotDifficulty, type BotProfile } from "./bot";

export interface BotMatchResult {
  winner: Side | null;
  score: [number, number];
  ticks: number;
  period: MatchState["period"];
  kicks: number;
}

export interface BotMatchOptions {
  characters: [string, string];
  difficulty: [BotDifficulty | BotProfile, BotDifficulty | BotProfile];
  seed: number;
  config?: Partial<MatchConfig>;
  /** Límite de seguridad de ticks. */
  maxTicks?: number;
}

/** Juega un partido completo bot contra bot sin interfaz. */
export function runBotMatch(opts: BotMatchOptions): BotMatchResult {
  const [a, b] = opts.characters;
  const config: MatchConfig = {
    ...defaultMatchConfig(
      [
        { stats: statsFor(a), ability: getCharacter(a).ability },
        { stats: statsFor(b), ability: getCharacter(b).ability },
      ],
      opts.seed,
    ),
    ...opts.config,
  };
  const state = createMatch(config);
  const bots = [new BotBrain(0, opts.difficulty[0], opts.seed), new BotBrain(1, opts.difficulty[1], opts.seed + 1)];
  const max = opts.maxTicks ?? 20_000;
  let kicks = 0;
  while (state.phase !== "ended" && state.tick < max) {
    stepMatch(state, [bots[0]!.decide(state), bots[1]!.decide(state)], config);
    for (const e of state.events) if (e.type === "kick") kicks++;
  }
  if (state.phase !== "ended") throw new Error(`El partido no terminó en ${max} ticks (semilla ${opts.seed})`);
  return { winner: state.winner, score: [...state.score] as [number, number], ticks: state.tick, period: state.period, kicks };
}
