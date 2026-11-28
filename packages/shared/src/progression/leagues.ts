export type LeagueId = "bronze" | "silver" | "gold" | "diamond" | "legend";

export interface League {
  id: LeagueId;
  /** Clave i18n del nombre. */
  nameKey: string;
  minTrophies: number;
  color: number;
}

export const LEAGUES: readonly League[] = [
  { id: "bronze", nameKey: "league.bronze", minTrophies: 0, color: 0xcd7f32 },
  { id: "silver", nameKey: "league.silver", minTrophies: 400, color: 0xc0c0c0 },
  { id: "gold", nameKey: "league.gold", minTrophies: 1000, color: 0xffd23f },
  { id: "diamond", nameKey: "league.diamond", minTrophies: 1800, color: 0x48cae4 },
  { id: "legend", nameKey: "league.legend", minTrophies: 2800, color: 0x9d4edd },
];

export function leagueFor(trophies: number): League {
  let current = LEAGUES[0]!;
  for (const l of LEAGUES) if (trophies >= l.minTrophies) current = l;
  return current;
}

export function nextLeague(trophies: number): League | null {
  return LEAGUES.find((l) => l.minTrophies > trophies) ?? null;
}

export type MatchOutcome = "win" | "loss" | "draw";

/**
 * Trofeos ganados o perdidos en un partido clasificatorio.
 * Ganar a alguien con más trofeos da más; perder contra alguien con menos quita más.
 * Nunca se baja de 0 (lo garantiza también la base de datos).
 */
export function trophyDelta(mine: number, opponent: number, outcome: MatchOutcome): number {
  const diff = Math.max(-10, Math.min(10, Math.round((opponent - mine) / 25)));
  if (outcome === "win") return 30 + diff;
  if (outcome === "draw") return Math.round(diff / 2);
  const loss = -(25 - diff);
  // En Bronce bajo se pierde menos para no frustrar a los nuevos.
  return mine < 200 ? Math.round(loss / 2) : loss;
}
