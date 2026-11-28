export type Side = 0 | 1;

export type PowerupId =
  | "sprint"
  | "powerShot"
  | "fireShot"
  | "freeze"
  | "bigGoal"
  | "smallGoal"
  | "superJump"
  | "shield"
  | "magnet";

/** Efectos activos sobre un jugador (ticks restantes). `stun` lo causa el tiro de fuego, `frozen` el congelamiento. */
export type EffectId = PowerupId | "frozen" | "stun";

export interface PlayerStats {
  /** Multiplicadores (1 = normal). */
  speed: number;
  jump: number;
  kick: number;
  head: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  onGround: boolean;
  /** Ticks restantes de la animación de patada (0 = no patea). */
  kickTicks: number;
  kickCooldown: number;
  /** Ya golpeó la pelota en esta patada. */
  kickHit: boolean;
  prevInput: number;
  /** Barra de habilidad, 0..100. */
  charge: number;
  effects: Partial<Record<EffectId, number>>;
  stats: PlayerStats;
  ability: PowerupId;
}

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  lastTouch: -1 | Side;
  /** Ticks restantes como bola de fuego. */
  fire: number;
  stuckTicks: number;
}

export interface PickupState {
  id: number;
  type: PowerupId;
  x: number;
  y: number;
  ttl: number;
}

export type Period = "regular" | "golden" | "penalties";
export type Phase = "kickoff" | "play" | "pause" | "ended";

export interface PenaltyState {
  round: number;
  shooter: Side;
  goals: [number, number];
  taken: [number, number];
  attemptTicks: number;
}

export type MatchEvent =
  | { type: "goal"; scorer: Side; period: Period }
  | { type: "kick"; side: Side; power: number }
  | { type: "header"; side: Side }
  | { type: "chilena"; side: Side }
  | { type: "bounce"; strength: number }
  | { type: "post" }
  | { type: "whistle"; reason: "start" | "kickoff" | "golden" | "penalties" | "end" }
  | { type: "penalty"; shooter: Side; scored: boolean }
  | { type: "pickup"; side: Side; powerup: PowerupId }
  | { type: "ability"; side: Side; powerup: PowerupId }
  | { type: "frozen"; side: Side }
  | { type: "shieldBlock"; side: Side }
  | { type: "ended"; winner: Side | null };

export interface MatchConfig {
  seed: number;
  durationTicks: number;
  /** 0 desactiva el gol de oro. */
  goldenGoalTicks: number;
  penalties: boolean;
  powerupsEnabled: boolean;
  players: [PlayerSetup, PlayerSetup];
}

export interface PlayerSetup {
  stats: PlayerStats;
  ability: PowerupId;
}

export interface MatchState {
  tick: number;
  rng: number;
  period: Period;
  phase: Phase;
  /** Ticks restantes del periodo actual (regular o gol de oro). */
  timeLeft: number;
  /** Ticks restantes de la fase actual (kickoff o pausa). */
  phaseTicks: number;
  score: [number, number];
  players: [PlayerState, PlayerState];
  ball: BallState;
  pickups: PickupState[];
  nextPickupId: number;
  pickupTimer: number;
  penalty: PenaltyState | null;
  winner: Side | null;
  /** Lado que saca tras el último gol (recibe la pelota más cerca). */
  kickoffSide: Side;
  events: MatchEvent[];
}
