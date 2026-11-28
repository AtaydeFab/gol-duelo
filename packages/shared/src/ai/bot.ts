import * as C from "../sim/constants";
import { attackDir } from "../sim/geometry";
import { Input } from "../sim/input";
import { chargeFull, goalHeight, isImmobile, jumpMultiplier, opponentOf } from "../sim/powerups";
import type { MatchState, Side } from "../sim/types";
import { nextRandom } from "../util/rng";

export type BotDifficulty = 1 | 2 | 3;

export interface BotProfile {
  /** Ticks entre decisiones (más = reacciona más lento). */
  reactionTicks: number;
  /** Error de posicionamiento en píxeles. */
  aimError: number;
  /** Ticks de predicción de la trayectoria de la pelota. */
  lookahead: number;
  /** Probabilidad de intentar cabezazo/chilena cuando la pelota va alta. */
  airSkill: number;
  /** Probabilidad de patear cuando puede. */
  kickRate: number;
  /** Probabilidad (por decisión) de usar la habilidad con la barra llena. */
  powerRate: number;
  /** Lo bien que defiende su portería (0..1). */
  defense: number;
  /** Distancia a la portería rival desde la que tira; más lejos conduce la pelota. */
  shootRange: number;
}

export const BOT_PROFILES: Record<BotDifficulty, BotProfile> = {
  1: { reactionTicks: 6, aimError: 60, lookahead: 4, airSkill: 0.15, kickRate: 0.45, powerRate: 0.05, defense: 0.3, shootRange: 2000 },
  2: { reactionTicks: 3, aimError: 28, lookahead: 9, airSkill: 0.45, kickRate: 0.8, powerRate: 0.2, defense: 0.65, shootRange: 700 },
  3: { reactionTicks: 2, aimError: 18, lookahead: 12, airSkill: 0.85, kickRate: 1, powerRate: 0.5, defense: 0.95, shootRange: 560 },
};

/** Perfil intermedio para un nivel continuo 0..1 (útil para emparejar por trofeos). */
export function profileForSkill(skill: number): BotProfile {
  const s = Math.max(0, Math.min(1, skill));
  const a = s < 0.5 ? BOT_PROFILES[1] : BOT_PROFILES[2];
  const b = s < 0.5 ? BOT_PROFILES[2] : BOT_PROFILES[3];
  const t = s < 0.5 ? s * 2 : (s - 0.5) * 2;
  const mix = (x: number, y: number) => x + (y - x) * t;
  return {
    reactionTicks: Math.round(mix(a.reactionTicks, b.reactionTicks)),
    aimError: mix(a.aimError, b.aimError),
    lookahead: Math.round(mix(a.lookahead, b.lookahead)),
    airSkill: mix(a.airSkill, b.airSkill),
    kickRate: mix(a.kickRate, b.kickRate),
    powerRate: mix(a.powerRate, b.powerRate),
    defense: mix(a.defense, b.defense),
    shootRange: mix(a.shootRange, b.shootRange),
  };
}

interface Predicted {
  x: number;
  y: number;
}

/** Predicción simple de la pelota: gravedad y rebote en suelo/paredes, sin jugadores. */
export function predictBall(state: MatchState, ticks: number): Predicted {
  const b = state.ball;
  let x = b.x;
  let y = b.y;
  let vx = b.vx;
  let vy = b.vy;
  const dt = 1 / C.TICK_RATE;
  const g = b.fire > 0 ? C.BALL_GRAVITY * 0.45 : C.BALL_GRAVITY;
  for (let i = 0; i < ticks; i++) {
    vy += g * dt;
    x += vx * dt;
    y += vy * dt;
    if (y > C.GROUND_Y - C.BALL_R) {
      y = C.GROUND_Y - C.BALL_R;
      vy = -vy * C.BALL_REST_GROUND;
    }
    if (x < C.BALL_R) {
      x = C.BALL_R;
      vx = -vx * 0.4;
    }
    if (x > C.FIELD_W - C.BALL_R) {
      x = C.FIELD_W - C.BALL_R;
      vx = -vx * 0.4;
    }
  }
  return { x, y };
}

/**
 * ¿Si salta ahora, su cabeza se encontrará con la pelota (pelota por encima del centro)?
 * Simula juntos el salto del jugador y la trayectoria de la pelota.
 */
