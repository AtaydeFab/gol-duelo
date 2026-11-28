import { createMatch, defaultMatchConfig, getCharacter, statsFor, type MatchConfig, type PlayerSetup } from "../src/index";

export function setup(id: string, level = 1): PlayerSetup {
  return { stats: statsFor(id, level), ability: getCharacter(id).ability };
}

export function config(overrides: Partial<MatchConfig> = {}, a = "rayo", b = "canon"): MatchConfig {
  return { ...defaultMatchConfig([setup(a), setup(b)], 1234), ...overrides };
}

export function playing(cfg: MatchConfig) {
  const s = createMatch(cfg);
  s.phase = "play";
  s.phaseTicks = 0;
  return s;
}
