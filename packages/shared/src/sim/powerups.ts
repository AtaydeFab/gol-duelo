import rawConfig from "../config/powerups.json";
import { CENTER_X, GOAL_HEIGHT, GROUND_Y, secondsToTicks } from "./constants";
import type { EffectId, MatchEvent, MatchState, PlayerState, PowerupId, Side } from "./types";
import { nextRandom } from "../util/rng";

export interface PowerupDef {
  weight: number;
  durationSeconds: number;
  target: "self" | "opponent";
  speedMultiplier?: number;
  kickMultiplier?: number;
  jumpMultiplier?: number;
  goalScale?: number;
  fireSeconds?: number;
  stunSeconds?: number;
  radius?: number;
  strength?: number;
}

export interface PowerupsConfig {
  spawn: { firstAfterSeconds: number; intervalSeconds: number; lifetimeSeconds: number; maxOnField: number; radius: number };
  charge: { perSecond: number; perTouch: number; perKick: number; max: number };
  powerups: Record<PowerupId, PowerupDef>;
}

/** Todos los power-ups que el motor sabe aplicar. Al añadir uno nuevo, agrégalo aquí y en `PowerupId`. */
export const KNOWN_POWERUPS: readonly PowerupId[] = ["sprint", "powerShot", "fireShot", "freeze", "bigGoal", "smallGoal", "superJump", "shield", "magnet"];

/** Comprueba que un archivo de configuración de power-ups sea válido. Devuelve la lista de errores (vacía si está bien). */
export function validatePowerupsConfig(cfg: PowerupsConfig): string[] {
  const errors: string[] = [];
  const pos = (v: unknown, name: string) => {
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) errors.push(`${name} debe ser un número > 0`);
  };
  pos(cfg.spawn?.intervalSeconds, "spawn.intervalSeconds");
  pos(cfg.spawn?.lifetimeSeconds, "spawn.lifetimeSeconds");
  pos(cfg.spawn?.radius, "spawn.radius");
  if (!(cfg.spawn?.firstAfterSeconds >= 0)) errors.push("spawn.firstAfterSeconds debe ser >= 0");
  if (!(cfg.spawn?.maxOnField >= 1)) errors.push("spawn.maxOnField debe ser >= 1");
  pos(cfg.charge?.max, "charge.max");
  for (const id of KNOWN_POWERUPS) {
    const d = cfg.powerups?.[id];
    if (!d) {
      errors.push(`falta el power-up "${id}"`);
      continue;
    }
    pos(d.durationSeconds, `${id}.durationSeconds`);
    if (!(d.weight >= 0)) errors.push(`${id}.weight debe ser >= 0`);
    if (d.target !== "self" && d.target !== "opponent") errors.push(`${id}.target debe ser "self" u "opponent"`);
  }
  for (const id of Object.keys(cfg.powerups ?? {})) {
    if (!KNOWN_POWERUPS.includes(id as PowerupId)) errors.push(`power-up desconocido "${id}" (añádelo a KNOWN_POWERUPS y a sim/powerups.ts)`);
  }
  if (KNOWN_POWERUPS.every((id) => (cfg.powerups?.[id]?.weight ?? 0) === 0)) errors.push("al menos un power-up debe tener weight > 0");
  return errors;
}

export const POWERUPS_CONFIG: PowerupsConfig = rawConfig as unknown as PowerupsConfig;
{
  const errs = validatePowerupsConfig(POWERUPS_CONFIG);
  if (errs.length) throw new Error(`config/powerups.json inválido: ${errs.join("; ")}`);
}

export const POWERUP_IDS = KNOWN_POWERUPS;

const def = (id: PowerupId): PowerupDef => POWERUPS_CONFIG.powerups[id];

export const opponentOf = (side: Side): Side => (side === 0 ? 1 : 0);

export function hasEffect(p: PlayerState, e: EffectId): boolean {
  return (p.effects[e] ?? 0) > 0;
}

export function speedMultiplier(p: PlayerState): number {
  return p.stats.speed * (hasEffect(p, "sprint") ? (def("sprint").speedMultiplier ?? 1) : 1);
}

export function jumpMultiplier(p: PlayerState): number {
  return p.stats.jump * (hasEffect(p, "superJump") ? (def("superJump").jumpMultiplier ?? 1) : 1);
}

export function kickMultiplier(p: PlayerState): number {
  let m = p.stats.kick;
  if (hasEffect(p, "powerShot")) m *= def("powerShot").kickMultiplier ?? 1;
  if (hasEffect(p, "fireShot")) m *= def("fireShot").kickMultiplier ?? 1;
  return m;
}