export function jumpMeetsBall(state: MatchState, side: Side, horizon = 24): boolean {
  const p = state.players[side];
  const b = state.ball;
  const dt = 1 / C.TICK_RATE;
  let px = p.x;
  let py = p.y;
  let pvy = -C.PLAYER_JUMP_V * jumpMultiplier(p);
  let bx = b.x;
  let by = b.y;
  const bvx = b.vx;
  let bvy = b.vy;
  const g = b.fire > 0 ? C.BALL_GRAVITY * 0.45 : C.BALL_GRAVITY;
  const reach = C.PLAYER_R + C.BALL_R + 6;
  for (let i = 0; i < horizon; i++) {
    pvy += C.GRAVITY * dt;
    px += p.vx * dt;
    py = Math.min(C.GROUND_Y - C.PLAYER_R, py + pvy * dt);
    bvy += g * dt;
    bx += bvx * dt;
    by += bvy * dt;
    if (by > C.GROUND_Y - C.BALL_R) {
      by = C.GROUND_Y - C.BALL_R;
      bvy = -bvy * C.BALL_REST_GROUND;
    }
    const dx = bx - px;
    const dy = by - py;
    if (dx * dx + dy * dy < reach * reach) return dy < -C.PLAYER_R * 0.3;
  }
  return false;
}

/**
 * Cerebro de un bot. No toca el RNG del partido (tiene el suyo), así que
 * añadir un bot no cambia la simulación del rival.
 */
export class BotBrain {
  private rng: { rng: number };
  private held = 0;
  private wait = 0;
  readonly profile: BotProfile;

  constructor(
    readonly side: Side,
    profile: BotDifficulty | BotProfile,
    seed = 1,
  ) {
    this.profile = typeof profile === "number" ? BOT_PROFILES[profile] : profile;
    this.rng = { rng: (seed ^ (side === 0 ? 0x9e3779b9 : 0x7f4a7c15)) >>> 0 };
  }

  private rand(): number {
    return nextRandom(this.rng);
  }

  decide(state: MatchState): number {
    if (state.phase !== "play") {
      this.wait = 0;
      this.held = 0;
      return 0;
    }
    if (this.wait > 0) {
      this.wait--;
      // Mantiene la última decisión, pero suelta patada/salto/poder (son pulsaciones).
      return this.held & (Input.LEFT | Input.RIGHT);
    }
    this.wait = this.profile.reactionTicks - 1;
    this.held = this.think(state);
    return this.held;
  }

  private goodMomentForAbility(state: MatchState, ability: MatchState["players"][0]["ability"], distX: number, defending: boolean): boolean {
    const me = state.players[this.side];
    switch (ability) {
      case "superJump":
        return state.ball.y < me.y - 180 && distX < 200;
      case "shield":
        return defending;
      case "powerShot":
      case "fireShot":
      case "magnet":
        return distX < 250;
      default:
        return true;
    }
  }

