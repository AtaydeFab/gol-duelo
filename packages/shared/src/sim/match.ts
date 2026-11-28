import * as C from "./constants";
import { attackDir, circleVsBox, crossbarBox } from "./geometry";
import { Input } from "./input";
import {
  addCharge,
  applyPowerup,
  chargeFull,
  fireTicks,
  goalHeight,
  hasEffect,
  initialPickupTimer,
  isImmobile,
  jumpMultiplier,
  kickMultiplier,
  magnetParams,
  opponentOf,
  POWERUPS_CONFIG,
  shieldActive,
  speedMultiplier,
  stunTicks,
  tickEffects,
  updatePickups,
} from "./powerups";
import type { BallState, MatchConfig, MatchEvent, MatchState, PlayerSetup, PlayerState, Side } from "./types";

const SIDES = [0, 1] as const;

export const DEFAULT_MATCH_SECONDS = 90;
export const DEFAULT_GOLDEN_SECONDS = 30;

export function defaultMatchConfig(players: [PlayerSetup, PlayerSetup], seed = 1): MatchConfig {
  return {
    seed,
    durationTicks: C.secondsToTicks(DEFAULT_MATCH_SECONDS),
    goldenGoalTicks: C.secondsToTicks(DEFAULT_GOLDEN_SECONDS),
    penalties: true,
    powerupsEnabled: true,
    players,
  };
}

function makePlayer(setup: PlayerSetup): PlayerState {
  return {
    x: 0,
    y: C.GROUND_Y - C.PLAYER_R,
    vx: 0,
    vy: 0,
    onGround: true,
    kickTicks: 0,
    kickCooldown: 0,
    kickHit: false,
    prevInput: 0,
    charge: 0,
    effects: {},
    stats: { ...setup.stats },
    ability: setup.ability,
  };
}

function makeBall(): BallState {
  return { x: C.CENTER_X, y: C.GROUND_Y - 260, vx: 0, vy: 0, lastTouch: -1, fire: 0, stuckTicks: 0 };
}

export function createMatch(config: MatchConfig): MatchState {
  const state: MatchState = {
    tick: 0,
    rng: config.seed >>> 0,
    period: "regular",
    phase: "kickoff",
    timeLeft: config.durationTicks,
    phaseTicks: C.KICKOFF_TICKS,
    score: [0, 0],
    players: [makePlayer(config.players[0]), makePlayer(config.players[1])],
    ball: makeBall(),
    pickups: [],
    nextPickupId: 1,
    pickupTimer: initialPickupTimer(),
    penalty: null,
    winner: null,
    kickoffSide: 0,
    events: [{ type: "whistle", reason: "start" }],
  };
  resetPositions(state);
  return state;
}

/** Copia profunda del estado (para predicción, repeticiones o pruebas). */
export function cloneMatch(state: MatchState): MatchState {
  return structuredClone(state);
}

function resetPlayer(p: PlayerState, x: number): void {
  p.x = x;
  p.y = C.GROUND_Y - C.PLAYER_R;
  p.vx = 0;
  p.vy = 0;
  p.onGround = true;
  p.kickTicks = 0;
  p.kickCooldown = 0;
  p.kickHit = false;
}

function resetPositions(state: MatchState): void {
  resetPlayer(state.players[0], C.CENTER_X - C.PLAYER_START_OFFSET);
  resetPlayer(state.players[1], C.CENTER_X + C.PLAYER_START_OFFSET);
  const b = state.ball;
  // La pelota cae un poco hacia el lado que recibió el gol.
  b.x = C.CENTER_X - attackDir(state.kickoffSide) * 30;
  b.y = C.GROUND_Y - 260;
  b.vx = 0;
  b.vy = 0;
  b.fire = 0;
  b.stuckTicks = 0;
  b.lastTouch = -1;
  state.pickups = [];
}