/** Un jugador congelado o aturdido no puede moverse ni patear. */
export function isImmobile(p: PlayerState): boolean {
  return hasEffect(p, "frozen") || hasEffect(p, "stun");
}

/** Altura actual de la portería que defiende `side`. */
export function goalHeight(state: MatchState, side: Side): number {
  const own = state.players[side];
  const opp = state.players[opponentOf(side)];
  let h = GOAL_HEIGHT;
  if (hasEffect(opp, "bigGoal")) h *= def("bigGoal").goalScale ?? 1;
  if (hasEffect(own, "smallGoal")) h *= def("smallGoal").goalScale ?? 1;
  return h;
}

export function shieldActive(state: MatchState, side: Side): boolean {
  return hasEffect(state.players[side], "shield");
}

/** Aplica un power-up al jugador `side` (o a su rival si el efecto es ofensivo). */
export function applyPowerup(state: MatchState, side: Side, id: PowerupId, events: MatchEvent[]): void {
  const d = def(id);
  const ticks = secondsToTicks(d.durationSeconds);
  if (id === "freeze") {
    const opp = opponentOf(side);
    state.players[opp].effects.frozen = ticks;
    state.players[opp].vx = 0;
    events.push({ type: "frozen", side: opp });
    return;
  }
  // Tiro potente y tiro de fuego no se acumulan: el último reemplaza al anterior.
  if (id === "powerShot") delete state.players[side].effects.fireShot;
  if (id === "fireShot") delete state.players[side].effects.powerShot;
  state.players[side].effects[id] = ticks;
}

export function fireTicks(): number {
  return secondsToTicks(def("fireShot").fireSeconds ?? 2);
}

export function stunTicks(): number {
  return secondsToTicks(def("fireShot").stunSeconds ?? 1);
}

export function magnetParams(): { radius: number; strength: number } {
  const d = def("magnet");
  return { radius: d.radius ?? 260, strength: d.strength ?? 2400 };
}

/** Resta un tick a cada efecto y borra los vencidos. */
export function tickEffects(p: PlayerState): void {
  for (const key of Object.keys(p.effects) as EffectId[]) {
    const v = (p.effects[key] ?? 0) - 1;
    if (v <= 0) delete p.effects[key];
    else p.effects[key] = v;
  }
}

export function pickRandomPowerup(state: MatchState): PowerupId {
  let total = 0;
  for (const id of POWERUP_IDS) total += def(id).weight;
  let r = nextRandom(state) * total;
  for (const id of POWERUP_IDS) {
    r -= def(id).weight;
    if (r < 0) return id;
  }
  return POWERUP_IDS[POWERUP_IDS.length - 1] as PowerupId;
}

export function initialPickupTimer(): number {
  return secondsToTicks(POWERUPS_CONFIG.spawn.firstAfterSeconds);
}

/** Aparición, caducidad y recogida de power-ups en la cancha. Se llama una vez por tick en juego. */
export function updatePickups(state: MatchState, events: MatchEvent[], playerRadius: number): void {
  const cfg = POWERUPS_CONFIG.spawn;
  for (const p of state.pickups) p.ttl--;
  state.pickups = state.pickups.filter((p) => p.ttl > 0);

  state.pickupTimer--;
  if (state.pickupTimer <= 0) {
    state.pickupTimer = secondsToTicks(cfg.intervalSeconds);
    if (state.pickups.length < cfg.maxOnField) {
      const x = CENTER_X + (nextRandom(state) - 0.5) * 520;
      const y = GROUND_Y - 120 - nextRandom(state) * 160;
      state.pickups.push({ id: state.nextPickupId++, type: pickRandomPowerup(state), x, y, ttl: secondsToTicks(cfg.lifetimeSeconds) });
    }
  }

  for (let i = state.pickups.length - 1; i >= 0; i--) {
    const pk = state.pickups[i]!;
    for (const side of [0, 1] as const) {
      const pl = state.players[side];
      const dx = pl.x - pk.x;
      const dy = pl.y - pk.y;
      const rr = playerRadius + cfg.radius;
      if (dx * dx + dy * dy <= rr * rr) {
        state.pickups.splice(i, 1);
        applyPowerup(state, side, pk.type, events);
        events.push({ type: "pickup", side, powerup: pk.type });
        break;
      }
    }
  }
}

export function addCharge(p: PlayerState, amount: number): void {
  p.charge = Math.min(POWERUPS_CONFIG.charge.max, p.charge + amount);
}

export function chargeFull(p: PlayerState): boolean {
  return p.charge >= POWERUPS_CONFIG.charge.max;
}