  private think(state: MatchState): number {
    const side = this.side;
    const me = state.players[side];
    const opp = state.players[opponentOf(side)];
    const dir = attackDir(side);
    const ball = state.ball;
    const P = this.profile;
    if (isImmobile(me)) return 0;

    const penalties = state.period === "penalties";
    const keeper = penalties && state.penalty!.shooter !== side;
    const ownGoalX = dir > 0 ? C.GOAL_LINE_L : C.GOAL_LINE_R;
    const pred = predictBall(state, P.lookahead);
    const noise = (this.rand() - 0.5) * 2 * P.aimError;

    // "Adelante" = hacia la portería rival.
    const ahead = (pred.x - me.x) * dir;
    const ballToMyGoal = ball.vx * dir < -150;
    const ballDistToMyGoal = Math.abs(pred.x - ownGoalX);
    const myReach = Math.abs(me.x - pred.x) / Math.max(1, C.PLAYER_SPEED * me.stats.speed);
    const oppReach = Math.abs(opp.x - pred.x) / Math.max(1, C.PLAYER_SPEED * opp.stats.speed);
    // El rival llega antes y está "detrás" de la pelota mirando a mi portería: amenaza.
    const oppBehindBall = (opp.x - ball.x) * dir > 0;
    const threatened = (oppReach + 0.12 < myReach && oppBehindBall) || (ballToMyGoal && ahead < 0 && ballDistToMyGoal < 700);
    const guardX = ownGoalX + dir * (C.PLAYER_R + 40);

    let targetX: number;
    let defending = false;
    if (keeper) {
      targetX = ballDistToMyGoal < 280 ? pred.x - dir * 20 : guardX + noise * 0.3;
      defending = true;
    } else if (threatened && ballDistToMyGoal > C.FIELD_W * 0.55 && !ballToMyGoal) {
      // Pelota en campo rival y el rival la tiene: presionar a media distancia para cortar el despeje.
      targetX = pred.x - dir * 230 + noise;
    } else if (threatened && this.rand() < P.defense) {
      // Defender: colocarse entre la pelota y la portería, cerca de la línea.
      defending = true;
      const between = ownGoalX + (pred.x - ownGoalX) * 0.15;
      targetX = dir > 0 ? Math.max(guardX, Math.min(between, pred.x - dir * 60)) : Math.min(guardX, Math.max(between, pred.x - dir * 60));
      targetX += noise * 0.5;
    } else if (ahead < -C.PLAYER_R * 0.3) {
      // La pelota está detrás: rodearla para quedar del lado de mi portería.
      targetX = pred.x - dir * (C.PLAYER_R + C.BALL_R + 25) + noise;
    } else {
      // Atacar: colocarse justo detrás de la pelota.
      targetX = pred.x - dir * (C.PLAYER_R + C.BALL_R - 10) + noise;
    }

    // Ir por un power-up cercano si no hay peligro.
    if (!defending) {
      for (const pk of state.pickups) {
        if (Math.abs(pk.x - me.x) < 200 && Math.abs(pk.y - me.y) < 200 && this.rand() < 0.5) targetX = pk.x;
      }
    }

    let input = 0;
    const dx = targetX - me.x;
    if (dx > 10) input |= Input.RIGHT;
    else if (dx < -10) input |= Input.LEFT;

    // Patada: pelota delante y cerca del pie.
    const fx = me.x + dir * C.PLAYER_R * 0.8;
    const fy = me.y + C.PLAYER_R * 0.35;
    const bdx = ball.x - fx;
    const bdy = ball.y - fy;
    const near = bdx * bdx + bdy * bdy < (C.KICK_REACH + C.BALL_R + 8) ** 2 && (ball.x - me.x) * dir > -C.PLAYER_R * 0.3;
    const oppGoalX = dir > 0 ? C.GOAL_LINE_R : C.GOAL_LINE_L;
    const distToOppGoal = Math.abs(oppGoalX - ball.x);
    const oppGap = (opp.x - ball.x) * dir;
    // Rival delante, entre la pelota y su portería: tirar por encima a tiempo (globo).
    const lobChance = oppGap > 150 && oppGap < 340;
    const pressured = Math.abs(opp.x - ball.x) < 170 || lobChance;
    const wantShot = distToOppGoal < P.shootRange || pressured || ballDistToMyGoal < 300;
    if (near && me.kickCooldown === 0 && wantShot && this.rand() < P.kickRate) input |= Input.KICK;
    // Conducir: si no tira, empuja la pelota con el cuerpo hacia adelante.
    if (near && !wantShot && !defending) input = (input & ~(Input.LEFT | Input.RIGHT)) | (dir > 0 ? Input.RIGHT : Input.LEFT);

    // Juego aéreo: cabezazo o chilena.
    const distX = Math.abs(ball.x - me.x);
    const high = pred.y < me.y - C.PLAYER_R * 0.6;
    if (me.onGround && high && distX < 260 && this.rand() < P.airSkill && jumpMeetsBall(state, side)) input |= Input.JUMP;
    if (!me.onGround && ball.y < me.y && distX < C.PLAYER_R + 30 && this.rand() < P.airSkill) input |= Input.KICK;
    // Bloquear un tiro alto que va a mi portería.
    if (defending && ballToMyGoal && ball.y < me.y - 30 && distX < 260 && me.onGround && this.rand() < P.defense && jumpMeetsBall(state, side)) input |= Input.JUMP;
    // Pelota encima de mi travesaño: saltar para sacarla.
    if (Math.abs(ball.x - ownGoalX) < 110 && ball.y < C.GROUND_Y - goalHeight(state, side) && me.onGround && distX < 120) input |= Input.JUMP;

    if (!penalties && chargeFull(me) && this.rand() < P.powerRate && this.goodMomentForAbility(state, me.ability, distX, defending)) input |= Input.POWER;
    return input;
  }
}