function setupPenalty(state: MatchState): void {
  const pen = state.penalty!;
  const shooter = pen.shooter;
  const keeper = opponentOf(shooter);
  const dir = attackDir(shooter);
  resetPlayer(state.players[shooter], C.CENTER_X + dir * 20);
  resetPlayer(state.players[keeper], dir > 0 ? C.GOAL_LINE_R - 40 : C.GOAL_LINE_L + 40);
  for (const s of SIDES) state.players[s].effects = {};
  const b = state.ball;
  b.x = C.CENTER_X + dir * 110;
  b.y = C.GROUND_Y - C.BALL_R;
  b.vx = 0;
  b.vy = 0;
  b.fire = 0;
  b.stuckTicks = 0;
  b.lastTouch = -1;
  state.pickups = [];
  pen.attemptTicks = C.PENALTY_ATTEMPT_TICKS;
  state.phase = "kickoff";
  state.phaseTicks = 30;
}

// ---------------------------------------------------------------------------
// Paso de simulación
// ---------------------------------------------------------------------------

/**
 * Avanza el partido un tick (1/30 s) con las entradas de ambos jugadores.
 * Modifica `state` y lo devuelve. Es determinista: mismo estado + mismas entradas = mismo resultado.
 */
export function stepMatch(state: MatchState, inputs: readonly [number, number], config: MatchConfig): MatchState {
  const events: MatchEvent[] = [];
  state.events = events;
  if (state.phase === "ended") return state;
  state.tick++;

  if (state.phase === "kickoff") {
    state.phaseTicks--;
    for (const s of SIDES) state.players[s].prevInput = inputs[s];
    if (state.phaseTicks <= 0) {
      state.phase = "play";
      events.push({ type: "whistle", reason: "kickoff" });
    }
    return state;
  }

  const live = state.phase === "play";
  const penalties = state.period === "penalties";

  for (const s of SIDES) {
    const p = state.players[s];
    tickEffects(p);
    // En penales solo el que tira puede usar su habilidad, y no hay barra.
    const input = inputs[s];
    if (live && !penalties) {
      addCharge(p, POWERUPS_CONFIG.charge.perSecond / C.TICK_RATE);
      if (config.powerupsEnabled && input & Input.POWER && !(p.prevInput & Input.POWER) && chargeFull(p) && !isImmobile(p)) {
        p.charge = 0;
        applyPowerup(state, s, p.ability, events);
        events.push({ type: "ability", side: s, powerup: p.ability });
      }
    }
    controlPlayer(p, s, input);
    p.prevInput = input;
  }
  if (state.ball.fire > 0) state.ball.fire--;

  for (let i = 0; i < C.SUBSTEPS; i++) substep(state, events, live);

  if (live && config.powerupsEnabled && !penalties) updatePickups(state, events, C.PLAYER_R);

  if (live) checkGoals(state, events, config);
  if (state.phase === "play" && !penalties) {
    state.timeLeft--;
    if (state.timeLeft <= 0) endOfPeriod(state, events, config);
  } else if (state.phase === "play" && penalties) {
    checkPenaltyAttempt(state, events);
  } else if (state.phase === "pause") {
    state.phaseTicks--;
    if (state.phaseTicks <= 0) afterPause(state, events, config);
  }
  return state;
}

function controlPlayer(p: PlayerState, side: Side, input: number): void {
  if (p.kickTicks > 0) p.kickTicks--;
  if (p.kickCooldown > 0) p.kickCooldown--;
  if (isImmobile(p)) {
    p.vx *= 0.5;
    return;
  }
  const speed = C.PLAYER_SPEED * speedMultiplier(p);
  let target = 0;
  if (input & Input.LEFT) target -= speed;
  if (input & Input.RIGHT) target += speed;
  const accel = (p.onGround ? C.PLAYER_ACCEL_GROUND : C.PLAYER_ACCEL_AIR) / C.TICK_RATE;
  if (p.vx < target) p.vx = Math.min(target, p.vx + accel);
  else if (p.vx > target) p.vx = Math.max(target, p.vx - accel);

  if (input & Input.JUMP && p.onGround) {
    p.vy = -C.PLAYER_JUMP_V * jumpMultiplier(p);
    p.onGround = false;
  }
  if (input & Input.KICK && !(p.prevInput & Input.KICK) && p.kickCooldown === 0) {
    p.kickTicks = C.KICK_TICKS;
    p.kickCooldown = C.KICK_COOLDOWN_TICKS;
    p.kickHit = false;
  }
  void side;
}

