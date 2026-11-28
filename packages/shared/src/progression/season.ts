/**
 * Temporadas de 4 semanas, misiones diarias/semanales y pase.
 * Todo se calcula a partir de la hora (UTC), sin estado global.
 */
export const SEASON_EPOCH = Date.UTC(2026, 0, 5); // lunes 5 de enero de 2026
export const SEASON_DAYS = 28;
const DAY = 86_400_000;

export interface SeasonInfo {
  id: string;
  number: number;
  startsAt: string;
  endsAt: string;
}

export function seasonAt(nowMs: number): SeasonInfo {
  const n = Math.floor((nowMs - SEASON_EPOCH) / (SEASON_DAYS * DAY));
  const start = SEASON_EPOCH + n * SEASON_DAYS * DAY;
  return { id: `S${n + 1}`, number: n + 1, startsAt: new Date(start).toISOString(), endsAt: new Date(start + SEASON_DAYS * DAY).toISOString() };
}

export function dayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Semana ISO: "2026-W48". */
export function weekKey(nowMs: number): string {
  const d = new Date(nowMs);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / DAY + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export type MissionKind = "play" | "win" | "goals" | "headers" | "abilities" | "cleanSheet";

export interface MissionDef {
  id: string;
  kind: MissionKind;
  target: number;
  coins: number;
  passXp: number;
}

export interface MissionsConfig {
  daily: { count: number; pool: MissionDef[] };
  weekly: { count: number; pool: MissionDef[] };
}

export interface PassTierReward {
  coins?: number;
  gems?: number;
  cards?: { character: string; amount: number };
  item?: string;
}

export interface PassConfig {
  xpPerTier: number;
  tiers: { free: PassTierReward; premium: PassTierReward }[];
  matchXp: { win: number; draw: number; loss: number };
}

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Elige `count` misiones del grupo de forma determinista para un jugador y periodo. */
export function pickMissions(pool: readonly MissionDef[], count: number, userId: string, period: string, rerolls = 0): MissionDef[] {
  const scored = pool.map((m) => ({ m, k: hash(`${userId}|${period}|${rerolls}|${m.id}`) }));
  scored.sort((a, b) => a.k - b.k);
  return scored.slice(0, Math.min(count, pool.length)).map((x) => x.m);
}

export interface ActiveMission extends MissionDef {
  period: string;
  scope: "daily" | "weekly";
}

/** Id reservado para contar cuántas veces se cambiaron las misiones diarias (anuncio). */
export const REROLL_MISSION_ID = "_rerolls";

export function activeMissions(cfg: MissionsConfig, userId: string, nowMs: number, dailyRerolls = 0): ActiveMission[] {
  const d = dayKey(nowMs);
  const w = weekKey(nowMs);
  return [
    ...pickMissions(cfg.daily.pool, cfg.daily.count, userId, d, dailyRerolls).map((m) => ({ ...m, period: d, scope: "daily" as const })),
    ...pickMissions(cfg.weekly.pool, cfg.weekly.count, userId, w).map((m) => ({ ...m, period: w, scope: "weekly" as const })),
  ];
}

export interface MatchStatsForMissions {
  outcome: "win" | "loss" | "draw";
  goals: number;
  conceded: number;
  headers: number;
  abilities: number;
}

/** Cuánto avanza cada tipo de misión con un partido. */
export function missionProgress(kind: MissionKind, s: MatchStatsForMissions): number {
  switch (kind) {
    case "play":
      return 1;
    case "win":
      return s.outcome === "win" ? 1 : 0;
    case "goals":
      return s.goals;
    case "headers":
      return s.headers;
    case "abilities":
      return s.abilities;
    case "cleanSheet":
      return s.outcome === "win" && s.conceded === 0 ? 1 : 0;
  }
}

export function passTier(cfg: PassConfig, xp: number): number {
  return Math.min(cfg.tiers.length, Math.floor(xp / cfg.xpPerTier));
}