function substep(state: MatchState, events: MatchEvent[], live: boolean): void {
  const dt = C.DT;
  const heights: [number, number] = [goalHeight(state, 0), goalHeight(state, 1)];
  const bars = [crossbarBox(0, heights[0]), crossbarBox(1, heights[1])];

  // --- Jugadores ---
  for (const s of SIDES) {
    const p = state.players[s];
    p.vy += C.GRAVITY * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.onGround = false;
    if (p.y + C.PLAYER_R >= C.GROUND_Y) {
      p.y = C.GROUND_Y - C.PLAYER_R;
      p.vy = 0;
      p.onGround = true;
    }
    if (p.y - C.PLAYER_R < 0) {
      p.y = C.PLAYER_R;
      if (p.vy < 0) p.vy = 0;
    }
    if (p.x < C.PLAYER_R) {
      p.x = C.PLAYER_R;
      if (p.vx < 0) p.vx = 0;
    }
    if (p.x > C.FIELD_W - C.PLAYER_R) {
      p.x = C.FIELD_W - C.PLAYER_R;
      if (p.vx > 0) p.vx = 0;
    }
    for (const bar of bars) {
      const hit = circleVsBox(p.x, p.y, C.PLAYER_R, bar);
      if (!hit) continue;
      p.x += hit.nx * hit.depth;
      p.y += hit.ny * hit.depth;
      const vn = p.vx * hit.nx + p.vy * hit.ny;
      if (vn < 0) {
        p.vx -= vn * hit.nx;
        p.vy -= vn * hit.ny;
      }
      if (hit.ny < -0.5) p.onGround = true;
    }
  }

  // --- Choque entre jugadores (masas iguales) ---
  {
    const a = state.players[0];
    const b = state.players[1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    const min = C.PLAYER_R * 2;
    if (d2 < min * min) {
      const d = Math.sqrt(d2) || 1e-6;
      const nx = d2 > 1e-9 ? dx / d : 1;
      const ny = d2 > 1e-9 ? dy / d : 0;
      const push = (min - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const j = rel * 0.6;
        a.vx += j * nx;
        a.vy += j * ny;
        b.vx -= j * nx;
        b.vy -= j * ny;
      }
      // Si uno cae encima del otro, puede volver a saltar.
      if (ny > 0.6) a.onGround = true;
      if (ny < -0.6) b.onGround = true;
    }
  }

  // --- Pelota ---
  const ball = state.ball;
  for (const s of SIDES) {
    const p = state.players[s];
    if (hasEffect(p, "magnet") && !isImmobile(p)) {
      const { radius, strength } = magnetParams();
      const tx = p.x + attackDir(s) * (C.PLAYER_R + C.BALL_R);
      const ty = p.y + C.PLAYER_R * 0.4;
      const dx = tx - ball.x;
      const dy = ty - ball.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      // No frena sus propios tiros: solo atrae si la pelota no sale disparada hacia adelante.
      const outgoing = ball.vx * attackDir(s) > 350;
      if (d < radius && d > 1 && !outgoing) {
        ball.vx += (dx / d) * strength * dt;
        ball.vy += (dy / d) * strength * dt;
      }
    }
  }

  const gravity = ball.fire > 0 ? C.BALL_GRAVITY * 0.45 : C.BALL_GRAVITY;
  ball.vy += gravity * dt;
  const drag = 1 - C.BALL_AIR_DRAG * dt;
  ball.vx *= drag;
  ball.vy *= drag;
  const sp2 = ball.vx * ball.vx + ball.vy * ball.vy;
  if (sp2 > C.BALL_MAX_SPEED * C.BALL_MAX_SPEED) {
    const k = C.BALL_MAX_SPEED / Math.sqrt(sp2);
    ball.vx *= k;
    ball.vy *= k;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // Suelo
  if (ball.y + C.BALL_R >= C.GROUND_Y) {
    ball.y = C.GROUND_Y - C.BALL_R;
    if (ball.vy > 0) {
      if (ball.vy > 250) events.push({ type: "bounce", strength: Math.min(1, ball.vy / 1200) });
      if (ball.vy > 60) {
        ball.vy = -ball.vy * C.BALL_REST_GROUND;
        ball.vx *= C.BALL_GROUND_IMPACT_KEEP;
      } else {
        ball.vy = 0;
      }
    }
    ball.vx *= 1 - C.BALL_GROUND_FRICTION * dt;
  }
  // Techo
  if (ball.y - C.BALL_R < 0) {
    ball.y = C.BALL_R;
    if (ball.vy < 0) ball.vy = -ball.vy * C.BALL_REST_WALL;
  }
  // Paredes (fondo de las porterías)
  if (ball.x - C.BALL_R < 0) {
    ball.x = C.BALL_R;
    if (ball.vx < 0) ball.vx = -ball.vx * C.BALL_REST_WALL * 0.5;
  }
  if (ball.x + C.BALL_R > C.FIELD_W) {
    ball.x = C.FIELD_W - C.BALL_R;
    if (ball.vx > 0) ball.vx = -ball.vx * C.BALL_REST_WALL * 0.5;
  }
  // Travesaños
  let onBar = false;
  for (const bar of bars) {
    const hit = circleVsBox(ball.x, ball.y, C.BALL_R, bar);
    if (!hit) continue;
    ball.x += hit.nx * hit.depth;
    ball.y += hit.ny * hit.depth;
    const vn = ball.vx * hit.nx + ball.vy * hit.ny;
    if (vn < 0) {
      if (vn < -300) events.push({ type: "post" });
      ball.vx -= (1 + C.BALL_REST_WALL) * vn * hit.nx;
      ball.vy -= (1 + C.BALL_REST_WALL) * vn * hit.ny;
    }
    if (hit.ny < -0.5) onBar = true;
  }
  // Escudo: barrera en la línea de gol mientras dure el efecto.
  if (live) {
    for (const s of SIDES) {
      if (!shieldActive(state, s)) continue;
      const lineX = s === 0 ? C.GOAL_LINE_L : C.GOAL_LINE_R;
      const top = C.GROUND_Y - heights[s];
      if (ball.y < top) continue;
      if (s === 0 && ball.x - C.BALL_R < lineX && ball.x > lineX - C.BALL_R * 2 && ball.vx < 0) {
        ball.x = lineX + C.BALL_R;
        ball.vx = -ball.vx * 0.9;
        events.push({ type: "shieldBlock", side: s });
      } else if (s === 1 && ball.x + C.BALL_R > lineX && ball.x < lineX + C.BALL_R * 2 && ball.vx > 0) {
        ball.x = lineX - C.BALL_R;
        ball.vx = -ball.vx * 0.9;
        events.push({ type: "shieldBlock", side: s });
      }
    }
  }

  // Jugadores contra pelota
  for (const s of SIDES) collidePlayerBall(state, s, events);

  // Pelota detenida sobre un travesaño: se empuja hacia la cancha.
  if (onBar && Math.abs(ball.vx) < 40) {
    ball.stuckTicks++;
    if (ball.stuckTicks > C.STUCK_TICKS * C.SUBSTEPS) {
      ball.vx = ball.x < C.CENTER_X ? 220 : -220;
      ball.stuckTicks = 0;
    }
  } else {
    ball.stuckTicks = 0;
  }
}

function collidePlayerBall(state: MatchState, s: Side, events: MatchEvent[]): void {
  const p = state.players[s];
  const ball = state.ball;
  const dir = attackDir(s);
  const kickMul = kickMultiplier(p);

  // Patada (incluye chilena)
  if (p.kickTicks > C.KICK_TICKS - C.KICK_ACTIVE_TICKS && !p.kickHit && !isImmobile(p)) {
    const dxc = ball.x - p.x;
    const dyc = ball.y - p.y;
    const distC = Math.sqrt(dxc * dxc + dyc * dyc);
    const airborne = !p.onGround;
    const chilena = airborne && dyc < -C.PLAYER_R * 0.2 && distC < C.PLAYER_R + C.BALL_R + 34;
    const fx = p.x + dir * C.PLAYER_R * 0.8;
    const fy = p.y + C.PLAYER_R * 0.35;
    const dxf = ball.x - fx;
    const dyf = ball.y - fy;
    const inFoot = dxf * dxf + dyf * dyf <= (C.KICK_REACH + C.BALL_R) ** 2 && dxc * dir > -C.PLAYER_R * 0.3;
    if (chilena || inFoot) {
      let ux: number;
      let uy: number;
      let power: number;
      if (chilena) {
        ux = dir * 0.94;
        uy = 0.34;
        power = C.CHILENA_POWER * kickMul;
        events.push({ type: "chilena", side: s });
      } else {
        const low = dyf > -8;
        ux = dir;
        uy = low ? C.KICK_LIFT_LOW : C.KICK_LIFT_HIGH;
        const inv = 1 / Math.sqrt(ux * ux + uy * uy);
        ux *= inv;
        uy *= inv;
        power = C.KICK_POWER * kickMul;
      }
      const fire = hasEffect(p, "fireShot");
      if (fire) {
        uy *= 0.35;
        const inv = 1 / Math.sqrt(ux * ux + uy * uy);
        ux *= inv;
        uy *= inv;
        delete p.effects.fireShot;
        ball.fire = fireTicks();
      }
      if (hasEffect(p, "powerShot")) delete p.effects.powerShot;
      ball.vx = ux * power + p.vx * 0.3;
      ball.vy = uy * power + p.vy * 0.2;
      ball.lastTouch = s;
      p.kickHit = true;
      addCharge(p, POWERUPS_CONFIG.charge.perKick);
      events.push({ type: "kick", side: s, power });
      // Separar para no volver a colisionar en el mismo instante.
      const d = Math.max(distC, 1e-6);
      const min = C.PLAYER_R + C.BALL_R;
      if (distC < min) {
        ball.x = p.x + (dxc / d) * min;
        ball.y = p.y + (dyc / d) * min;
      }
      return;
    }
  }

  const dx = ball.x - p.x;
  const dy = ball.y - p.y;
  const d2 = dx * dx + dy * dy;
  const min = C.PLAYER_R + C.BALL_R;
  if (d2 >= min * min) return;

  // La bola de fuego aturde al rival que la toca (y se apaga).
  if (ball.fire > 0 && ball.lastTouch !== -1 && ball.lastTouch !== s) {
    if (!hasEffect(p, "stun")) {
      p.effects.stun = stunTicks();
      events.push({ type: "frozen", side: s });
    }
    ball.fire = 0;
  }

  const d = Math.sqrt(d2) || 1e-6;
  const nx = d2 > 1e-9 ? dx / d : 0;
  const ny = d2 > 1e-9 ? dy / d : -1;
  ball.x = p.x + nx * min;
  ball.y = p.y + ny * min;
  const rvx = ball.vx - p.vx;
  const rvy = ball.vy - p.vy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    ball.vx -= (1 + C.BALL_REST_PLAYER) * vn * nx;
    ball.vy -= (1 + C.BALL_REST_PLAYER) * vn * ny;
    const isHeader = ny < -0.35;
    if (isHeader && -vn > 120) {
      ball.vx += dir * C.HEADER_POWER * p.stats.head;
      ball.vy -= 90 * p.stats.head;
      events.push({ type: "header", side: s });
    }
    ball.lastTouch = s;
    if (-vn > 120) addCharge(p, POWERUPS_CONFIG.charge.perTouch);
  }
}

// ---------------------------------------------------------------------------
// Reglas: goles, periodos, penales
// ---------------------------------------------------------------------------

/** Devuelve el lado cuya portería contiene la pelota por completo, o null. */
export function ballInGoal(state: MatchState): Side | null {
  const b = state.ball;
  if (b.x + C.BALL_R < C.GOAL_LINE_L && b.y - C.BALL_R > C.GROUND_Y - goalHeight(state, 0) - 2) return 0;
  if (b.x - C.BALL_R > C.GOAL_LINE_R && b.y - C.BALL_R > C.GROUND_Y - goalHeight(state, 1) - 2) return 1;
  return null;
}

function checkGoals(state: MatchState, events: MatchEvent[], config: MatchConfig): void {
  const inGoal = ballInGoal(state);
  if (inGoal === null) return;
  if (state.period === "penalties") {
    const pen = state.penalty!;
    const scored = inGoal !== pen.shooter;
    finishPenaltyAttempt(state, events, scored);
    return;
  }
  const scorer = opponentOf(inGoal);
  state.score[scorer]++;
  events.push({ type: "goal", scorer, period: state.period });
  state.kickoffSide = inGoal;
  if (state.period === "golden") {
    endMatch(state, events, scorer);
    return;
  }
  state.phase = "pause";
  state.phaseTicks = C.GOAL_PAUSE_TICKS;
  void config;
}

function endOfPeriod(state: MatchState, events: MatchEvent[], config: MatchConfig): void {
  const [a, b] = state.score;
  if (a !== b) {
    endMatch(state, events, a > b ? 0 : 1);
    return;
  }
  if (state.period === "regular" && config.goldenGoalTicks > 0) {
    state.period = "golden";
    state.timeLeft = config.goldenGoalTicks;
    state.kickoffSide = state.tick % 2 === 0 ? 0 : 1;
    resetPositions(state);
    state.phase = "kickoff";
    state.phaseTicks = C.KICKOFF_TICKS;
    events.push({ type: "whistle", reason: "golden" });
    return;
  }
  if (config.penalties) {
    state.period = "penalties";
    state.penalty = { round: 0, shooter: 0, goals: [0, 0], taken: [0, 0], attemptTicks: C.PENALTY_ATTEMPT_TICKS };
    for (const s of SIDES) state.players[s].charge = 0;
    setupPenalty(state);
    events.push({ type: "whistle", reason: "penalties" });
    return;
  }
  endMatch(state, events, null);
}

function checkPenaltyAttempt(state: MatchState, events: MatchEvent[]): void {
  const pen = state.penalty!;
  pen.attemptTicks--;
  const dir = attackDir(pen.shooter);
  const cleared = (state.ball.x - C.CENTER_X) * dir < -C.BALL_R;
  if (pen.attemptTicks <= 0 || cleared) finishPenaltyAttempt(state, events, false);
}

function finishPenaltyAttempt(state: MatchState, events: MatchEvent[], scored: boolean): void {
  const pen = state.penalty!;
  pen.taken[pen.shooter]++;
  if (scored) pen.goals[pen.shooter]++;
  events.push({ type: "penalty", shooter: pen.shooter, scored });
  state.phase = "pause";
  state.phaseTicks = C.PENALTY_PAUSE_TICKS;
}

/** Ganador de la tanda si ya está decidida; `undefined` si sigue; `null` si termina en empate. */
export function penaltyOutcome(pen: { goals: [number, number]; taken: [number, number] }): Side | null | undefined {
  const [g0, g1] = pen.goals;
  const [t0, t1] = pen.taken;
  const R = C.PENALTY_ROUNDS;
  if (t0 <= R && t1 <= R) {
    const rem0 = R - t0;
    const rem1 = R - t1;
    if (g0 > g1 + rem1) return 0;
    if (g1 > g0 + rem0) return 1;
    if (t0 < R || t1 < R) return undefined;
  }
  if (t0 !== t1) return undefined;
  if (g0 !== g1) return g0 > g1 ? 0 : 1;
  if (t0 >= R + C.PENALTY_SUDDEN_DEATH_ROUNDS) return null;
  return undefined;
}

function afterPause(state: MatchState, events: MatchEvent[], config: MatchConfig): void {
  if (state.period === "penalties") {
    const pen = state.penalty!;
    const outcome = penaltyOutcome(pen);
    if (outcome !== undefined) {
      endMatch(state, events, outcome);
      return;
    }
    pen.round++;
    pen.shooter = opponentOf(pen.shooter);
    setupPenalty(state);
    return;
  }
  if (state.timeLeft <= 0) {
    endOfPeriod(state, events, config);
    return;
  }
  resetPositions(state);
  state.phase = "kickoff";
  state.phaseTicks = C.KICKOFF_TICKS;
}

function endMatch(state: MatchState, events: MatchEvent[], winner: Side | null): void {
  state.phase = "ended";
  state.winner = winner;
  events.push({ type: "whistle", reason: "end" });
  events.push({ type: "ended", winner });
}

/** Huella numérica del estado, útil para comparar simulaciones. */
export function stateHash(state: MatchState): number {
  const { events: _events, ...rest } = state;
  const s = JSON.stringify(rest);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
